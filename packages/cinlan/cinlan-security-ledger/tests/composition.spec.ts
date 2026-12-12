/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, and the security store,
 * scope, ledger, finding, and range services, and every claim is proved on the
 * tool executor (`ctx.tools.execute()`) or on the Remote namespace the panel
 * reads.
 *
 * Three Agents share one Host. The first mounts the scope session entry with
 * the ledger and finding entries, so a guarded call is refused at the listener;
 * the second mounts only the ledger and finding entries, so the tool body is
 * the only enforcement point; the third mounts nothing, which is the
 * structural guarantee that an ordinary session has no ledger tool.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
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
import { defineContentToolFixture, executeModelToolFixture } from '@cinlan/clh-tool-testkit'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import * as scopeSession from '@cinlan/clh-cinlan-security-scope/session'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import CinlanSecurityFinding from '@cinlan/clh-cinlan-security-finding'
import * as findingSession from '@cinlan/clh-cinlan-security-finding/session'
import CinlanSecurityRange from '@cinlan/clh-cinlan-security-range'
import CinlanSecurityLedger from '../src/index.ts'
import * as ledgerSession from '../src/session.ts'

// Every case boots a real composition, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

/** One unguarded tool that reports the arguments its body received. */
function probeTool(name: string) {
  return defineContentToolFixture({
    name,
    description: 'reports the arguments it received',
    parameters: { target: { type: 'string' } },
    async execute(args) {
      return [{ type: 'text' as const, text: 'executed ' + (args.target ?? '') }]
    },
  })
}

/** Test-only row: one unguarded tool beside the ledger tools. */
const testTools = {
  name: 'cinlan-security-ledger-test-tools',
  inject: ['tools'],
  apply(ctx: Context): void {
    ctx.effect(() => ctx.tools.register(probeTool('probe_plain')), 'test-tools.probe_plain')
  },
}

/** What one boot varies. */
interface BootOptions {
  /** Maximum page size the store enforces. */
  readonly maxPageSize?: number
  /** Maximum report size the ledger enforces. */
  readonly maxReportBytes?: number
  /** How the authorization service is configured; the default is `strict`, so the denial cases keep their meaning. */
  readonly authorization?: 'strict' | 'open'
}

/** The cordis.yml rows one boot mounts. */
function configLines(options: BootOptions): string[] {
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
    ...options.authorization === 'open' ? [] : ['  config:', "    authorization: 'strict'"],
    "- name: '@cinlan/clh-cinlan-security-store'",
    '  config:',
    `    maxPageSize: ${String(options.maxPageSize ?? 200)}`,
    "- name: '@cinlan/clh-cinlan-security-ledger'",
    '  config:',
    `    maxReportBytes: ${String(options.maxReportBytes ?? 1_048_576)}`,
    "- name: '@cinlan/clh-cinlan-security-finding'",
    "- name: '@cinlan/clh-cinlan-security-range'",
    "- name: 'cordis:test-tools'",
  ]
}

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined
let calls = 0

/** Boot the composition and return the Host context with its scratch home. */
async function boot(options: BootOptions = {}): Promise<{ ctx: Context; home: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-ledger-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [...configLines(options), ''].join('\n'))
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
    ['@cinlan/clh-cinlan-security-store', CinlanSecurityStore],
    ['@cinlan/clh-cinlan-security-ledger', CinlanSecurityLedger],
    ['@cinlan/clh-cinlan-security-finding', CinlanSecurityFinding],
    ['@cinlan/clh-cinlan-security-range', CinlanSecurityRange],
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
  readonly ledger?: boolean
  readonly finding?: boolean
}

