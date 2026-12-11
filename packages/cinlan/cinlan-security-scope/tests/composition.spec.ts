/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, and agent loop, and the guard is proved on
 * the tool executor (`ctx.tools.execute()`) rather than on `evaluate()`.
 *
 * Two Agents share one Host. The first mounts the session entry in its own
 * setup context; the second mounts nothing. Only the first Agent's calls are
 * gated, which is the structural guarantee that an ordinary session is never
 * touched by this package.
 *
 * The service defaults to `open` authorization, under which a call no grant
 * covers is allowed. The denial cases boot `strict`; the last case boots the
 * default.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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
import { defineContentToolFixture, executeModelToolFixture } from '@cinlan/clh-tool-testkit'
import CinlanSecurityScope from '../src/index.ts'
import * as sessionEntry from '../src/session.ts'

/** One target-taking tool that reports the target its body received. */
function probeTool(name: string) {
  return defineContentToolFixture({
    name,
    description: 'reports the target it received',
    parameters: { target: { type: 'string' } },
    async execute(args) {
      return [{ type: 'text' as const, text: 'executed ' + (args.target ?? '') }]
    },
  })
}

/** One target- and action-taking tool that reports both arguments its body received. */
function actionProbeTool(name: string) {
  return defineContentToolFixture({
    name,
    description: 'reports the target and action it received',
    parameters: { target: { type: 'string' }, action: { type: 'string' } },
    async execute(args) {
      return [{ type: 'text' as const, text: 'executed ' + (args.target ?? '') + ' ' + (args.action ?? '') }]
    },
  })
}

/** Test-only rows: four tools, three of them declared guarded. */
const testTools = {
  name: 'cinlan-security-scope-test-tools',
  inject: ['tools', 'securityScope'],
  apply(ctx: Context): void {
    ctx.effect(() => ctx.tools.register(probeTool('probe_scan')), 'test-tools.probe_scan')
    ctx.effect(() => ctx.tools.register(probeTool('probe_exploit')), 'test-tools.probe_exploit')
    ctx.effect(() => ctx.tools.register(probeTool('probe_plain')), 'test-tools.probe_plain')
    ctx.effect(() => ctx.tools.register(actionProbeTool('probe_action')), 'test-tools.probe_action')
    ctx.effect(
      () => ctx.securityScope.registerTool({ name: 'probe_scan', action: 'scan', targetArg: 'target' }),
      'test-guard.probe_scan',
    )
    ctx.effect(
      () => ctx.securityScope.registerTool({ name: 'probe_exploit', action: 'exploit', targetArg: 'target' }),
      'test-guard.probe_exploit',
    )
    ctx.effect(
      () => ctx.securityScope.registerTool({ name: 'probe_action', actionArg: 'action', targetArg: 'target' }),
      'test-guard.probe_action',
    )
  },
}

const CONFIG_LINES = [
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
  '  config:',
  "    authorization: 'strict'",
  "- name: 'cordis:test-tools'",
]

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined
let calls = 0

/**
 * Boot the composition and return the Host context with its scratch home.
 * @param authorization - the authorization mode the service is configured with; the default keeps the strict rows.
 * @returns the Host context and its scratch home.
 */
async function boot(authorization: 'open' | 'strict' = 'strict'): Promise<{ ctx: Context; home: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-scope-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [...CONFIG_LINES, ''].join('\n')
    .replace("authorization: 'strict'", 'authorization: ' + JSON.stringify(authorization)))
  const ctx = new Context()
  context = ctx
  ctx.baseUrl = pathToFileURL(directory).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  ctx.loader.builtins['test-tools'] = testTools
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

/** A valid record whose window surrounds the current instant. */
function grant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['scan'],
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

