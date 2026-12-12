/**
 * REAL composition: a test bundle on disk is booted through app-boot and the
 * Loader over the real agent loop, Session store, JSONL persistence, Settings,
 * and the redaction service. Only the provider wire is a scripted adapter.
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Context } from '@cinlan/cordis'
import { boot, initProfile, readProfilePatches, type ProfileContext } from '@cinlan/clh-app-boot'
import ConfigEditor from '@cinlan/clh-config-editor'
import { createUserMessage, type GenerateOptions, type StreamChunk } from '@cinlan/clh-llm'
import type { Agent } from '@cinlan/clh-agent'
import AgentRegistry from '@cinlan/clh-agent'
import AgentLoop from '@cinlan/clh-agent-loop'
import LlmRuntime from '@cinlan/clh-llm'
import * as LlmRetry from '@cinlan/clh-llm-retry'
import SessionStore, { type SessionEvent, type SessionId } from '@cinlan/clh-session'
import * as CheckpointPolicy from '@cinlan/clh-session-checkpoint-policy'
import * as JsonlPersistence from '@cinlan/clh-session-persistence-jsonl'
import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import SessionTitleService from '@cinlan/clh-session-title'
import * as TitleFirstPrompt from '@cinlan/clh-session-title-first-prompt-llm'
import Settings from '@cinlan/clh-settings'
import SystemPrompt from '@cinlan/clh-system-prompt'
import ToolRuntime from '@cinlan/clh-tools'
import * as NativeRoot from '@cinlan/clh-tool-registry-native'
import { brandString } from '@cinlan/clh-brand'
import CinlanRedaction from '../src/index.ts'
import { appendPluginRecord } from '@cinlan/clh-session'
import { listRecords, REQUEST_RECORD } from '../src/records.ts'
import type { RedactionRequestSummary } from '../src/types.ts'
import { installFakeAdapter, retryableFailure, textResponse, toolCallResponse, type FakeAdapterHandle, type Scripted } from './fixtures/fake-adapter.ts'
import { installFakeTool, type FakeToolHandle } from './fixtures/fake-tool.ts'

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const API_KEY = 'sk-abcdefghijklmnopqrstuvwxyz0123456789'
const EMAIL = 'alice.wu@corp.cn'
const PHONE = '13812345678'
const PROMPT = `Use the key ${API_KEY} for ${EMAIL} and record the note ${PHONE} with ping.`
const PLACEHOLDER = /\{\{[A-Z][A-Z0-9_]*_[a-z2-7]{8}\}\}/u

/** What one boot exposes to its test. */
interface Booted {
  readonly ctx: Context
  readonly adapter: FakeAdapterHandle & { requests: GenerateOptions[]; prepared: string[] }
  readonly tool: FakeToolHandle
}

/** Rows of the shipped composition that listen on `llm/stream` or recover a failed request. */
const SHIPPING_LISTENERS: Readonly<Record<string, unknown>> = {
  'session-title': { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 },
  'session-title-llm': { targetWords: 5, targetCjkCharacters: 10, maxInputBytes: 4096, maxOutputTokens: 4096, timeoutMs: 60000 },
  'session-checkpoint-policy': undefined,
  'llm-retry': undefined,
}

const homes: string[] = []
const booted: Context[] = []
const savedHome = process.env.CLH_HOME

afterEach(async () => {
  for (const ctx of booted.splice(0).reverse()) await ctx.fiber.dispose().catch(() => undefined)
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

/** One scratch Harness home with a profile whose bundle holds the composition. */
function scratchHome(redaction: Record<string, unknown>, shipping: readonly (keyof typeof SHIPPING_LISTENERS)[] = []): string {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'clh-redaction-')))
  homes.push(home)
  const dir = join(home, 'profiles', 'test')
  initProfile(dir, ['test-bundle'])
  const bundle = join(dir, 'node_modules', 'test-bundle')
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(home, 'package.json'), '{"name":"test-installation"}\n')
  writeFileSync(join(bundle, 'package.json'), JSON.stringify({ name: 'test-bundle', version: '1.0.0', clh: { bundle: { patch: 'cordis.patch.yml' } } }))
  writeFileSync(join(dir, 'cordis.yml'), '[]\n')
  const rows: string[] = []
  const row = (id: string, builtin: string, config?: unknown): void => {
    rows.push(`  - id: ${id}`, `    name: cordis:${builtin}`)
    if (config !== undefined) rows.push(`    config: ${JSON.stringify(config).replace(/"/g, "'")}`)
  }
  row('llm', 'llm')
  row('session', 'session')
  row('session-persistence-jsonl', 'jsonl', { root: join(home, 'sessions').replace(/\\/gu, '/') })
  row('session-projection', 'projection')
  row('system-prompt', 'system-prompt')
  row('tools', 'tools')
  row('tool-registry-native', 'native-tools')
  row('agent', 'agent')
  row('agent-loop', 'agent-loop', { agents: [] })
  row('config-editor', 'editor')
  row('settings', 'settings')
  for (const id of shipping) row(id, id, SHIPPING_LISTENERS[id])
  row('fake-tool', 'fake-tool')
  row('fake-adapter', 'fake-adapter')
  row('cinlan-redaction', 'redaction', redaction)
  writeFileSync(join(bundle, 'cordis.patch.yml'), `- insert:\n${rows.join('\n')}\n`)
  return home
}

