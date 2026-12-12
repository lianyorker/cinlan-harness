/**
 * The six security-research presets through the shipped Web Loader: the real
 * tool registry, agent registry, preset registry, subagent runtime, and the
 * security Host services of `@cinlan/cinlan-security-bundle`. Only the model
 * is scripted, so every assertion runs without a provider key.
 */
import { defineContentToolFixture, executeToolFixture, stepToolNames } from '@cinlan/clh-tool-testkit'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@cinlan/cordis'
import { createRuntimeResolution, loadProfile, PluginPackages, type Profile } from '@cinlan/clh-app-boot'
import { provideCmdline } from '@cinlan/clh-cmdline'
import { brandString } from '@cinlan/clh-brand'
import { LlmAdapter, createUserMessage, type ToolCallId } from '@cinlan/clh-llm'
import type { GenerateOptions, LlmResolvedModelInfo, StreamChunk } from '@cinlan/clh-llm'
import type { Agent } from '@cinlan/clh-agent'
import type { SessionId } from '@cinlan/clh-session'
import type { PatchOptions } from '@cinlan/cordis-plugin-include'
import type {} from '@cinlan/clh-agent-preset-registry'
import type {} from '@cinlan/clh-subagent'
import type {} from '@cinlan/clh-system-prompt'
import type {} from '@cinlan/clh-tools'
import { ToolStep } from '@cinlan/clh-tools/pipeline'
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest'
import { DEFAULT_ALLOWED_TOOLS, DEFAULT_DENY_TOOLS } from '@cinlan/clh-cinlan-security-preset'

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const INSTALL_ANCHOR = join(REPO_ROOT, 'apps/cli/package.json')
const BUNDLES = ['@cinlan/clh-base', '@cinlan/clh-web-app', '@cinlan/cinlan-security-bundle'] as const
const COMMANDER = 'security-research'
const ROLES = ['security-recon', 'security-assess', 'security-vuln', 'security-exploit', 'security-internal'] as const
const PRESETS = [COMMANDER, ...ROLES] as const
const SECURITY_TOOLS = DEFAULT_ALLOWED_TOOLS.filter(name => name.startsWith('security_'))
const ROLE_TOOLS = DEFAULT_ALLOWED_TOOLS.filter(name => name !== 'subagent')
/** Execution and write tools the catalog of a security-research role must never hold. */
const FORBIDDEN = ['bash', 'pwsh', 'write', 'edit', 'apply_patch', 'run_code', 'terminal_open', 'present', 'plugin_manager']

/** Deterministic model responses; an optional gate holds a stream open so a child stays resident. */
class ScriptedAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []

  constructor(private readonly gate?: Promise<void>) {
    super()
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 100_000 } })
  }

  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    if (this.gate !== undefined) await this.gate
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Ready.' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

/** One tool whose body reports that it ran. */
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

/**
 * Boot the shipped Web composition with the security bundle stacked on it, minus
 * the rows that would bind a port, touch the network, or write outside the test.
 */
async function bootSecurity(home: string): Promise<Context> {
  const { boot } = createRequire(import.meta.url)(join(REPO_ROOT, 'packages/boot/app-boot/lib/index.js')) as typeof import('@cinlan/clh-app-boot')
  const overrides: PatchOptions[] = [
    { id: 'storage-json', config: { root: join(home, 'storages') } },
    { id: 'session-persistence-jsonl', config: { root: join(home, 'sessions') } },
    { id: 'attachment-local', config: { clhHome: home } },
    { id: 'webserver', disabled: true },
    { id: 'hmr', disabled: true },
    { id: 'web-runtime', disabled: true },
    { id: 'session-telemetry-otel', disabled: true },
    { id: 'desktop-product-telemetry', disabled: true },
    { id: 'product-analytics', disabled: true },
    { id: 'modules', disabled: true },
    { id: 'connection', disabled: true },
    { id: 'session-log-download', disabled: true },
    { id: 'open-in-app', disabled: true },
    { id: 'client-hmr', disabled: true },
    { id: 'directory-picker', disabled: true },
    { insert: [
      { id: 'directory-picker-browse', name: '@cinlan/clh-host-directory-picker-browse' },
      { id: 'ui-directory-picker-browse', name: '@cinlan/clh-client-ui-directory-picker-browse' },
    ] },
    // The browser half of the bundle needs the client roster this Host-only composition disables.
    { id: 'client-ui-security-range', disabled: true },
    { id: 'agent-preset-registry', config: { default: 'standard' } },
  ]
  const profileDir = join(home, 'profiles', 'web')
  await mkdir(profileDir, { recursive: true })
  await writeFile(join(profileDir, 'package.json'), JSON.stringify({
    private: true,
    dependencies: Object.fromEntries(BUNDLES.map(name => [name, 'workspace:*'])),
    clh: { profile: { bundles: [...BUNDLES] } },
  }, null, 2) + '\n')
  const profile: Profile = loadProfile('dsh-security-presets', 'web', INSTALL_ANCHOR, home, { userLayer: false })
  expect(profile.skippedBundles).toEqual([])
  const resolution = await createRuntimeResolution({ installAnchor: INSTALL_ANCHOR, home, profile })
  const rootConfig = join(profileDir, 'cordis.yml')
  await writeFile(rootConfig, '[]\n')
  return await boot('dsh-security-presets', rootConfig, [...profile.layers.flatMap(layer => layer.patches), ...overrides], async (bootCtx) => {
    bootCtx.provide('profileContext', { name: 'web', dir: profileDir, patchPath: profile.patchPath,
      installAnchor: INSTALL_ANCHOR, home, cwd: home, startedBundles: [...BUNDLES], overlayPaths: [], telemetryDisabledEnv: '1' })
    await bootCtx.plugin(PluginPackages, { resolution })
    bootCtx.provide('connection', {
      fetch: { register: () => () => {} },
      rpc: { intercept: () => () => {} },
    } as never)
    provideCmdline(bootCtx, { args: [], exit: () => {} })
  })
}

