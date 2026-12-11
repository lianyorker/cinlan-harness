/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, and the security store, scope,
 * and finding services, and every claim is proved on the tool executor
 * (`ctx.tools.execute()`).
 *
 * Two Agents share one Host. The first mounts the scope session entry with the
 * finding entry, so a guarded call is refused at the listener; the second mounts
 * only the finding entry, so the tool body is the only enforcement point.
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
import CinlanSecurityFinding from '../src/index.ts'
import * as findingSession from '../src/session.ts'

// Every case boots a real composition, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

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
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-finding-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [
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
    "- name: '@cinlan/clh-cinlan-security-finding'",
    '',
  ].join('\n'))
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
    ['@cinlan/clh-cinlan-security-finding', CinlanSecurityFinding],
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
function grant(): Record<string, unknown> {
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
  }
}

/** Write one record into the scratch home's grant store. */
async function writeGrant(home: string, record: Record<string, unknown>): Promise<void> {
  const grants = join(home, 'security', 'grants')
  await mkdir(grants, { recursive: true })
  await writeFile(join(grants, String(record['id']) + '.json'), JSON.stringify(record))
}

/** One Agent that mounts the finding entry, with or without the scope listener. */
async function mount(ctx: Context, id: string, listener: boolean): Promise<{ agent: Agent; entries: Fiber[] }> {
  const entries: Fiber[] = []
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (listener) entries.push(agentCtx.plugin(scopeSession))
      entries.push(agentCtx.plugin(findingSession))
    },
  })
  await new Promise<void>((resolve) => { setImmediate(resolve) })
  return { agent: created.agent, entries }
}

/** One finding recording call. */
function findingCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { engagementId: 'lab', action: 'scan', target: '10.0.0.5', title: 'Open port', severity: 'low', ...overrides }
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

describe('security_finding_record on the tool executor', () => {
  it('denies a recording no grant authorizes, at the listener and inside the tool body', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await mount(ctx, 'guarded', true)
    const { agent: toolOnly } = await mount(ctx, 'tool-only', false)

    for (const agent of [guarded, toolOnly]) {
      const denied = await call(ctx, agent, 'security_finding_record', findingCall())
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
    }
  })

  it('records an authorized finding with its grant and its evidence ids', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', true)
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })

    const recorded = await call(ctx, agent, 'security_finding_record', findingCall({ evidenceRefs: ['e-1'], status: 'open' }))
    expect(recorded.isError).toBe(false)
    const page = await ctx.securityStore.listFindings('lab')
    expect(page.items.map(row => [row.title, row.severity, row.action, row.status, row.evidenceRefs, row.grantId]))
      .toEqual([['Open port', 'low', 'scan', 'open', ['e-1'], 'engagement-1']])
  })

  it('records a finding under the open authorization while the store holds no grant', async () => {
    const { ctx } = await boot('open')
    const { agent } = await mount(ctx, 'guarded', true)
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })

    expect((await call(ctx, agent, 'security_finding_record', findingCall({ evidenceRefs: ['e-1'], status: 'open' }))).isError).toBe(false)
    // The record accounts the call against the open authorization.
    expect((await ctx.securityStore.listFindings('lab')).items.map(row => [row.title, row.grantId])).toEqual([['Open port', 'open']])
  })

  it('refuses an unknown engagement and every unusable argument', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent: guarded } = await mount(ctx, 'guarded', true)
    const { agent: toolOnly } = await mount(ctx, 'tool-only', false)
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })

    const unknown = await call(ctx, guarded, 'security_finding_record', findingCall({ engagementId: 'ghost' }))
    expect(unknown.error?.info?.code).toBe('SECURITY_STORE_ENGAGEMENT_UNKNOWN')

    for (const args of [findingCall({ severity: 'urgent' }), findingCall({ evidenceRefs: [''] })]) {
      const refused = await call(ctx, toolOnly, 'security_finding_record', args)
      expect(refused.isError).toBe(true)
      expect(['SECURITY_FINDING_INVALID_ARGS', 'INVALID_ARGS']).toContain(refused.error?.info?.code)
    }
    const target = await call(ctx, toolOnly, 'security_finding_record', findingCall({ target: '10.0.0.5:443' }))
    expect(target.error?.info).toEqual({ name: 'SecurityFindingError', code: 'SECURITY_FINDING_INVALID_ARGS' })
  })

  it('offers no finding tool to a session that mounts no entry and withdraws it when the entry unloads', async () => {
    const { ctx } = await boot()
    const plain = (await ctx.agents.create({ sessionId: brandString<SessionId>('plain') })).agent
    expect((await call(ctx, plain, 'security_finding_record', findingCall())).error?.info?.code).toBe('UNKNOWN_TOOL')

    const { agent, entries } = await mount(ctx, 'guarded', true)
    for (const entry of entries) await entry.dispose()
    expect((await call(ctx, agent, 'security_finding_record', findingCall())).error?.info?.code).toBe('UNKNOWN_TOOL')
  })
})
