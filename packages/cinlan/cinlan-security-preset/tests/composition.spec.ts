/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, and agent loop, and the preset guard is
 * proved on the tool executor (`ctx.tools.execute()`).
 *
 * One Host registers four tools on the host plane. The first Agent mounts the
 * guard row in its setup context; the second mounts nothing. Only the first
 * Agent's catalog and calls are narrowed, which is the structural guarantee
 * that an ordinary session is never touched by this package.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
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
import * as guard from '../src/index.ts'

/** The row configuration as a composition supplies it. */
interface GuardConfig {
  denyTools?: string[]
  allowedTools?: string[]
  allowPresent?: boolean
}

/** One host-plane tool whose body reports that it ran. */
function probeTool(name: string) {
  return defineContentToolFixture({
    name,
    description: 'reports that it ran',
    parameters: {},
    async execute() {
      return [{ type: 'text' as const, text: `ran ${name}` }]
    },
  })
}

/** Test-only rows: four host-plane tools a security-research role must not all keep. */
const testTools = {
  name: 'cinlan-security-preset-test-tools',
  inject: ['tools'],
  apply(ctx: Context): void {
    ctx.effect(() => ctx.tools.register(probeTool('bash')), 'test-tools.bash')
    ctx.effect(() => ctx.tools.register(probeTool('write')), 'test-tools.write')
    ctx.effect(() => ctx.tools.register(probeTool('read')), 'test-tools.read')
    ctx.effect(() => ctx.tools.register(probeTool('glob')), 'test-tools.glob')
    ctx.effect(() => ctx.tools.register(probeTool('present')), 'test-tools.present')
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
  "- name: 'cordis:test-tools'",
]

let root: string | undefined
let context: Context | undefined
let calls = 0

/** Boot the composition and return the Host context. */
async function boot(): Promise<Context> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-preset-loader-'))
  root = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [...CONFIG_LINES, ''].join('\n'))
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
  return ctx
}

/** Create one Agent whose setup context mounts the guard row, or nothing. */
async function agent(ctx: Context, id: string, config?: GuardConfig, extra?: (agentCtx: Context) => void): Promise<Agent> {
  const handle = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: async (agentCtx) => {
      if (config !== undefined) await agentCtx.plugin(guard, config)
      extra?.(agentCtx)
    },
  })
  return handle.agent
}

/** Run one model tool call through the real executor. */
async function call(ctx: Context, owner: Agent, name: string) {
  calls += 1
  return executeModelToolFixture(ctx, {
    callId: brandString<ToolCallId>('call-' + String(calls)),
    name,
    arguments: {},
    signal: new AbortController().signal,
    agent: owner,
  })
}

/** The text content of one settled result. */
function text(result: Awaited<ReturnType<typeof call>>): string {
  return result.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')
}

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  calls = 0
})