/** Tools an Agent's next step can call. */
const toolNames = async (ctx: Context, agent: Agent): Promise<string[]> =>
  stepToolNames(await ctx.systemPrompt.assemble({ scope: agent, agent, toolStep: ToolStep.capture(ctx.tools, agent) }))

/** The structured error identity of one settled result. */
function info(result: Awaited<ReturnType<typeof call>>): unknown {
  return result.isError ? result.error.info : undefined
}

/** The text content of one settled result. */
function text(result: { content: readonly { type: string; text?: string }[] }): string {
  return result.content.flatMap(block => block.type === 'text' ? [block.text ?? ''] : []).join('')
}

let ctx: Context
let home: string
let savedHome: string | undefined
let calls = 0

/** Create one Agent composed from a preset. */
async function presetAgent(preset: string, provider = 'security-preset-test'): Promise<Agent> {
  const handle = await ctx.agents.create({
    sessionId: brandString<SessionId>(`${preset}-${randomUUID()}`),
    agentOptions: { provider, model: provider },
    setup: agentCtx => ctx.agentPresets.mount(agentCtx, preset).then(() => undefined),
  })
  onTestFinished(() => handle.dispose())
  return handle.agent
}

/** Run one tool call through the real executor. */
async function call(agent: Agent, name: string, args: Record<string, unknown> = {}) {
  calls += 1
  return executeToolFixture(ctx, {
    agent, callId: brandString<ToolCallId>(`security-call-${String(calls)}`), name, arguments: args,
    signal: new AbortController().signal,
  })
}