/** One Agent that mounts the session entries the case asks for. */
async function mount(ctx: Context, id: string, mounts: Mounts = {}): Promise<{ agent: Agent; entries: Fiber[] }> {
  const entries: Fiber[] = []
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (mounts.listener === true) entries.push(agentCtx.plugin(scopeSession))
      if (mounts.ledger !== false) entries.push(agentCtx.plugin(ledgerSession))
      if (mounts.finding !== false) entries.push(agentCtx.plugin(findingSession))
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

/** One asset recording call. */
function assetCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { engagementId: 'lab', action: 'scan', target: '10.0.0.5', kind: 'host', ...overrides }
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

describe('the ledger tools on the tool executor', () => {
  it('denies a guarded recording no grant authorizes, at the listener and inside the tool body', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')

    for (const [agent, args, name] of [
      [guarded, assetCall(), 'security_asset_record'],
      [guarded, findingCall(), 'security_finding_record'],
      [toolOnly, assetCall(), 'security_asset_record'],
      [toolOnly, findingCall(), 'security_finding_record'],
    ] as const) {
      const denied = await call(ctx, agent, name, args)
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
      expect(text(denied)).toContain('no authorization grant is available')
    }
  })

  it('writes an authorized asset and finding and reads them back over the Remote namespace', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })

    expect(await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Internal lab', scope: 'lab' })).toMatchObject({ isError: false })
    const asset = await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['443/tcp'] }))
    expect(asset.isError).toBe(false)
    expect(text(asset)).toContain('10.0.0.5')
    const finding = await call(ctx, agent, 'security_finding_record', findingCall({ evidenceRefs: ['e-1'] }))
    expect(finding.isError).toBe(false)

    const assets = await ctx.securityRange.listAssets('lab')
    expect(assets.items.map(row => [row.target, row.kind, row.ports, row.grantId])).toEqual([['10.0.0.5', 'host', ['443/tcp'], 'engagement-1']])
    const findings = await ctx.securityRange.listFindings('lab')
    expect(findings.items.map(row => [row.title, row.severity, row.evidenceRefs])).toEqual([['Open port', 'low', ['e-1']]])
    expect((await ctx.securityRange.listEngagements()).map(summary => summary.id)).toEqual(['lab'])
  })

  it('records an asset under the open authorization while the store holds no grant', async () => {
    const { ctx } = await boot({ authorization: 'open' })
    const { agent } = await mount(ctx, 'guarded', { listener: true })

    expect(await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Internal lab', scope: 'lab' })).toMatchObject({ isError: false })
    expect((await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['443/tcp'] }))).isError).toBe(false)
    // The record accounts the call against the open authorization.
    expect((await ctx.securityRange.listAssets('lab')).items.map(row => [row.target, row.grantId])).toEqual([['10.0.0.5', 'open']])
  })

  it('refuses an unknown engagement, a second engagement id, and every unusable argument', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')
    expect(await call(ctx, guarded, 'security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' })).toMatchObject({ isError: false })

    const unknown = await call(ctx, guarded, 'security_asset_record', assetCall({ engagementId: 'ghost' }))
    expect(unknown.isError).toBe(true)
    expect(unknown.error?.info?.code).toBe('SECURITY_STORE_ENGAGEMENT_UNKNOWN')
    expect((await ctx.securityRange.listAssets('lab')).items).toEqual([])

    const duplicate = await call(ctx, guarded, 'security_engagement_open', { id: 'lab', name: 'Other', scope: 'lab' })
    expect(duplicate.error?.info?.code).toBe('SECURITY_STORE_ENGAGEMENT_EXISTS')

    for (const args of [
      { id: 'Lab One', name: 'Lab', scope: 'lab' },
      { id: 'lab-2', name: 'Lab', scope: 'internet' },
    ]) {
      const refused = await call(ctx, guarded, 'security_engagement_open', args)
      expect(refused.isError).toBe(true)
      expect(['SECURITY_LEDGER_INVALID_ARGS', 'INVALID_ARGS']).toContain(refused.error?.info?.code)
    }

    const severity = await call(ctx, guarded, 'security_finding_record', findingCall({ severity: 'urgent' }))
    expect(severity.isError).toBe(true)
    expect(['SECURITY_FINDING_INVALID_ARGS', 'INVALID_ARGS']).toContain(severity.error?.info?.code)

    // A target that is not a bare host is refused by the guard when a listener is mounted and by the body without one.
    const guardedTarget = await call(ctx, guarded, 'security_asset_record', assetCall({ target: 'https://10.0.0.5/' }))
    expect(guardedTarget.isError).toBe(true)
    const bodyTarget = await call(ctx, toolOnly, 'security_asset_record', assetCall({ target: 'https://10.0.0.5/' }))
    expect(bodyTarget.error?.info).toEqual({ name: 'SecurityLedgerError', code: 'SECURITY_LEDGER_INVALID_ARGS' })
    expect(text(bodyTarget)).toContain('bare host')
  })

  it('updates an asset that is recorded again', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' })
    await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['443/tcp'] }))
    await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['80/tcp', '443/tcp'], status: 'confirmed' }))

    const [asset] = (await ctx.securityRange.listAssets('lab')).items
    expect(asset?.ports).toEqual(['443/tcp', '80/tcp'])
    expect(asset?.status).toBe('confirmed')
    expect(Date.parse(asset?.lastSeen ?? '')).toBeGreaterThanOrEqual(Date.parse(asset?.firstSeen ?? ''))
  })

  it('bounds the ledger query and continues it with the cursor it returns', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' })
    for (const target of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      expect(await call(ctx, agent, 'security_asset_record', assetCall({ target }))).toMatchObject({ isError: false })
    }

    const whole = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', limit: 3 })
    expect(whole.isError).toBe(false)
    expect(text(whole)).toBe('3 assets row(s)')

    const first = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', limit: 2 })
    expect(text(first)).toContain('2 assets row(s); more rows follow, continue with cursor ')
    const cursor = text(first).split('continue with cursor ')[1]?.trim()
    expect(cursor).toBeDefined()

    const second = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', limit: 2, cursor })
    expect(text(second)).toBe('1 assets row(s)')

    const invalid = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', cursor: 'not-a-cursor' })
    expect(invalid.error?.info?.code).toBe('SECURITY_STORE_CURSOR_INVALID')
    // A blank cursor names no page, so the listing starts over like one that passed no cursor.
    const blank = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', limit: 2, cursor: '' })
    expect(blank.isError).toBe(false)
    expect(text(blank)).toBe(text(first))
    const unscoped = await call(ctx, agent, 'security_ledger_query', { kind: 'findings' })
    expect(unscoped.error?.info).toEqual({ name: 'SecurityLedgerError', code: 'SECURITY_LEDGER_INVALID_ARGS' })
  })

  it('caps a query at the configured page size', async () => {
    const { ctx, home } = await boot({ maxPageSize: 2 })
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' })
    for (const target of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      await call(ctx, agent, 'security_asset_record', assetCall({ target }))
    }

    const capped = await call(ctx, agent, 'security_ledger_query', { kind: 'assets', engagementId: 'lab', limit: 50 })
    expect(text(capped)).toContain('2 assets row(s); more rows follow')
  })

  it('writes the engagement report to the security reports directory', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Internal lab', scope: 'lab' })
    await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['443/tcp'] }))
    await call(ctx, agent, 'security_finding_record', findingCall({ severity: 'high', status: 'confirmed' }))

    const exported = await call(ctx, agent, 'security_report_export', { engagementId: 'lab', remediation: ['Close the exposed port.'] })
    expect(exported.isError).toBe(false)
    const path = join(home, 'security', 'reports', 'lab', 'report.md')
    expect(existsSync(path)).toBe(true)
    const report = await readFile(path, 'utf8')
    expect(report).toContain('# Security research report: Internal lab')
    expect(report).toContain('10.0.0.5')
    expect(report).toContain('Open port')
    expect(report).toContain('- Close the exposed port.')
    expect(text(exported)).toContain(path)

    // A finding that is neither confirmed nor exploited, or below medium, is a self-check row, not a deliverable one.
    await call(ctx, agent, 'security_finding_record', findingCall({ title: 'Verbose banner', severity: 'low' }))
    const deliverable = await readFile(path, 'utf8')
    expect(deliverable).not.toContain('Verbose banner')
    const selfCheck = await call(ctx, agent, 'security_report_export', { engagementId: 'lab', all: true })
    expect(text(selfCheck)).toContain('self-check with every finding')
    expect(await readFile(path, 'utf8')).toContain('Verbose banner')
  })

  it('cuts a report that exceeds the configured size and says so', async () => {
    const { ctx, home } = await boot({ maxReportBytes: 200 })
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Internal lab', scope: 'lab' })
    await call(ctx, agent, 'security_asset_record', assetCall({ ports: ['443/tcp'] }))

    const exported = await call(ctx, agent, 'security_report_export', { engagementId: 'lab' })
    expect(text(exported)).toContain('cut at the size limit')
    const report = await readFile(join(home, 'security', 'reports', 'lab', 'report.md'), 'utf8')
    expect(Buffer.byteLength(report, 'utf8')).toBeLessThanOrEqual(200)
    expect(report).toContain('report truncated')
  })

  it('offers no ledger or finding tool to a session that mounts no entry, and leaves its other tools alone', async () => {
    const { ctx } = await boot()
    const { agent: plain } = await mount(ctx, 'plain', { ledger: false, finding: false })

    for (const [name, args] of [
      ['security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' }],
      ['security_asset_record', assetCall()],
      ['security_ledger_query', { kind: 'engagements' }],
      ['security_report_export', { engagementId: 'lab' }],
      ['security_finding_record', findingCall()],
    ] as const) {
      const missing = await call(ctx, plain, name, args)
      expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    }
    expect(await call(ctx, plain, 'probe_plain', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5' }],
    })
  })

  it('withdraws the tools and the guard declaration when the session entry unloads', async () => {
    const { ctx } = await boot()
    const { agent, entries } = await mount(ctx, 'guarded', { listener: true })
    expect(await call(ctx, agent, 'security_engagement_open', { id: 'lab', name: 'Lab', scope: 'lab' })).toMatchObject({ isError: false })

    for (const entry of entries) await entry.dispose()
    const missing = await call(ctx, agent, 'security_engagement_open', { id: 'other', name: 'Other', scope: 'lab' })
    expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await ctx.securityScope.evaluate({ tool: 'security_asset_record', args: assetCall() })).toEqual({ kind: 'unguarded' })
  })
})
