/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, and the security store,
 * scope, ledger, range, and evidence services, and every claim is proved on the
 * tool executor (`ctx.tools.execute()`) or on the Remote namespace the panel
 * reads.
 *
 * Two Agents share one Host. The first mounts the scope session entry with the
 * ledger and evidence entries, so a guarded call is refused at the listener;
 * the second mounts only the ledger and evidence entries, so the tool body is
 * the only enforcement point. A third mounts nothing, which is the structural
 * guarantee that an ordinary session has no evidence tool.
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
import CinlanSecurityRange from '@cinlan/clh-cinlan-security-range'
import type { LedgerCursor } from '@cinlan/clh-cinlan-security-store/types'
import CinlanSecurityEvidence from '../src/index.ts'
import * as evidenceSession from '../src/session.ts'

// Every case boots a real composition, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

/** What one boot varies. */
interface BootOptions {
  /** Maximum page size the store enforces. */
  readonly maxPageSize?: number
  /** Maximum size of one evidence text field in bytes. */
  readonly maxFieldBytes?: number
  /** Maximum number of supporting evidence ids one record may name. */
  readonly maxSupportingEvIds?: number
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
    "- name: '@cinlan/clh-cinlan-security-range'",
    "- name: '@cinlan/clh-cinlan-security-evidence'",
    '  config:',
    `    maxFieldBytes: ${String(options.maxFieldBytes ?? 65_536)}`,
    `    maxSupportingEvIds: ${String(options.maxSupportingEvIds ?? 50)}`,
    '    redactPatterns:',
    "      - pattern: 'ACME-\\d+'",
    "        placeholder: '{ticket}'",
  ]
}

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined
let calls = 0

/** Boot the composition and return the Host context with its scratch home. */
async function boot(options: BootOptions = {}): Promise<{ ctx: Context; home: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-evidence-loader-'))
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
    ['@cinlan/clh-cinlan-security-range', CinlanSecurityRange],
    ['@cinlan/clh-cinlan-security-evidence', CinlanSecurityEvidence],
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
  readonly evidence?: boolean
}

/** One Agent that mounts the session entries the case asks for. */
async function mount(ctx: Context, id: string, mounts: Mounts = {}): Promise<{ agent: Agent; entries: Fiber[] }> {
  const entries: Fiber[] = []
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (mounts.listener === true) entries.push(agentCtx.plugin(scopeSession))
      if (mounts.ledger !== false) entries.push(agentCtx.plugin(ledgerSession))
      if (mounts.evidence !== false) entries.push(agentCtx.plugin(evidenceSession))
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

/** One evidence recording call. */
function recordCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    engagementId: 'lab',
    action: 'scan',
    target: '10.0.0.5',
    operation: 'port_scan',
    parameters: '-p 22',
    result: '22/tcp open ssh',
    confidence: 'claimed',
    source: 'subagent-report',
    ...overrides,
  }
}

/** One evidence verification call. */
function verifyCall(evidenceId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    evidenceId,
    action: 'exploit',
    target: '10.0.0.5',
    verdict: 'confirm',
    verifiedResult: 'uid=0(root)',
    ...overrides,
  }
}

/** One residual recording call. */
function residualCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { engagementId: 'lab', question: 'a  b', domain: 'web', ...overrides }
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

