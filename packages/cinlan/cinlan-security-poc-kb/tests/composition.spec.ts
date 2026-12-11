/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, and the security store,
 * scope, ledger, evidence, range, and POC knowledge-base services, and every
 * claim is proved on the tool executor (`ctx.tools.execute()`) or on the Remote
 * namespace.
 *
 * Two Agents share one Host. The first mounts the scope session entry with the
 * ledger, evidence, and POC entries, so a guarded call is refused at the
 * listener; the second mounts only the ledger, evidence, and POC entries, so the
 * tool body is the only enforcement point. A third mounts nothing, which is the
 * structural guarantee that an ordinary session has no POC tool.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context, type Fiber } from '@cinlan/cordis'
import Loader, { type ModuleLoaderV2 } from '@cinlan/cordis-plugin-loader'
import Include from '@cinlan/cordis-plugin-include'
import { brandString } from '@cinlan/clh-brand'
import type { Agent } from '@cinlan/clh-agent'
import AgentRegistry from '@cinlan/clh-agent'
import AgentLoop from '@cinlan/clh-agent-loop'
import LlmRuntime from '@cinlan/clh-llm'
import type { ToolCallId } from '@cinlan/clh-llm/types'
import SessionStore, { type SessionId } from '@cinlan/clh-session'
import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import SystemPrompt from '@cinlan/clh-system-prompt'
import ToolRuntime from '@cinlan/clh-tools'
import * as NativeRoot from '@cinlan/clh-tool-registry-native'
import { executeModelToolFixture } from '@cinlan/clh-tool-testkit'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import * as scopeSession from '@cinlan/clh-cinlan-security-scope/session'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import CinlanSecurityLedger from '@cinlan/clh-cinlan-security-ledger'
import * as ledgerSession from '@cinlan/clh-cinlan-security-ledger/session'
import CinlanSecurityEvidence from '@cinlan/clh-cinlan-security-evidence'
import * as evidenceSession from '@cinlan/clh-cinlan-security-evidence/session'
import CinlanSecurityRange from '@cinlan/clh-cinlan-security-range'
import CinlanSecurityPocKb from '../src/index.ts'
import * as pocSession from '../src/session.ts'

// Every case boots a real composition, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

/** The cordis.yml rows one boot mounts. */
function configLines(authorization: 'strict' | 'open'): string[] {
  return [
    "- name: '@cinlan/clh-llm'",
    "- name: '@cinlan/clh-session'",
    "- name: '@cinlan/clh-session-projection'",
    "- name: '@cinlan/clh-system-prompt'",
    "- name: '@cinlan/clh-tools'",
    "- name: '@cinlan/clh-tool-registry-native'",
    "- name: '@cinlan/clh-agent'",
    "- name: '@cinlan/clh-agent-loop'",
    '  config:',
    '    agents: []',
    "- name: '@cinlan/clh-cinlan-security-scope'",
    ...authorization === 'open' ? [] : ['  config:', "    authorization: 'strict'"],
    "- name: '@cinlan/clh-cinlan-security-store'",
    '  config:',
    '    maxBodyBytes: 64',
    "- name: '@cinlan/clh-cinlan-security-ledger'",
    "- name: '@cinlan/clh-cinlan-security-evidence'",
    "- name: '@cinlan/clh-cinlan-security-range'",
    "- name: '@cinlan/clh-cinlan-security-poc-kb'",
  ]
}

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined
let calls = 0

/**
 * Boot the composition and return the Host context with its scratch home.
 * @param authorization - how the authorization service is configured; the default keeps the denial cases meaningful.
 * @returns the Host context and its scratch home.
 */
async function boot(authorization: 'strict' | 'open' = 'strict'): Promise<{ ctx: Context; home: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-poc-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [...configLines(authorization), ''].join('\n'))
  const ctx = new Context()
  context = ctx
  ctx.baseUrl = pathToFileURL(directory).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@cinlan/clh-llm', LlmRuntime],
    ['@cinlan/clh-session', SessionStore],
    ['@cinlan/clh-session-projection', SessionProjectionRegistry],
    ['@cinlan/clh-system-prompt', SystemPrompt],
    ['@cinlan/clh-tools', ToolRuntime],
    ['@cinlan/clh-tool-registry-native', NativeRoot],
    ['@cinlan/clh-agent', AgentRegistry],
    ['@cinlan/clh-agent-loop', AgentLoop],
    ['@cinlan/clh-cinlan-security-scope', CinlanSecurityScope],
    ['@cinlan/clh-cinlan-security-store', CinlanSecurityStore],
    ['@cinlan/clh-cinlan-security-ledger', CinlanSecurityLedger],
    ['@cinlan/clh-cinlan-security-evidence', CinlanSecurityEvidence],
    ['@cinlan/clh-cinlan-security-range', CinlanSecurityRange],
    ['@cinlan/clh-cinlan-security-poc-kb', CinlanSecurityPocKb],
  ])
  const internal: ModuleLoaderV2 = {
    version: 'v2',
    loadCache: new Map(),
    async import(specifier) {
      const found = modules.get(specifier)
      if (found === undefined) throw new Error(`unexpected Loader import: ${specifier}`)
      return found
    },
    register(): never { throw new Error('the composition only imports rows') },
    getOrCreateModuleJob(): never { throw new Error('the composition only imports rows') },
    resolveSync(): never { throw new Error('the composition only imports rows') },
    load(): never { throw new Error('the composition only imports rows') },
  }
  ctx.loader.internal = internal
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  const unloaded = [...ctx.loader.entries()].filter(entry => entry.fiber === undefined && !entry.disabled)
  expect(unloaded.map(entry => entry.options.name)).toEqual([])
  return { ctx, home: directory }
}