/** Boot the composition of one scratch home. */
async function start(home: string, script: Scripted[], tool: FakeToolHandle, observe?: (ctx: Context) => void): Promise<Booted> {
  process.env.CLH_HOME = home
  const dir = join(home, 'profiles', 'test')
  const profile: ProfileContext = {
    name: 'test', startedBundles: ['test-bundle'], dir, patchPath: join(dir, 'cordis.patch.yml'),
    installAnchor: join(home, 'package.json'), cwd: home, home, overlayPaths: [], telemetryDisabledEnv: undefined,
  }
  const adapter: FakeAdapterHandle & { requests: GenerateOptions[]; prepared: string[] } = { requests: [], prepared: [] }
  const ctx = await boot('test', join(dir, 'cordis.yml'), readProfilePatches('test', profile), (root) => {
    root.provide('profileContext', profile)
    observe?.(root)
    Object.assign(root.loader.builtins, {
      editor: ConfigEditor, settings: Settings, llm: LlmRuntime, session: SessionStore, jsonl: JsonlPersistence,
      projection: SessionProjectionRegistry, 'system-prompt': SystemPrompt, tools: ToolRuntime, 'native-tools': NativeRoot,
      agent: AgentRegistry, 'agent-loop': AgentLoop, redaction: CinlanRedaction,
      'session-title': SessionTitleService, 'session-title-llm': TitleFirstPrompt,
      'session-checkpoint-policy': CheckpointPolicy, 'llm-retry': LlmRetry,
      'fake-tool': { name: 'fake-tool', inject: ['tools'], apply(toolCtx: Context) { installFakeTool(toolCtx, tool) } },
      'fake-adapter': { name: 'fake-adapter', inject: ['llm'], apply(adapterCtx: Context) { installFakeAdapter(adapterCtx, script, adapter) } },
    })
  })
  booted.push(ctx)
  const failed = [...ctx.loader.entries()].filter(entry => entry.fiber === undefined && !entry.disabled)
  expect(failed.map(entry => entry.options.name)).toEqual([])
  expect(ctx.get('redaction')).toBeDefined()
  return { ctx, adapter, tool }
}

/** Reject when a wait runs past its bound, so a composition that never settles fails instead of hanging. */
async function bounded<T>(promise: Promise<T>, ms = 30_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([promise, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => { reject(new Error('the composition did not settle in time')) }, ms)
    })])
  } finally {
    clearTimeout(timer)
  }
}

/** Resolve when the agent reports itself idle. */
function idle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}

/** Send one message to an agent and resolve when its turn ended. */
async function say(ctx: Context, agent: Agent, text: string): Promise<void> {
  const done = idle(ctx, agent)
  agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  await bounded(done)
}

/** Open the Session of one boot. */
async function open(ctx: Context): Promise<{ sessionId: SessionId; agent: Agent }> {
  const agent = await ctx.agentLoop.create(brandString<SessionId>('redaction-session'), { provider: 'mock', model: 'mock' })
  return { sessionId: agent.session.id, agent }
}

/** Poll until a condition holds, or fail. */
async function until(condition: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 20_000
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => { setTimeout(resolve, 100) })
  }
}

/** The text of every model-visible block of one request. */
function wire(request: GenerateOptions): string {
  return JSON.stringify([request.system ?? '', request.messages, request.tools ?? []])
}

/** Every event of one live Session. */
function eventsOf(ctx: Context, sessionId: SessionId): readonly SessionEvent[] {
  return ctx.sessions.get(sessionId)?.snapshotEvents() ?? []
}