describe('the evidence tools on the tool executor', () => {
  it('denies a guarded recording and verification no grant authorizes, at the listener and inside the tool body', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')

    for (const [agent, name, args] of [
      [guarded, 'security_evidence_record', recordCall()],
      [guarded, 'security_evidence_verify', verifyCall('ev_x')],
      [toolOnly, 'security_evidence_record', recordCall()],
      [toolOnly, 'security_evidence_verify', verifyCall('ev_x')],
    ] as const) {
      const denied = await call(ctx, agent, name, args)
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
      expect(text(denied)).toContain('no authorization grant is available')
    }
  })

  it('records an authorized evidence with its text redacted, and records the same evidence once', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    const result = 'ssh open on 10.0.0.5:22 as admin:Passw0rd@10.0.0.5 for web.example.com'

    const first = await call(ctx, agent, 'security_evidence_record', recordCall({ result }))
    expect(first.isError).toBe(false)
    const again = await call(ctx, agent, 'security_evidence_record', recordCall({ result }))
    expect(again.isError).toBe(false)
    expect(text(again)).toContain('the ledger already held this evidence')

    const page = await ctx.securityRange.listEvidence('lab')
    expect(page.items).toHaveLength(1)
    const [evidence] = page.items
    expect(evidence?.result).toBe('ssh open on {target_ip}:{port} as {username}:{password}@{target_ip} for {target_domain}')
    expect(evidence?.target).toBe('10.0.0.5')
    expect(evidence?.grantId).toBe('engagement-1')
    expect(evidence?.confidence).toBe('claimed')
    expect(text(first)).toContain(evidence?.id ?? '')
    expect(text(again)).toContain(evidence?.id ?? '')
  })

  it('records an evidence under the open authorization while the store holds no grant', async () => {
    const { ctx } = await boot({ authorization: 'open' })
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')

    const recorded = await call(ctx, agent, 'security_evidence_record', recordCall())
    expect(recorded.isError).toBe(false)
    // The record accounts the call against the open authorization.
    const page = await ctx.securityRange.listEvidence('lab')
    expect(page.items.map(row => [row.target, row.grantId])).toEqual([['10.0.0.5', 'open']])
  })

  it('refuses the recordings the ledger invariants and the argument rules refuse', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent: guarded } = await mount(ctx, 'guarded', { listener: true })
    const { agent: toolOnly } = await mount(ctx, 'tool-only')
    await open(ctx, guarded, 'lab')
    await open(ctx, guarded, 'lab2')
    expect(await call(ctx, guarded, 'security_evidence_record', recordCall({ engagementId: 'lab2', target: '10.0.0.6' })))
      .toMatchObject({ isError: false })
    const otherId = (await ctx.securityRange.listEvidence('lab2')).items[0]?.id
    expect(otherId).toBeDefined()

    const report = await call(ctx, guarded, 'security_evidence_record', recordCall({ confidence: 'observed', source: 'subagent-report' }))
    expect(report.error?.info?.code).toBe('SECURITY_STORE_EVIDENCE_INVALID')
    expect(text(report)).toContain('subagent-report')
    const unverified = await call(ctx, guarded, 'security_evidence_record', recordCall({ confidence: 'observed', source: 'tool-output' }))
    expect(unverified.error?.info?.code).toBe('SECURITY_STORE_EVIDENCE_INVALID')
    expect(text(unverified)).toContain('verified result')
    for (const overrides of [{ supportingEvIds: ['ev_missing'] }, { supportingEvIds: [otherId] }]) {
      const refused = await call(ctx, guarded, 'security_evidence_record', recordCall(overrides))
      expect(refused.error?.info?.code).toBe('SECURITY_STORE_EVIDENCE_INVALID')
    }
    const unknown = await call(ctx, guarded, 'security_evidence_record', recordCall({ engagementId: 'ghost' }))
    expect(unknown.error?.info?.code).toBe('SECURITY_STORE_ENGAGEMENT_UNKNOWN')
    expect((await ctx.securityRange.listEvidence('lab')).items).toEqual([])

    // A target that is not a bare host is refused by the guard when a listener is mounted and by the body without one.
    const guardedTarget = await call(ctx, guarded, 'security_evidence_record', recordCall({ target: 'https://10.0.0.5/' }))
    expect(guardedTarget.isError).toBe(true)
    const bodyTarget = await call(ctx, toolOnly, 'security_evidence_record', recordCall({ target: 'https://10.0.0.5/' }))
    expect(bodyTarget.error?.info).toEqual({ name: 'SecurityEvidenceError', code: 'SECURITY_EVIDENCE_INVALID_ARGS' })
    expect(text(bodyTarget)).toContain('bare host')
  })

  it('proves the stored evidence still hashes to its id, and reports a row that was changed', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    expect(await call(ctx, agent, 'security_evidence_record', recordCall())).toMatchObject({ isError: false })
    const id = (await ctx.securityRange.listEvidence('lab')).items[0]?.id ?? ''
    expect(id).toMatch(/^ev_[0-9a-f]{64}$/)

    const { DatabaseSync } = await import('node:sqlite')
    const handle = new DatabaseSync(join(home, 'security', 'ledger.db'))
    handle.exec(`UPDATE evidence SET result = 'tampered' WHERE id = '${id}'`)
    handle.close()

    const query = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence' })
    expect(query.error?.info?.code).toBe('SECURITY_STORE_EVIDENCE_INTEGRITY')
    await expect(ctx.securityRange.listEvidence('lab')).rejects.toMatchObject({ code: 'security-range/read-failed' })
  })

  it('redacts every placeholder, withholds a value that still looks like a credential, and applies the deployment rules', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')

    const cases = [
      ['address', '10.0.0.5', '{target_ip}'],
      ['domain', 'web.example.com', '{target_domain}'],
      ['port', 'web.example.com:8443', '{target_domain}:{port}'],
      ['account', 'admin:Passw0rd@10.0.0.5', '{username}:{password}@{target_ip}'],
      ['bearer', 'Authorization: Bearer abcdef0123456789', 'Authorization: Bearer {token}'],
      ['ticket', 'ticket ACME-1234', 'ticket {ticket}'],
      ['quotes', 'he said "hello world" at 10.0.0.5:8080', 'he said "hello world" at {target_ip}:{port}'],
      ['key', '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----', '{redacted}'],
      ['password', 'password=hunter2', '{redacted}'],
    ] as const
    for (const [operation, result, stored] of cases) {
      expect(await call(ctx, agent, 'security_evidence_record', recordCall({ operation, result }))).toMatchObject({ isError: false })
      const evidence = (await ctx.securityRange.listEvidence('lab')).items.find(row => row.operation === operation)
      expect(evidence?.result).toBe(stored)
    }
  })

  it('refuses a field larger than the configured bound and a supporting list longer than it', async () => {
    const { ctx, home } = await boot({ maxFieldBytes: 64, maxSupportingEvIds: 1 })
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')

    const refused = await call(ctx, agent, 'security_evidence_record', recordCall({ result: 'x'.repeat(65) }))
    expect(refused.error?.info).toEqual({ name: 'SecurityEvidenceError', code: 'SECURITY_EVIDENCE_TOO_LARGE' })
    expect(text(refused)).toContain('65 bytes')
    expect(await call(ctx, agent, 'security_evidence_record', recordCall({ result: 'x'.repeat(64) }))).toMatchObject({ isError: false })

    const supporting = await call(ctx, agent, 'security_evidence_record', recordCall({ operation: 'banner', supportingEvIds: ['ev_a', 'ev_b'] }))
    expect(supporting.error?.info?.code).toBe('SECURITY_EVIDENCE_TOO_LARGE')
  })

  it('upgrades a claim through a confirmation, overturns a row, and refuses the verdicts that mean nothing', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    expect(await call(ctx, agent, 'security_evidence_record', recordCall())).toMatchObject({ isError: false })
    expect(await call(ctx, agent, 'security_evidence_record', recordCall({ operation: 'guess', confidence: 'inferred', source: 'inference' })))
      .toMatchObject({ isError: false })
    const recorded = (await ctx.securityRange.listEvidence('lab')).items
    const claim = recorded.find(row => row.operation === 'port_scan')
    const guess = recorded.find(row => row.operation === 'guess')
    expect(claim?.confidence).toBe('claimed')
    expect(guess?.confidence).toBe('inferred')

    const confirmed = await call(ctx, agent, 'security_evidence_verify', verifyCall(claim?.id ?? ''))
    expect(confirmed.isError).toBe(false)
    expect(text(confirmed)).toContain(`evidence ${claim?.id ?? ''} is confirmed`)
    const upgraded = await call(ctx, agent, 'security_evidence_verify', verifyCall(guess?.id ?? '', { verifiedResult: 'the banner answers' }))
    expect(upgraded.isError).toBe(false)

    const rows = (await ctx.securityRange.listEvidence('lab')).items
    const observation = rows.find(row => row.confidence === 'observed' && row.supportingEvIds.includes(claim?.id ?? ''))
    expect(observation?.source).toBe('tool-output')
    expect(observation?.result).toBe('uid=0(root)')
    expect(rows.find(row => row.id === claim?.id)?.verifiedResult).toBe('uid=0(root)')
    expect(rows.filter(row => row.confidence === 'observed')).toHaveLength(2)

    for (const args of [
      verifyCall(claim?.id ?? '', { verifiedResult: 'again' }),
      verifyCall(observation?.id ?? ''),
      verifyCall(claim?.id ?? '', { target: '10.0.0.9', verdict: 'contradict' }),
      verifyCall(claim?.id ?? '', { verdict: 'contradict', verifiedResult: '   ' }),
      verifyCall('ev_missing'),
    ]) {
      const refused = await call(ctx, agent, 'security_evidence_verify', args)
      expect(refused.isError).toBe(true)
      expect(['SECURITY_STORE_EVIDENCE_INVALID', 'SECURITY_STORE_EVIDENCE_UNKNOWN', 'SECURITY_EVIDENCE_INVALID_ARGS']).toContain(refused.error?.info?.code)
    }

    const overturned = await call(ctx, agent, 'security_evidence_verify', verifyCall(observation?.id ?? '', { verdict: 'contradict', verifiedResult: 'connection refused' }))
    expect(overturned.isError).toBe(false)
    expect((await ctx.securityRange.listEvidence('lab', { status: 'contradicted' })).items.map(row => row.id)).toEqual([observation?.id])
  })

  it('records one residual unknown per question and moves it through its states', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')

    const first = await call(ctx, agent, 'security_residual_record', residualCall({ severity: 'high', requiredConfidence: 'observed', recommendedProbe: 'curl -I' }))
    expect(first.isError).toBe(false)
    const spaced = await call(ctx, agent, 'security_residual_record', residualCall({ question: '  a b ' }))
    expect(text(spaced)).toContain('the ledger already held this question')
    const page = await ctx.securityRange.listResidualUnknowns('lab')
    expect(page.items).toHaveLength(1)
    const [question] = page.items
    expect(question?.severity).toBe('high')
    expect(question?.requiredConfidence).toBe('observed')
    expect(question?.recommendedProbe).toBe('curl -I')
    expect(text(first)).toContain(question?.unkId ?? '')
    expect(text(spaced)).toContain(question?.unkId ?? '')

    const unkId = question?.unkId ?? ''
    for (const status of ['investigating', 'blocked', 'resolved'] as const) {
      const moved = await call(ctx, agent, 'security_residual_update', { unkId, status })
      expect(text(moved)).toContain(`question ${unkId} is now ${status}`)
    }
    const reopened = await call(ctx, agent, 'security_residual_update', { unkId, status: 'open' })
    expect(reopened.error?.info?.code).toBe('SECURITY_STORE_RESIDUAL_INVALID')
    const unknownState = await call(ctx, agent, 'security_residual_update', { unkId, status: 'closed' })
    expect(['SECURITY_EVIDENCE_INVALID_ARGS', 'INVALID_ARGS']).toContain(unknownState.error?.info?.code)
    const missing = await call(ctx, agent, 'security_residual_update', { unkId: 'missing', status: 'open' })
    expect(missing.error?.info?.code).toBe('SECURITY_STORE_RESIDUAL_UNKNOWN')
  })

  it('bounds the evidence query and continues it with the cursor it returns', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    for (const operation of ['one', 'two', 'three']) {
      expect(await call(ctx, agent, 'security_evidence_record', recordCall({ operation }))).toMatchObject({ isError: false })
    }
    for (const question of ['q1', 'q2', 'q3']) {
      expect(await call(ctx, agent, 'security_residual_record', residualCall({ question }))).toMatchObject({ isError: false })
    }

    const whole = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', limit: 3 })
    expect(text(whole)).toBe('3 evidence row(s)')

    const first = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', limit: 2 })
    expect(text(first)).toContain('2 evidence row(s); more rows follow, continue with cursor ')
    const cursor = text(first).split('continue with cursor ')[1]?.trim()
    expect(cursor).toBeDefined()

    const second = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', limit: 2, cursor })
    expect(text(second)).toBe('1 evidence row(s)')

    const invalid = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', cursor: 'not-a-cursor' })
    expect(invalid.error?.info?.code).toBe('SECURITY_STORE_CURSOR_INVALID')
    const foreign = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'residual', cursor })
    expect(foreign.error?.info?.code).toBe('SECURITY_STORE_CURSOR_INVALID')
    const wrongState = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', status: 'open' })
    expect(wrongState.error?.info).toEqual({ name: 'SecurityEvidenceError', code: 'SECURITY_EVIDENCE_INVALID_ARGS' })
    const filtered = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'residual', status: 'open', limit: 2 })
    expect(text(filtered)).toContain('2 residual row(s); more rows follow')
  })

  it('caps a query at the configured page size', async () => {
    const { ctx, home } = await boot({ maxPageSize: 2 })
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    for (const operation of ['one', 'two', 'three']) {
      expect(await call(ctx, agent, 'security_evidence_record', recordCall({ operation }))).toMatchObject({ isError: false })
    }

    const capped = await call(ctx, agent, 'security_evidence_query', { engagementId: 'lab', kind: 'evidence', limit: 50 })
    expect(text(capped)).toContain('2 evidence row(s); more rows follow')
  })

  it('reads the evidence and the residual unknowns over the Remote namespace', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const { agent } = await mount(ctx, 'guarded', { listener: true })
    await open(ctx, agent, 'lab')
    expect(await call(ctx, agent, 'security_evidence_record', recordCall())).toMatchObject({ isError: false })
    expect(await call(ctx, agent, 'security_residual_record', residualCall())).toMatchObject({ isError: false })

    const evidence = await ctx.securityRange.listEvidence('lab', { status: 'active' })
    expect(evidence.items.map(row => [row.operation, row.confidence, row.source, row.status])).toEqual([['port_scan', 'claimed', 'subagent-report', 'active']])
    const residual = await ctx.securityRange.listResidualUnknowns('lab', { status: 'open' })
    expect(residual.items.map(row => [row.question, row.domain, row.status])).toEqual([['a  b', 'web', 'open']])
    await expect(ctx.securityRange.listEvidence('ghost')).rejects.toMatchObject({ code: 'security-range/unknown-engagement' })
    await expect(ctx.securityRange.listResidualUnknowns('lab', { cursor: brandString<LedgerCursor>('not-a-cursor') }))
      .rejects.toMatchObject({ code: 'security-range/invalid-request' })
  })

  it('offers no evidence tool to a session that mounts no entry, and withdraws the tools and the guard declarations with the entry', async () => {
    const { ctx } = await boot()
    const { agent: plain } = await mount(ctx, 'plain', { ledger: false, evidence: false })
    for (const [name, args] of [
      ['security_evidence_record', recordCall()],
      ['security_evidence_verify', verifyCall('ev_x')],
      ['security_residual_record', residualCall()],
      ['security_residual_update', { unkId: 'x', status: 'open' }],
      ['security_evidence_query', { engagementId: 'lab', kind: 'evidence' }],
    ] as const) {
      const missing = await call(ctx, plain, name, args)
      expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    }

    const { agent, entries } = await mount(ctx, 'guarded', { listener: true })
    expect(await ctx.securityScope.evaluate({ tool: 'security_evidence_record', args: recordCall() })).toMatchObject({ kind: 'deny' })
    for (const entry of entries) await entry.dispose()
    const missing = await call(ctx, agent, 'security_evidence_record', recordCall())
    expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await ctx.securityScope.evaluate({ tool: 'security_evidence_record', args: recordCall() })).toEqual({ kind: 'unguarded' })
    expect(await ctx.securityScope.evaluate({ tool: 'security_evidence_verify', args: verifyCall('ev_x') })).toEqual({ kind: 'unguarded' })
  })
})