beforeEach(() => { calls = 0 })

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the session entry on the tool executor under strict authorization', () => {
  it('denies a guarded call when the store holds no grant, and leaves an ordinary session alone', async () => {
    const { ctx } = await boot()
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent
    const plain = (await ctx.agents.create({ sessionId: brandString<SessionId>('plain') })).agent

    const denied = await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })
    expect(denied.isError).toBe(true)
    expect(denied.content[0]).toMatchObject({
      text: 'Error: Tool "probe_scan" is not authorized to act on "10.0.0.5": no authorization grant is available. '
        + 'Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.',
    })
    expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })

    // The same Host, the same tool, an Agent without the session entry: nothing is gated.
    expect(await call(ctx, plain, 'probe_scan', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
    // An unguarded tool runs for the guarded Agent too.
    expect(await call(ctx, guarded, 'probe_plain', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
  })

  it('denies a target outside every grant, an action no grant lists, an expired window, and a call without a target', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent

    const outside = await call(ctx, guarded, 'probe_scan', { target: '10.0.1.5' })
    expect(outside.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED' })
    expect(outside.content[0]).toMatchObject({
      text: 'Error: Tool "probe_scan" is not authorized to act on "10.0.1.5": no grant covers this target. '
        + 'Ask the user to extend a grant to it, or stop and report that it is out of scope.',
    })

    const action = await call(ctx, guarded, 'probe_exploit', { target: '10.0.0.5' })
    expect(action.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED' })
    expect(action.content[0]).toMatchObject({
      text: 'Error: Tool "probe_exploit" is not authorized for the "exploit" action on "10.0.0.5": no grant permits that action. '
        + 'Ask the user for a grant that covers it, or stop and report that it is not authorized.',
    })

    // A grant that covers the target but whose window has passed is reported as a closed window, not as an unknown target.
    await writeGrant(home, grant({
      id: 'engagement-2',
      targets: ['192.168.0.0/24'],
      window: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' },
    }))
    expect((await call(ctx, guarded, 'probe_scan', { target: '192.168.0.5' })).error?.info)
      .toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_WINDOW_CLOSED' })

    const missing = await call(ctx, guarded, 'probe_scan', {})
    expect(missing.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_TARGET_MISSING' })
    expect(missing.content[0]).toMatchObject({
      text: 'Error: Tool "probe_scan" cannot run without a target: its "target" argument is missing or empty. '
        + 'Call it again with "target" set to the exact host you intend to act on (an IP address or a domain name), '
        + 'or ask the user to authorize this work first.',
    })
  })

  it('runs the tool body when a grant authorizes the call', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent
    expect(await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
  })

  it('runs the tool body when a grant that declares no window authorizes the call', async () => {
    const { ctx, home } = await boot()
    const open = grant()
    delete open['window']
    await writeGrant(home, open)
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent
    expect(await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
  })

  it('denies a call whose action argument is missing or unknown, and runs it when the argument names an authorized class', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent

    for (const args of [{ target: '10.0.0.5' }, { target: '10.0.0.5', action: 'enumerate' }]) {
      const denied = await call(ctx, guarded, 'probe_action', args)
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_ACTION_MISSING' })
      const reason = denied.content.map(block => ('text' in block ? block.text : '')).join('')
      expect(reason).toContain('its "action" argument must be one of recon, scan, exploit, lateral')
    }
    expect(await call(ctx, guarded, 'probe_action', { target: '10.0.0.5', action: 'scan' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5 scan' }],
    })
  })

  it('stops guarding when the registry entry is withdrawn and when the entry fiber is disposed', async () => {
    const { ctx } = await boot()
    let entry: Fiber | undefined
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: (agentCtx) => { entry = agentCtx.plugin(sessionEntry) },
    })).agent
    expect((await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })).isError).toBe(true)

    const withdraw = ctx.securityScope.registerTool({ name: 'probe_plain', action: 'scan', targetArg: 'target' })
    expect((await call(ctx, guarded, 'probe_plain', { target: '10.0.0.5' })).error?.info)
      .toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
    await withdraw()
    expect(await call(ctx, guarded, 'probe_plain', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })

    await entry?.dispose()
    expect(await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
  })
})

describe('the session entry on the tool executor under open authorization', () => {
  it('is the default and runs a guarded call while the store holds no grant', async () => {
    const { ctx } = await boot('open')
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent
    expect(ctx.securityScope.authorization).toBe('open')

    expect(await call(ctx, guarded, 'probe_scan', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
    // The call still needs a target.
    const missing = await call(ctx, guarded, 'probe_scan', {})
    expect(missing.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_TARGET_MISSING' })
  })

  it('runs a call a grant does not cover and a call an expired grant covered', async () => {
    const { ctx, home } = await boot('open')
    await writeGrant(home, grant({ id: 'expired', targets: ['192.168.0.0/24'], window: { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' } }))
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(sessionEntry) },
    })).agent
    for (const [tool, args] of [
      ['probe_scan', { target: '10.0.0.5' }],
      ['probe_scan', { target: '192.168.0.5' }],
      ['probe_exploit', { target: '10.0.0.5' }],
      ['probe_action', { target: '10.0.0.5', action: 'lateral' }],
    ] as const) {
      expect(await call(ctx, guarded, tool, args)).toMatchObject({ isError: false })
    }
  })
})