/** Run one model tool call through the real executor. */
async function call(ctx: Context, agent: Agent, name: string, args: Record<string, unknown>) {
  calls += 1
  return executeModelToolFixture(ctx, {
    callId: brandString<ToolCallId>('call-' + String(calls)),
    name,
    arguments: args,
    signal: new AbortController().signal,
    agent,
  })
}

/** A valid grant whose window surrounds the current instant. */
function grant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['recon', 'scan', 'exploit', 'lateral'],
    window: {
      from: new Date(Date.now() - 3_600_000).toISOString(),
      to: new Date(Date.now() + 3_600_000).toISOString(),
    },
    ...overrides,
  }
}

/** Write one record into the scratch home's grant store. */
async function writeGrant(home: string, record: Record<string, unknown>): Promise<void> {
  const grants = join(home, 'security', 'grants')
  await mkdir(grants, { recursive: true })
  await writeFile(join(grants, String(record['id']) + '.json'), JSON.stringify(record))
}

/** Which session entries one Agent mounts. */
interface Mounts {
  readonly listener?: boolean
  readonly poc?: boolean
}

/** One Agent that mounts the session entries the case asks for. */
async function mount(ctx: Context, id: string, mounts: Mounts = {}): Promise<{ agent: Agent; entries: Fiber[] }> {
  const entries: Fiber[] = []
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (mounts.listener === true) entries.push(agentCtx.plugin(scopeSession))
      if (mounts.poc !== false) {
        entries.push(agentCtx.plugin(ledgerSession))
        entries.push(agentCtx.plugin(evidenceSession))
        entries.push(agentCtx.plugin(pocSession))
      }
    },
  })
  // The entry fibers activate once their injections resolve; one turn lets them register.
  await new Promise<void>((resolve) => { setImmediate(resolve) })
  return { agent: created.agent, entries }
}

/** The first text block of one result. */
function text(result: { content: readonly { type: string; text?: string }[] }): string {
  return result.content.map(block => block.text ?? '').join('\n')
}

/** Open one engagement through the ledger tool. */
async function open(ctx: Context, agent: Agent, id: string): Promise<void> {
  const opened = await call(ctx, agent, 'security_engagement_open', { id, name: 'Lab ' + id, scope: 'lab' })
  expect(opened.isError).toBe(false)
}

/** Record a claim and confirm it, and return the observed evidence the confirmation added. */
async function observedEvidence(ctx: Context, agent: Agent, operation: string): Promise<string> {
  const claim = await call(ctx, agent, 'security_evidence_record', {
    engagementId: 'lab',
    action: 'exploit',
    target: '10.0.0.5',
    operation,
    parameters: '-',
    result: operation + ' produced a shell',
    confidence: 'claimed',
    source: 'tool-output',
  })
  expect(claim.isError).toBe(false)
  const claimId = text(claim).split(' ')[1] ?? ''
  const confirmed = await call(ctx, agent, 'security_evidence_verify', {
    evidenceId: claimId,
    action: 'exploit',
    target: '10.0.0.5',
    verdict: 'confirm',
    verifiedResult: operation + ' confirmed by my own replay',
  })
  expect(confirmed.isError).toBe(false)
  return text(confirmed).split('observed as ')[1]?.trim() ?? ''
}

/** One recording call with a body the store's bound accepts. */
function recordCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    engagementId: 'lab',
    action: 'exploit',
    target: '10.0.0.5',
    title: 'SSH banner injection',
    body: 'craft the banner and read the reply',
    kind: 'exp',
    fingerprint: 'openssh 8.2 banner',
    tags: ['ssh'],
    ...overrides,
  }
}