/** The request records of one live Session. */
function records(ctx: Context, sessionId: SessionId): readonly RedactionRequestSummary[] {
  return listRecords(eventsOf(ctx, sessionId), 500)
}


describe('redaction on a booted composition', () => {
  it('masks the wire request, keeps the Session log in values, restores replies and tool arguments, and records the request', async () => {
    const home = scratchHome({ secrets: true, personal: true })
    const tool: FakeToolHandle = { calls: [] }
    const { ctx, adapter, tool: executed } = await start(home, [
      request => toolCallResponse('call-1', 'ping', { note: phoneOf(request) }, 'I will record ' + emailOf(request)),
      request => textResponse('Done for ' + emailOf(request)),
    ], tool)
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, PROMPT)

    // a. The three values leave the process only as placeholders.
    expect(adapter.requests).toHaveLength(2)
    for (const request of adapter.requests) {
      const text = wire(request)
      expect(text).not.toContain(API_KEY)
      expect(text).not.toContain(EMAIL)
      expect(text).not.toContain(PHONE)
      expect(text).toMatch(PLACEHOLDER)
    }
    expect(wire(adapter.requests[0]!)).not.toContain('placeholder-key')

    const events = eventsOf(ctx, sessionId)
    const users = JSON.stringify(events.filter(event => event.type === 'user/message'))
    expect(users).toContain(API_KEY)
    expect(users).toContain(EMAIL)
    expect(users).toContain(PHONE)
    expect(users).not.toMatch(PLACEHOLDER)

    // c. The reply and the tool arguments the loop executed carry the values.
    expect(executed.calls).toEqual([{ note: PHONE }])
    const assistant = events.filter(event => event.type === 'assistant/message')
    expect(assistant).toHaveLength(2)
    const replies = JSON.stringify(assistant.map(event => event.type === 'assistant/message' ? event.data.message.content : []))
    expect(replies).toContain(EMAIL)
    expect(replies).toContain(PHONE)
    expect(replies).not.toMatch(PLACEHOLDER)
    const toolCall = events.find(event => event.type === 'tool/call')
    expect(toolCall?.type === 'tool/call' ? toolCall.data.arguments : '').toBe(JSON.stringify({ note: PHONE }))

    // d. One record per request, with the kinds and no value.
    const listed = await ctx.redaction.listRequests(sessionId)
    expect(listed).toHaveLength(2)
    const record = await ctx.redaction.getRequest(sessionId, listed[0]!.id)
    expect(record).toMatchObject({ v: 1, provider: 'mock', model: 'mock', turn: 1, blocked: 0, warned: 0 })
    expect(record.purpose).toBeUndefined()
    expect(record.fingerprint).toMatch(/^[0-9a-f]{16}$/u)
    expect([...new Set(record.hits.map(hit => hit.kind))].sort()).toEqual(['API_KEY', 'EMAIL', 'PHONE'])
    expect(record.hits.map(hit => hit.path).some(path => path.startsWith('messages['))).toBe(true)
    for (const value of [API_KEY, EMAIL, PHONE]) expect(JSON.stringify(record)).not.toContain(value)
    expect(records(ctx, sessionId)).toHaveLength(2)

    // The excerpts and the contexts are cut from the rewritten text: they hold placeholders and no part of a value.
    expect(record.excerpts?.length).toBeGreaterThan(0)
    const shown = JSON.stringify({ excerpts: record.excerpts, contexts: record.hits.map(hit => hit.context) })
    expect(shown).toMatch(PLACEHOLDER)
    for (const value of [API_KEY, EMAIL, PHONE]) {
      for (let at = 0; at + 4 <= value.length; at++) expect(shown).not.toContain(value.slice(at, at + 4))
    }
    for (const excerpt of record.excerpts ?? []) expect(Array.from(excerpt.text).length).toBeLessThanOrEqual(600)
    expect(record.excerpts?.reduce((sum, excerpt) => sum + Array.from(excerpt.text).length, 0)).toBeLessThanOrEqual(4000)
    for (const hit of record.hits) {
      if (hit.context === undefined) continue
      const [before, after] = hit.context.split(hit.placeholder)
      expect(Array.from(before ?? '').length).toBeLessThanOrEqual(25)
      expect(Array.from(after ?? '').length).toBeLessThanOrEqual(25)
    }

    // A record written before excerpts has neither; it still reads.
    const { excerpts: _excerpts, hits, ...rest } = record
    const legacyId = 'legacy-record'
    const legacySession = ctx.get('sessions')?.get(sessionId)
    if (legacySession !== undefined) {
      appendPluginRecord(legacySession, REQUEST_RECORD, { ...rest, id: legacyId, hits: hits.map(({ context: _context, ...hit }) => hit) })
    }
    expect(await ctx.redaction.getRequest(sessionId, legacyId)).toMatchObject({ id: legacyId })
    expect((await ctx.redaction.getRequest(sessionId, legacyId))?.excerpts).toBeUndefined()
    expect((await ctx.redaction.getRequest(sessionId, legacyId))?.hits.every(hit => hit.context === undefined)).toBe(true)

    // The daily summary is stored after the request; it settles shortly after the turn.
    for (let waited = 0; waited < 500 && (await ctx.redaction.describe()).summary.at(-1)?.requests !== 2; waited++) {
      await new Promise((resolve) => { setTimeout(resolve, 20) })
    }
    const described = await ctx.redaction.describe()
    expect(described).toMatchObject({ enabled: true, placeholderKeyReady: true })
    expect(described.summary.at(-1), JSON.stringify(described.summary)).toMatchObject({ requests: 2 })
    expect(JSON.stringify(described.summary)).not.toContain(EMAIL)
    expect(readFileSync(join(home, 'redaction', 'rules', `${record.fingerprint}.json`), 'utf8')).toContain('"secrets": true')
  })

  it('sends the request as written and writes no record while redaction is off', async () => {
    const home = scratchHome({ secrets: false, personal: false })
    const tool: FakeToolHandle = { calls: [] }
    const { ctx, adapter } = await start(home, [request => textResponse('ok ' + emailOf(request))], tool)
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, PROMPT)
    expect(adapter.requests).toHaveLength(1)
    expect(wire(adapter.requests[0]!)).toContain(API_KEY)
    expect(wire(adapter.requests[0]!)).toContain(EMAIL)
    expect(await ctx.redaction.listRequests(sessionId)).toEqual([])
    const events = eventsOf(ctx, sessionId)
    expect(records(ctx, sessionId)).toEqual([])
    expect((await ctx.redaction.describe()).enabled).toBe(false)
    const replies = JSON.stringify(events.filter(event => event.type === 'assistant/message'))
    expect(replies).toContain('ok')
    expect(replies).not.toMatch(PLACEHOLDER)
  })

  it('applies a settings edit to the next request and refuses a stale revision, an unknown field, and an unusable rule', async () => {
    const home = scratchHome({ secrets: true, personal: true })
    const tool: FakeToolHandle = { calls: [] }
    const errors: unknown[] = []
    const { ctx, adapter } = await start(home, [
      request => textResponse('one ' + emailOf(request)),
      request => textResponse('two ' + emailOf(request)),
    ], tool, (root) => { root.on('agent/error', ({ error }: { error: unknown }) => { errors.push(error) }) })
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, 'first ' + PROMPT)
    expect(adapter.requests).toHaveLength(1)
    expect(wire(adapter.requests[0]!)).not.toContain(EMAIL)

    const before = await ctx.redaction.describe()
    const result = await ctx.redaction.update([{ path: ['kinds', 'EMAIL'], value: false }], before.revision)
    expect(result).toMatchObject({ enabled: true, revision: before.revision + 1 })
    expect(result.settings.kinds.EMAIL).toBe(false)
    expect(result.fingerprint).not.toBe(before.fingerprint)
    await expect(ctx.redaction.update([{ path: ['secrets'], value: false }], before.revision))
      .rejects.toMatchObject({ code: 'redaction/revision-conflict' })
    await expect(ctx.redaction.update([{ path: ['nope'], value: false }], result.revision))
      .rejects.toMatchObject({ code: 'redaction/invalid-request' })
    await expect(ctx.redaction.update([{ path: ['rules', '0'], value: { kind: 'X', regex: '(' } }], result.revision))
      .rejects.toMatchObject({ code: 'redaction/invalid-request' })

    await say(ctx, agent, 'second ' + PROMPT)
    const firstError = errors[0] instanceof Error ? errors[0].stack : errors[0]
    expect(errors, `${eventsOf(ctx, sessionId).map(event => event.type).join(',')} ${String(firstError)}`).toEqual([])
    expect(adapter.requests).toHaveLength(2)
    const second = wire(adapter.requests[1]!)
    expect(second).toContain(EMAIL)
    expect(second).not.toContain(API_KEY)
    expect(JSON.stringify((await ctx.redaction.getRequest(sessionId, (await ctx.redaction.listRequests(sessionId))[0]!.id)).hits.map(hit => hit.kind))).not.toContain('EMAIL')
    // The Settings service persisted the edit into the profile patch, not the bundle patch it loaded.
    const patch = readFileSync(join(home, 'profiles', 'test', 'cordis.patch.yml'), 'utf8')
    expect(patch, JSON.stringify(patch)).toContain('EMAIL')
  })

  it('refuses a request under an unusable rule and sends nothing', async () => {
    const home = scratchHome({ secrets: true, personal: true, rules: [{ kind: 'BAD', regex: '(' }] })
    const tool: FakeToolHandle = { calls: [] }
    const errors: unknown[] = []
    const { ctx, adapter } = await start(home, [request => textResponse('never ' + emailOf(request))], tool, (root) => {
      root.on('agent/error', ({ error }: { error: unknown }) => { errors.push(error) })
    })
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, PROMPT)
    expect(adapter.requests).toHaveLength(0)
    const events = eventsOf(ctx, sessionId)
    expect(events.some(event => event.type === 'assistant/message')).toBe(false)
    expect(JSON.stringify(events.filter(event => event.type === 'user/message'))).toContain(PHONE)
    expect(errors.length).toBeGreaterThan(0)
    expect(String((errors[0] as { code?: unknown })?.code)).toBe('REDACTION_RULE_INVALID')
  })

  it('lists the records and derives the same placeholder after a restart', async () => {
    const home = scratchHome({ secrets: true, personal: true })
    const tool: FakeToolHandle = { calls: [] }
    const first = await start(home, [request => textResponse('one ' + emailOf(request))], tool)
    const { agent, sessionId } = await open(first.ctx)
    await say(first.ctx, agent, PROMPT)
    const before = await first.ctx.redaction.listRequests(sessionId)
    expect(before).toHaveLength(1)
    const placeholder = emailOf(first.adapter.requests[0]!)
    expect(placeholder).not.toBe('')
    await first.ctx.fiber.dispose()
    booted.pop()

    const toolAgain: FakeToolHandle = { calls: [] }
    const again = await start(home, [], toolAgain)
    const listed = await again.ctx.redaction.listRequests(sessionId)
    expect(listed).toEqual(before)
    const record = await again.ctx.redaction.getRequest(sessionId, listed[0]!.id)
    expect(record.hits.map(hit => hit.kind)).toContain('EMAIL')
    expect((await again.ctx.redaction.describe()).placeholderKeyReady).toBe(true)
    expect(again.ctx.redaction.preview(EMAIL).text).toBe(placeholder)
    await expect(again.ctx.redaction.getRequest(brandString<SessionId>('missing'), record.id))
      .rejects.toMatchObject({ code: 'redaction/unknown-session' })
    await expect(again.ctx.redaction.getRequest(sessionId, 'no-such-record'))
      .rejects.toMatchObject({ code: 'redaction/unknown-request' })
  })

  it('runs the listeners after it once per call on the request as written and dispatches under the prepared call', async () => {
    const home = scratchHome({ secrets: true, personal: true }, ['session-title', 'session-title-llm', 'session-checkpoint-policy'])
    const tool: FakeToolHandle = { calls: [] }
    const seen: string[] = []
    const order: string[] = []
    const { ctx, adapter } = await start(home, [
      request => textResponse('Done ' + emailOf(request)),
      () => textResponse('A short title'),
    ], tool, (root) => {
      root.on('llm/stream', (options: GenerateOptions, next: () => AsyncIterable<StreamChunk>) => {
        seen.push(wire(options))
        return next()
      }, { global: true })
    })
    // The checkpoint policy flushes the Session before it lets a request reach the adapter.
    const flush = ctx.sessions.flush.bind(ctx.sessions)
    vi.spyOn(ctx.sessions, 'flush').mockImplementation((session) => {
      const result = flush(session)
      order.push('flush')
      return result
    })
    adapter.beforeRequest = () => { order.push('adapter') }
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, PROMPT)
    await until(() => records(ctx, sessionId).some(record => record.purpose === 'session-title'), 'the title request')

    // The main request and the auxiliary title request each reached the adapter once, rewritten.
    expect(adapter.requests).toHaveLength(2)
    expect(records(ctx, sessionId).map(record => record.purpose ?? 'main').sort()).toEqual(['main', 'session-title'])
    for (const request of adapter.requests) {
      expect(wire(request)).not.toContain(API_KEY)
      expect(wire(request)).not.toContain(EMAIL)
      expect(wire(request)).toMatch(PLACEHOLDER)
    }
    // A listener behind the redaction listener ran once per call and saw the request as written.
    expect(seen).toHaveLength(2)
    for (const text of seen) expect(text).toContain(API_KEY)
    // Every dispatch ran under the call prepared for it: one exact-model resolution per request.
    expect(adapter.prepared).toEqual(['mock/mock', 'mock/mock'])
    // Each request left for the adapter only after the checkpoint flushed the Session ahead of it.
    expect(order.filter(entry => entry === 'adapter')).toHaveLength(adapter.requests.length)
    // The pre-step checkpoint and one checkpoint per request precede the last dispatch.
    const lastDispatch = order.lastIndexOf('adapter')
    expect(order.slice(0, lastDispatch).filter(entry => entry === 'flush').length).toBeGreaterThanOrEqual(adapter.requests.length + 1)
    expect(ctx.sessionTitle.get(agent.session)?.title).toBe('A short title')
    expect(eventsOf(ctx, sessionId).filter(event => event.type === 'session/title-llm-request')).toHaveLength(1)
  })

  it('rewrites every attempt of a retried step and records each attempt once', async () => {
    const home = scratchHome({ secrets: true, personal: true }, ['llm-retry', 'session-checkpoint-policy'])
    const tool: FakeToolHandle = { calls: [] }
    const { ctx, adapter } = await start(home, [retryableFailure(), request => textResponse('ok ' + emailOf(request))], tool)
    const { agent, sessionId } = await open(ctx)
    await say(ctx, agent, PROMPT)
    const attempts = adapter.requests.filter(request => request.purpose === undefined)
    expect(attempts).toHaveLength(2)
    for (const request of attempts) {
      expect(wire(request)).not.toContain(API_KEY)
      expect(wire(request)).toMatch(PLACEHOLDER)
    }
    // One exact-model resolution per attempt.
    expect(adapter.prepared).toEqual(['mock/mock', 'mock/mock'])
    const listed = (await ctx.redaction.listRequests(sessionId)).filter(record => record.purpose === undefined)
    expect(listed).toHaveLength(2)
    expect(new Set(listed.map(record => `${record.turn}/${record.step}`))).toEqual(new Set(['1/1']))
    expect(eventsOf(ctx, sessionId).some(event => event.type === 'llm/retry')).toBe(true)
    expect(JSON.stringify(eventsOf(ctx, sessionId).filter(event => event.type === 'assistant/message'))).toContain(EMAIL)
  })

  it('keeps one record and ends the turn when the user cancels a request in flight', async () => {
    const home = scratchHome({ secrets: true, personal: true }, ['session-checkpoint-policy'])
    const tool: FakeToolHandle = { calls: [] }
    const { ctx, adapter } = await start(home, ['hang'], tool)
    const { agent, sessionId } = await open(ctx)
    const done = idle(ctx, agent)
    let cancelled = false
    adapter.beforeRequest = () => {
      // The adapter holds the request and will not answer: this is the moment the user cancels.
      if (!cancelled) agent.cancel({ kind: 'user' })
      cancelled = true
    }
    agent.followup(createUserMessage({ content: [{ type: 'text', text: PROMPT }], source: { kind: 'user' } }))
    await bounded(done)
    const main = adapter.requests.filter(request => request.purpose === undefined)
    expect(cancelled).toBe(true)
    expect(main).toHaveLength(1)
    expect(wire(main[0]!)).not.toContain(API_KEY)
    expect(wire(main[0]!)).toMatch(PLACEHOLDER)
    expect(adapter.prepared).toEqual(['mock/mock'])
    expect((await ctx.redaction.listRequests(sessionId)).filter(record => record.purpose === undefined)).toHaveLength(1)
    expect(eventsOf(ctx, sessionId).some(event => event.type === 'turn/end')).toBe(true)
    expect(eventsOf(ctx, sessionId).some(event => event.type === 'assistant/message')).toBe(false)
  })
})

/** The phone placeholder the scripted model echoes back. */
function phoneOf(request: Pick<GenerateOptions, 'messages'>): string {
  return /\{\{PHONE_[a-z2-7]{8}\}\}/u.exec(JSON.stringify(request.messages))?.[0] ?? ''
}

/** The email placeholder the scripted model echoes back. */
function emailOf(request: Pick<GenerateOptions, 'messages'>): string {
  return /\{\{EMAIL_[a-z2-7]{8}\}\}/u.exec(JSON.stringify(request.messages))?.[0] ?? ''
}
