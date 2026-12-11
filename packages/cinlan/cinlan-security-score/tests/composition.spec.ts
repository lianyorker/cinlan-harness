/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, and the security store,
 * scope, ledger, evidence, range, and score services, and every claim is proved
 * on the tool executor (`ctx.tools.execute()`) or on the Remote namespace the
 * panel will read.
 *
 * Two Agents share one Host. The first mounts the scope session entry with the
 * ledger, evidence, and score entries, so a guarded call is refused at the
 * listener; the second mounts only the ledger, evidence, and score entries, so
 * the tool body is the only enforcement point. A third mounts nothing, which is
 * the structural guarantee that an ordinary session has no score tool.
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
import type { LedgerCursor } from '@cinlan/clh-cinlan-security-store/types'
import CinlanSecurityScore from '../src/index.ts'
import * as scoreSession from '../src/session.ts'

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
    "- name: '@cinlan/clh-cinlan-security-ledger'",
    "- name: '@cinlan/clh-cinlan-security-evidence'",
    "- name: '@cinlan/clh-cinlan-security-range'",
    "- name: '@cinlan/clh-cinlan-security-score'",
    '  config:',
    '    maxBoardHits: 5000',
    '    maxBoardBytes: 4194304',
    '    scorePoints:',
    '      - ruleCode: netdev',
    '        enabled: false',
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
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-score-loader-'))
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
    ['@cinlan/clh-cinlan-security-score', CinlanSecurityScore],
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
  readonly score?: boolean
}