beforeEach(() => { calls = 0 })

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the POC tools on the tool executor', () => {
  it('denies a recording no grant authorizes, at the listener and inside the tool body, and leaves the search unguarded', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')

    for (const agent of [guarded, toolOnly]) {
      const denied = await call(ctx, agent, 'security_poc_record', recordCall())
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
      expect(text(denied)).toContain('no authorization grant is available')
      const backfill = await call(ctx, agent, 'security_poc_backfill', {
        pocId: 'poc_x', engagementId: 'lab', action: 'exploit', target: '10.0.0.5', outcome: 'worked', evIds: ['ev_x'],
      })
      expect(backfill.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
    }

    // The search reads this machine only, so it is never refused by the guard.
    const found = await call(ctx, guarded, 'security_poc_search', { query: 'banner' })
    expect(found.isError).toBe(false)
    expect(text(found)).toContain('0 hit(s)')
  })

  it('stores an authorized record, refuses the ones the rules refuse, and reads it back over the Remote namespace', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')
    await open(ctx, guarded, 'lab')

    const recorded = await call(ctx, guarded, 'security_poc_record', recordCall())
    expect(recorded.isError).toBe(false)
    expect(text(recorded)).toContain('recorded: exp "SSH banner injection" bound to fingerprint "openssh 8.2 banner"')
    const pocId = text(recorded).split(' ')[1] ?? ''

    // A body larger than the store's bound is refused by the ledger, whatever the guard said.
    const oversized = await call(ctx, guarded, 'security_poc_record', recordCall({ body: 'x'.repeat(65) }))
    expect(oversized.error?.info?.code).toBe('SECURITY_STORE_POC_INVALID')
    // A target that is not a bare host is refused by the guard when a listener is mounted and by the body without one.
    const guardedTarget = await call(ctx, guarded, 'security_poc_record', recordCall({ target: 'https://10.0.0.5/' }))
    expect(guardedTarget.isError).toBe(true)
    const bodyTarget = await call(ctx, toolOnly, 'security_poc_record', recordCall({ target: 'https://10.0.0.5/' }))
    expect(bodyTarget.error?.info).toEqual({ name: 'SecurityPocKbError', code: 'SECURITY_POC_INVALID_ARGS' })
    expect(text(bodyTarget)).toContain('bare host')

    const found = await call(ctx, guarded, 'security_poc_search', { fingerprint: 'openssh 8.2 banner', query: 'banner' })
    expect(found.isError).toBe(false)
    expect(text(found)).toContain('1 hit(s) from library')
    expect(text(found)).toContain('playbook: no playbook path is configured')

    const page = await ctx.securityRange.listPocs({ fingerprint: 'openssh 8.2 banner' })
    expect(page.items.map(row => [row.id, row.kind, row.workedCount])).toEqual([[pocId, 'exp', 0]])
    await expect(ctx.securityRange.listPocs({ engagementId: 'ghost' }))
      .rejects.toMatchObject({ code: 'security-range/unknown-engagement' })
  })

  it('stores a record under the open authorization while the store holds no grant', async () => {
    const { ctx } = await boot('open')
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')

    expect((await call(ctx, agent, 'security_poc_record', recordCall())).isError).toBe(false)
    const found = await call(ctx, agent, 'security_poc_search', { fingerprint: 'openssh 8.2 banner', query: 'banner' })
    expect(found.isError).toBe(false)
    expect(text(found)).toContain('1 hit(s) from library')
  })

  it('records a use only with observed evidence of the same engagement', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    const recorded = await call(ctx, agent, 'security_poc_record', recordCall())
    const pocId = text(recorded).split(' ')[1] ?? ''
    const evidence = await observedEvidence(ctx, agent, 'shell')
    const claim = await call(ctx, agent, 'security_evidence_record', {
      engagementId: 'lab', action: 'exploit', target: '10.0.0.5', operation: 'banner', parameters: '-',
      result: 'the banner answered', confidence: 'claimed', source: 'tool-output',
    })
    const claimId = text(claim).split(' ')[1] ?? ''

    const refused = await call(ctx, agent, 'security_poc_backfill', {
      pocId, engagementId: 'lab', action: 'exploit', target: '10.0.0.5', outcome: 'worked', evIds: [claimId],
    })
    expect(refused.error?.info?.code).toBe('SECURITY_STORE_POC_USE_INVALID')

    const used = await call(ctx, agent, 'security_poc_backfill', {
      pocId, engagementId: 'lab', action: 'exploit', target: '10.0.0.5', outcome: 'worked', evIds: [evidence],
    })
    expect(used.isError).toBe(false)
    expect(text(used)).toContain('worked 1 time(s) and failed 0 time(s)')

    const found = await call(ctx, agent, 'security_poc_search', { fingerprint: 'openssh 8.2 banner' })
    expect(found.isError).toBe(false)
    expect(text(found)).toContain('1 hit(s)')
  })

  it('offers no POC tool to a session that mounts no entry, and withdraws the tools and the guard declarations with the entry', async () => {
    const { ctx } = await boot()
    const { agent: plain } = await mount(ctx, 'plain', { poc: false })
    for (const [name, args] of [
      ['security_poc_record', recordCall()],
      ['security_poc_search', { query: 'banner' }],
      ['security_poc_backfill', { pocId: 'poc_x', engagementId: 'lab', action: 'exploit', target: '10.0.0.5', outcome: 'worked', evIds: ['ev_x'] }],
    ] as const) {
      const missing = await call(ctx, plain, name, args)
      expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    }

    const { agent, entries } = await mount(ctx, 'guarded', { listener: true })
    expect(await ctx.securityScope.evaluate({ tool: 'security_poc_record', args: recordCall() })).toMatchObject({ kind: 'deny' })
    for (const entry of entries) await entry.dispose()
    const missing = await call(ctx, agent, 'security_poc_record', recordCall())
    expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await ctx.securityScope.evaluate({ tool: 'security_poc_record', args: recordCall() })).toEqual({ kind: 'unguarded' })
  })
})