describe.skipIf(!existsSync(join(REPO_ROOT, 'packages/boot/app-boot/lib/index.js')))('the security-research presets', () => {
  beforeAll(async () => {
    home = await mkdtemp(join(tmpdir(), 'dsh-security-presets-'))
    savedHome = process.env.CLH_HOME
    process.env.CLH_HOME = home
    ctx = await bootSecurity(home)
    ctx.llm.registerAdapter(['security-preset-test'], new ScriptedAdapter())
  }, 180_000)

  afterAll(async () => {
    try {
      await ctx?.fiber.dispose()
    } finally {
      if (savedHome === undefined) delete process.env.CLH_HOME
      else process.env.CLH_HOME = savedHome
      if (home !== undefined) await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }, 120_000)

  it('registers the six presets beside the shipped ones, marked built-in', async () => {
    const listed = await ctx.agentPresets.list()
    expect(listed.map(preset => preset.id)).toEqual(expect.arrayContaining([...PRESETS]))
    for (const preset of PRESETS) {
      expect(await ctx.agentPresets.resolve(preset)).toEqual({ id: preset })
      expect(listed.find(row => row.id === preset)?.builtIn).toBe(true)
    }
  })

  it.each(PRESETS)('composes %s with only the allowlist visible and every session entry mounted', async (preset) => {
    const agent = await presetAgent(preset)
    const names = await toolNames(ctx, agent)
    const allowed = preset === COMMANDER ? DEFAULT_ALLOWED_TOOLS : ROLE_TOOLS

    expect(names).toEqual(expect.arrayContaining(SECURITY_TOOLS))
    expect(names.filter(name => !allowed.includes(name))).toEqual([])
    for (const name of FORBIDDEN) expect(names).not.toContain(name)
    expect(names.includes('subagent')).toBe(preset === COMMANDER)
    expect(names).toEqual(expect.arrayContaining(['read', 'glob', 'grep', 'todo_write', 'list_agents', 'send_message']))
  })

  it.each(PRESETS)('offers the skill loader in the catalog of %s, and the guard admits its call', async (preset) => {
    const agent = await presetAgent(preset)
    expect(await toolNames(ctx, agent)).toContain('skill')

    const missing = await call(agent, 'skill', { name: 'no-such-security-skill' })
    expect(text(missing)).not.toContain('is not available to this security-research role')
    expect(text(missing)).toContain('is unknown or no longer available')
  })

  it.each(PRESETS)('gates security_exec through the authorization scope of %s', async (preset) => {
    const agent = await presetAgent(preset)
    const denied = await call(agent, 'security_exec', {})
    expect(denied.isError).toBe(true)
    expect(text(denied)).toContain('Tool "security_exec" cannot run without a target')
  })

  it('denies an execution tool registered beside the preset guard, and leaves another session alone', async () => {
    const guarded = await presetAgent('security-recon')
    guarded.ctx.effect(() => guarded.ctx.tools.register(probeTool('bash')), 'test.bash')
    guarded.ctx.effect(() => guarded.ctx.tools.register(probeTool('python')), 'test.python')
    const plain = await presetAgent('standard')
    plain.ctx.effect(() => plain.ctx.tools.register(probeTool('bash')), 'test.plain-bash')

    for (const name of ['bash', 'python']) {
      const denied = await call(guarded, name)
      expect(denied.isError).toBe(true)
      expect(text(denied)).toContain(`Tool "${name}" is not available to this security-research role.`)
      expect(info(denied)).toEqual({ name: 'SecurityPresetToolDeniedError', code: 'SECURITY_PRESET_TOOL_NOT_ALLOWED' })
    }
    const unaffected = await call(plain, 'bash')
    expect(unaffected.isError).toBe(false)
    expect(text(unaffected)).toBe('ran bash')
  })

  it('locks the preset after the first turn and records a selection made while blank', async () => {
    const agent = await presetAgent('security-research')
    expect(agent.session.snapshotEvents().some(event => event.type === 'agent-preset/selected')).toBe(false)

    expect(await ctx.agentPresets.select(agent, 'security-recon')).toBe('security-recon')
    expect(agent.session.snapshotEvents().some(event => event.type === 'agent-preset/selected'
      && event.data.agentPreset === 'security-recon')).toBe(true)
    expect(await toolNames(ctx, agent)).not.toContain('subagent')

    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Reply with Ready.' }], source: { kind: 'user' } }))
    await agent.whenIdle()
    await expect(ctx.agentPresets.select(agent, 'security-research')).rejects.toThrow(/already started/)
  })

  it('exposes only the five role presets to the commander delegation tool', async () => {
    const agent = await presetAgent(COMMANDER)
    const schema = ctx.tools.getAll(agent).find(tool => tool.name === 'subagent')
    expect(schema?.parameters.properties).toHaveProperty('agent_preset')
    const properties = schema?.parameters.properties as Record<string, { enum?: string[] }>
    expect(properties['agent_preset']?.enum).toEqual([...ROLES])

    const refused = await call(agent, 'subagent', { description: 'out of roster', prompt: 'Start.', agent_preset: 'standard' })
    expect(refused.isError).toBe(true)
    expect(text(refused)).toContain('"agent_preset" must be one of')
    for (const role of ROLES) expect(text(refused)).toContain(role)
  })

  it('runs the subagent tree with the bundle concurrency gate of three', async () => {
    expect(ctx.subagents.maxActiveSubagents).toBe(3)
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => { release = resolve })
    const unregister = ctx.llm.registerAdapter(['security-gate-test'], new ScriptedAdapter(gate))
    onTestFinished(unregister)
    const agent = await presetAgent(COMMANDER, 'security-gate-test')
    try {
      for (const role of ROLES.slice(0, 3)) {
        const started = await call(agent, 'subagent', { description: `gate ${role}`, prompt: 'Hold.', agent_preset: role })
        expect(started.isError, text(started)).toBe(false)
      }
      const refused = await call(agent, 'subagent', { description: 'gate fourth', prompt: 'Hold.', agent_preset: 'security-recon' })
      expect(refused.isError).toBe(true)
      expect(text(refused)).toContain('subagent limit reached')
    } finally {
      release()
    }
  }, 120_000)

  it.each(PRESETS)('renders the %s persona with the three disciplines and the four-part handoff', async (preset) => {
    const agent = await presetAgent(preset)
    const assembly = await ctx.systemPrompt.assemble({ scope: agent, agent })
    const persona = assembly.sections.find(section => section.name === 'deployment:persona-prefix')
    expect(persona?.text).toContain(preset)
    for (const phrase of [
      '执行规则', '不要事先查找、读取或核对授权记录', '证据铁律', '无证据 = 0', '自己造的证据不算', '真隧道才算边界', 'claimed / inferred 必须核实后才能升为 observed',
      '脱敏', '跨阶段零复用', 'security_exec', '收尾四段交接', '① 结论', '② 证据引用（ev_ids）', '③ 未决问题（residual）', '④ 建议下一步',
    ]) {
      expect(persona?.text, `${preset} persona lacks ${phrase}`).toContain(phrase)
    }
  })

  it('keeps the bundle deny list aligned with the package default', async () => {
    const patch = readFileSync(join(REPO_ROOT, 'packages/cinlan/cinlan-security-bundle/presets/security-research.patch.yml'), 'utf8')
    for (const name of DEFAULT_DENY_TOOLS) expect(patch).toContain(`- ${name}\n`)
    for (const name of ROLE_TOOLS) expect(patch).toContain(`- ${name}\n`)
  })
})