describe('the guard row on the tool executor', () => {
  it('removes the denied names from the catalog and leaves an ordinary session whole', async () => {
    const ctx = await boot()
    const guarded = await agent(ctx, 'guarded', { denyTools: ['bash', 'write'], allowedTools: ['read', 'glob'] })
    const plain = await agent(ctx, 'plain')

    expect(ctx.tools.getAll(guarded).map(tool => tool.name).sort()).toEqual(['glob', 'present', 'read'])
    expect(ctx.tools.getAll(plain).map(tool => tool.name).sort()).toEqual(['bash', 'glob', 'present', 'read', 'write'])
    expect(text(await call(ctx, guarded, 'read'))).toBe('ran read')
    expect(text(await call(ctx, plain, 'bash'))).toBe('ran bash')
  })

  it('denies a denied name registered beside the guard, which no restriction masks', async () => {
    const ctx = await boot()
    const guarded = await agent(ctx, 'same-scope', { denyTools: ['bash'], allowedTools: ['read'] }, (agentCtx) => {
      agentCtx.effect(() => agentCtx.tools.register(probeTool('bash')), 'test-agent.bash')
      agentCtx.effect(() => agentCtx.tools.register(probeTool('python')), 'test-agent.python')
    })

    // The Agent's own registrations are exempt from every restriction, so only the guard can refuse them.
    expect(ctx.tools.getAll(guarded).map(tool => tool.name).sort()).toEqual(['bash', 'glob', 'present', 'python', 'read', 'write'])
    const denied = await call(ctx, guarded, 'bash')
    expect(denied.isError).toBe(true)
    expect(text(denied)).toContain('Tool "bash" is not available to this security-research role.')
    expect(text(denied)).toContain('This role may call only: read.')
    expect(denied.error?.info).toEqual({ name: 'SecurityPresetToolDeniedError', code: 'SECURITY_PRESET_TOOL_NOT_ALLOWED' })
    const unlisted = await call(ctx, guarded, 'python')
    expect(unlisted.isError).toBe(true)
    expect(text(unlisted)).toContain('Tool "python" is not available to this security-research role.')
  })

  it('lets deny win over the allowlist and admits nothing for an empty allowlist', async () => {
    const ctx = await boot()
    const overlapping = await agent(ctx, 'overlap', { denyTools: ['read'], allowedTools: ['read', 'glob'] })
    const empty = await agent(ctx, 'empty', { denyTools: [], allowedTools: [] })

    expect(ctx.tools.getAll(overlapping).map(tool => tool.name)).toEqual(['bash', 'write', 'glob', 'present'])
    expect(ctx.tools.getAll(empty).map(tool => tool.name).sort()).toEqual(['bash', 'glob', 'present', 'read', 'write'])
    expect(text(await call(ctx, overlapping, 'glob'))).toBe('ran glob')
    const denied = await call(ctx, empty, 'read')
    expect(denied.isError).toBe(true)
    expect(text(denied)).toContain('This role may call no tool at all.')
  })

  it('keeps present denied by default and admits it only with the opt-in', async () => {
    const ctx = await boot()
    const denied = await agent(ctx, 'present-off', { denyTools: ['bash', 'write'], allowedTools: ['read'] })
    const allowed = await agent(ctx, 'present-on', { denyTools: ['bash', 'write'], allowedTools: ['read'], allowPresent: true })

    const refused = await call(ctx, denied, 'present')
    expect(refused.isError).toBe(true)
    expect(text(refused)).toContain('Tool "present" is not available to this security-research role.')
    expect(text(await call(ctx, allowed, 'present'))).toBe('ran present')
  })

  it('fails the mount on an invalid list instead of narrowing silently', async () => {
    const ctx = await boot()
    for (const [id, config] of [
      ['duplicate', { denyTools: ['bash', 'bash'], allowedTools: ['read'] }],
      ['blank', { denyTools: [' '], allowedTools: ['read'] }],
      ['reserved-deny', { denyTools: ['run_code'], allowedTools: ['read'] }],
      ['reserved-allow', { denyTools: ['bash'], allowedTools: ['run_code'] }],
      ['present-without-opt-in', { denyTools: ['bash'], allowedTools: ['present'] }],
    ] as Array<[string, GuardConfig]>) {
      await expect(agent(ctx, id, config)).rejects.toThrow(/cinlan-security-preset/)
    }
  })

  it('restores the catalog when the guarded Agent is disposed', async () => {
    const ctx = await boot()
    const handle = await ctx.agents.create({
      sessionId: brandString<SessionId>('disposed'),
      setup: async (agentCtx) => { await agentCtx.plugin(guard, { denyTools: ['bash', 'write'], allowedTools: ['read'] }) },
    })
    const plain = await agent(ctx, 'survivor')
    expect(ctx.tools.getAll(handle.agent).map(tool => tool.name)).toEqual(['read', 'glob', 'present'])

    await handle.dispose()

    expect(ctx.tools.getAll(plain).map(tool => tool.name).sort()).toEqual(['bash', 'glob', 'present', 'read', 'write'])
    expect(text(await call(ctx, plain, 'write'))).toBe('ran write')
  })
})