/** One Agent that mounts the session entries the case asks for. */
async function mount(ctx: Context, id: string, mounts: Mounts = {}): Promise<{ agent: Agent; entries: Fiber[] }> {
  const entries: Fiber[] = []
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (mounts.listener === true) entries.push(agentCtx.plugin(scopeSession))
      if (mounts.score !== false) {
        entries.push(agentCtx.plugin(ledgerSession))
        entries.push(agentCtx.plugin(evidenceSession))
        entries.push(agentCtx.plugin(scoreSession))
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

/** One hit recording call with every acceptance field answered. */
function hitCall(evidenceId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    engagementId: 'lab',
    action: 'exploit',
    target: '10.0.0.5',
    ruleCode: 'server-host',
    points: 10,
    serviceKey: '10.0.0.5:22',
    evIds: [evidenceId],
    notes: 'a command ran on the host and its output came back',
    proof: 'the command output with the host name',
    replay: 'the web-shell request as sent',
    script: 'id; uname -a; hostname',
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

describe('the score tools on the tool executor', () => {
  it('denies a recording no grant authorizes, at the listener and inside the tool body, and leaves the board unguarded', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')

    for (const agent of [guarded, toolOnly]) {
      const denied = await call(ctx, agent, 'security_score_record', hitCall('ev_x'))
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
      expect(text(denied)).toContain('no authorization grant is available')
    }

    // The board reads this machine's ledger only, so it is refused for the ledger's own reason, never by the guard.
    const board = await call(ctx, guarded, 'security_score_board', { engagementId: 'lab' })
    expect(board.error?.info?.code).toBe('SECURITY_STORE_ENGAGEMENT_UNKNOWN')
    expect(board.error?.info?.name).not.toBe('SecurityScopeDeniedError')
  })

  it('records an authorized hit, reads the board, and reads both over the Remote namespace', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    const evidence = await observedEvidence(ctx, agent, 'shell')

    const recorded = await call(ctx, agent, 'security_score_record', hitCall(evidence))
    expect(recorded.isError).toBe(false)
    expect(text(recorded)).toContain('server-host at 10 x 1 on 10.0.0.5')
    const high = await call(ctx, agent, 'security_score_record', hitCall(evidence, { points: 50 }))
    expect(high.isError).toBe(false)

    const board = await call(ctx, agent, 'security_score_board', { engagementId: 'lab' })
    expect(board.isError).toBe(false)
    expect(text(board)).toContain('machine score 50 from 1 counted hit(s) of 2')

    const page = await ctx.securityRange.listScoreHits('lab')
    expect(page.items.map(hit => [hit.ruleCode, hit.points, hit.grantId])).toEqual([
      ['server-host', 10, 'engagement-1'], ['server-host', 50, 'engagement-1'],
    ])
    const remote = await ctx.securityRange.getScoreBoard('lab')
    expect(remote.total).toBe(50)
    expect(remote.hits.map(hit => hit.verdict).sort()).toEqual(['capped-dedup', 'counted'])
    await expect(ctx.securityRange.getScoreBoard('ghost')).rejects.toMatchObject({ code: 'security-range/unknown-engagement' })
    await expect(ctx.securityRange.listScoreHits('lab', { cursor: brandString<LedgerCursor>('not-a-cursor') }))
      .rejects.toMatchObject({ code: 'security-range/invalid-request' })
  })

  it('records a hit under the open authorization while the store holds no grant', async () => {
    const { ctx } = await boot('open')
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    const evidence = await observedEvidence(ctx, agent, 'shell')

    expect((await call(ctx, agent, 'security_score_record', hitCall(evidence))).isError).toBe(false)
    // The record accounts the call against the open authorization.
    expect((await ctx.securityRange.listScoreHits('lab')).items.map(hit => [hit.ruleCode, hit.points, hit.grantId]))
      .toEqual([['server-host', 10, 'open']])
  })

  it('refuses the recordings the scoring rules refuse', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')
    await open(ctx, guarded, 'lab')
    const evidence = await observedEvidence(ctx, guarded, 'shell')

    for (const [overrides, code] of [
      [{ ruleCode: 'no-such-rule' }, 'SECURITY_SCORE_RULE_UNKNOWN'],
      [{ ruleCode: 'netdev', points: 200 }, 'SECURITY_SCORE_RULE_DISABLED'],
      [{ points: 25 }, 'SECURITY_SCORE_TIER_UNKNOWN'],
      [{ quantity: 0 }, 'SECURITY_SCORE_INVALID_ARGS'],
      [{ notes: '   ' }, 'SECURITY_SCORE_CONFIRM_MISSING'],
      [{ evIds: [] }, 'SECURITY_SCORE_INVALID_ARGS'],
    ] as const) {
      const refused = await call(ctx, guarded, 'security_score_record', hitCall(evidence, { ...overrides }))
      expect(refused.error?.info?.code).toBe(code)
    }
    // A target that is not a bare host is refused by the guard when a listener is mounted and by the body without one.
    const guardedTarget = await call(ctx, guarded, 'security_score_record', hitCall(evidence, { target: 'https://10.0.0.5/' }))
    expect(guardedTarget.isError).toBe(true)
    const bodyTarget = await call(ctx, toolOnly, 'security_score_record', hitCall(evidence, { target: 'https://10.0.0.5/' }))
    expect(bodyTarget.error?.info).toEqual({ name: 'SecurityScoreError', code: 'SECURITY_SCORE_INVALID_ARGS' })
    expect(text(bodyTarget)).toContain('bare host')

    const board = await call(ctx, guarded, 'security_score_board', { engagementId: 'lab' })
    expect(text(board)).toContain('machine score 0 from 0 counted hit(s) of 0')
    const empty = await call(ctx, guarded, 'security_score_board', { engagementId: '' })
    expect(empty.error?.info?.code).toBe('SECURITY_SCORE_INVALID_ARGS')
  })

  it('writes the engagement report with both tracks side by side', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    const evidence = await observedEvidence(ctx, agent, 'shell')
    expect(await call(ctx, agent, 'security_score_record', hitCall(evidence, { points: 50 }))).toMatchObject({ isError: false })
    await ctx.securityScore.recordHumanScore('lab', { r: 20, s: 25, e: 30, p: 15, o: 10, opsecDeductions: [] })

    const exported = await call(ctx, agent, 'security_report_export', { engagementId: 'lab', remediation: ['Rotate the exposed web-shell credential.'] })
    expect(exported.isError).toBe(false)
    const { readFile } = await import('node:fs/promises')
    const report = await readFile(join(home, 'security', 'reports', 'lab', 'report.md'), 'utf8')
    for (const heading of ['## 1. Confirmed findings', '## 2. Attack chain', '## 3. Access and credentials obtained',
      '## 4. Remediation', '## 5. Machine score and caps', '## 6. Evidence confidence', '## 7. Pending human adjudication and human score']) {
      expect(report).toContain(heading)
    }
    expect(report).toContain('- Machine score: 50')
    expect(report).toContain('total 100 (pass)')
    expect(report).toContain('never added together')
    expect(report).toContain('Rotate the exposed web-shell credential.')
  })

  it('offers no score tool to a session that mounts no entry, and withdraws the tools and the guard declaration with the entry', async () => {
    const { ctx } = await boot()
    const { agent: plain } = await mount(ctx, 'plain', { score: false })
    for (const [name, args] of [
      ['security_score_record', hitCall('ev_x')],
      ['security_score_board', { engagementId: 'lab' }],
    ] as const) {
      const missing = await call(ctx, plain, name, args)
      expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    }

    const { agent, entries } = await mount(ctx, 'guarded', { listener: true })
    expect(await ctx.securityScope.evaluate({ tool: 'security_score_record', args: hitCall('ev_x') })).toMatchObject({ kind: 'deny' })
    for (const entry of entries) await entry.dispose()
    const missing = await call(ctx, agent, 'security_score_record', hitCall('ev_x'))
    expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await ctx.securityScope.evaluate({ tool: 'security_score_record', args: hitCall('ev_x') })).toEqual({ kind: 'unguarded' })
  })
})
