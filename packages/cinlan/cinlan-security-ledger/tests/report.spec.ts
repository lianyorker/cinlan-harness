/**
 * The engagement report: the pure renderer — the delivery filter, the seven
 * sections, the references-only rule, and the cell bounds — and the service
 * export that writes the file with the board and the human score beside each
 * other.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import type { AssetRecord, EngagementRecord, EvidenceRecord, FindingRecord, ScoreHitRecord } from '@cinlan/clh-cinlan-security-store/types'
import CinlanSecurityScore, { DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS } from '@cinlan/clh-cinlan-security-score'
import CinlanSecurityLedger from '../src/index.ts'
import { renderReport } from '../src/report.ts'
import type { ReportInput } from '../src/report.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

const engagement: EngagementRecord = {
  id: 'lab', name: 'Internal lab', status: 'active', scope: 'lab',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
}

const assets: readonly AssetRecord[] = [{
  id: 'asset-1', engagementId: 'lab', target: '10.0.0.5', kind: 'host', ports: ['443/tcp'],
  firstSeen: '2026-01-01T00:00:00.000Z', lastSeen: '2026-01-01T00:00:00.000Z',
}]

/** One finding with every field the renderer reads. */
function finding(overrides: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: 'finding-1', engagementId: 'lab', target: '10.0.0.5', title: 'Exposed admin console', severity: 'high',
    action: 'exploit', status: 'confirmed', evidenceRefs: ['ev_1'], createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z', ...overrides,
  }
}

const evidence: readonly EvidenceRecord[] = [{
  id: 'ev_1', engagementId: 'lab', target: '10.0.0.5', operation: 'login_replay', parameters: 'POST /login',
  result: 'HTTP 200 with a session cookie', confidence: 'observed', source: 'tool-output', supportingEvIds: [],
  status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
}]

const hits: readonly ScoreHitRecord[] = [{
  id: 'hit-1', engagementId: 'lab', ruleCode: 'server-host', points: 50, quantity: 1, target: '10.0.0.5',
  serviceKey: '10.0.0.5:22', ipv6: false, selfCreated: false, status: 'active', evIds: ['ev_1'],
  proof: 'the command output', replay: 'the request', script: 'id', notes: 'a command ran on the host',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
}]

/** One report input with the defaults of this suite. */
function input(overrides: Partial<ReportInput> = {}): ReportInput {
  return {
    engagement, assets, findings: [finding()], evidence, hits,
    all: false, generatedAt: '2026-02-01T00:00:00.000Z', maxCellChars: 200, maxEvidenceRows: 200, ...overrides,
  }
}

/** One Host whose Harness home is a scratch directory. */
async function harness(withScore: boolean): Promise<{ ctx: Context; home: string }> {
  const home = await mkdtemp(join(tmpdir(), 'clh-security-ledger-report-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize: 200, maxBodyBytes: 262_144 })
  if (withScore) {
    await ctx.plugin(CinlanSecurityScore, {
      maxBoardHits: 5000, maxBoardBytes: 4_194_304, scorePoints: [],
      humanWeights: [...DEFAULT_HUMAN_STAGE_WEIGHTS], opsecDeductions: [...DEFAULT_OPSEC_DEDUCTIONS],
    })
  }
  await ctx.plugin(CinlanSecurityLedger, { maxReportBytes: 1_048_576, maxCellChars: 200, maxEvidenceRows: 200 })
  return { ctx, home }
}

/** Seed one engagement with a finding, an observed evidence row, and one score hit. */
async function seed(ctx: Context): Promise<void> {
  const store = ctx.securityStore
  await store.createEngagement({ id: 'lab', name: 'Internal lab', status: 'active', scope: 'lab', createdAt: '2026-01-01T00:00:00.000Z' })
  await store.recordAsset({ engagementId: 'lab', target: '10.0.0.5', kind: 'host', ports: ['443/tcp'], seenAt: '2026-01-01T00:00:00.000Z' })
  await store.recordFinding({
    engagementId: 'lab', target: '10.0.0.5', title: 'Exposed admin console', severity: 'high', action: 'exploit',
    status: 'confirmed', evidenceRefs: ['ev_1'], notes: 'reached through D:\\Users\\operator\\work\\cinlan-harness with password=hunter2',
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  await store.recordFinding({
    engagementId: 'lab', target: '10.0.0.5', title: 'Verbose banner', severity: 'low', action: 'scan', status: 'candidate',
    createdAt: '2026-01-02T00:00:00.000Z',
  })
  const observed = await store.recordEvidence({
    engagementId: 'lab', target: '10.0.0.5', operation: 'login_replay', parameters: 'user=admin password=hunter2',
    result: 'HTTP 200 for admin:hunter2@10.0.0.5 from D:\\Users\\operator\\work\\cinlan-harness', confidence: 'observed',
    source: 'tool-output', verifiedResult: 'checked by my own replay', createdAt: '2026-01-01T00:00:00.000Z',
  })
  await ctx.securityScore.recordScoreHit({
    engagementId: 'lab', ruleCode: 'server-host', points: 50, target: '10.0.0.5', evIds: [observed.record.id],
    notes: 'a command ran on the host', proof: 'output of id as admin:hunter2', replay: 'POST /shell.jsp password=hunter2',
    script: 'id', serviceKey: '10.0.0.5:22',
  })
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the report renderer', () => {
  it('lists only a finding that is confirmed or exploited and at least medium', () => {
    const findings = [
      finding({ id: 'f1', title: 'Confirmed high', severity: 'high', status: 'confirmed' }),
      finding({ id: 'f2', title: 'Exploited critical', severity: 'critical', status: 'exploited' }),
      finding({ id: 'f3', title: 'Candidate high', severity: 'high', status: 'candidate' }),
      finding({ id: 'f4', title: 'Confirmed low', severity: 'low', status: 'confirmed' }),
      finding({ id: 'f5', title: 'Confirmed info', severity: 'info', status: 'confirmed' }),
      {
        id: 'f6', engagementId: 'lab', target: '10.0.0.5', title: 'No status medium', severity: 'medium', action: 'exploit',
        evidenceRefs: ['ev_1'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      },
      finding({ id: 'f7', title: 'Confirmed medium', severity: 'medium', status: 'confirmed' }),
    ]
    const deliverable = renderReport(input({ findings }))
    expect(deliverable).toContain('Confirmed high')
    expect(deliverable).toContain('Exploited critical')
    expect(deliverable).toContain('Confirmed medium')
    for (const title of ['Candidate high', 'Confirmed low', 'Confirmed info', 'No status medium']) expect(deliverable).not.toContain(title)
    expect(deliverable).toContain('- Findings listed: 3 (exploited: 1)')
    expect(deliverable).not.toContain('Self-check mode')

    const all = renderReport(input({ findings, all: true }))
    expect(all).toContain('Self-check mode: every recorded finding is listed. This report is not a deliverable.')
    for (const row of findings) expect(all).toContain(row.title)
    expect(all).toContain('- Findings listed: 7 (exploited: 1)')
  })

  it('renders the seven sections and says what each one holds', () => {
    const report = renderReport(input({ remediation: ['Rotate the exposed credential.', 'Restrict the admin console to the management network.'] }))
    for (const heading of [
      '# Security research report: Internal lab', '## 1. Confirmed findings', '## 2. Attack chain',
      '## 3. Access and credentials obtained', '## 4. Remediation', '## 5. Machine score and caps',
      '## 6. Evidence confidence', '## 7. Pending human adjudication and human score',
    ]) expect(report).toContain(heading)
    expect(report).toContain('- Authorization scope: lab')
    expect(report).toContain('- Generated: 2026-02-01T00:00:00.000Z')
    expect(report).toContain('Explicit attack-chain steps are not modelled')
    expect(report).toContain('1. **server-host** on 10.0.0.5 — 50 x 1 at 2026-01-01T00:00:00.000Z; verdict not evaluated; evidence ev_1')
    expect(report).toContain('References only: the ledger stores no secret value')
    expect(report).toContain('- Rotate the exposed credential.')
    expect(report).toContain('- Restrict the admin console to the management network.')
    expect(report).toContain('The security score service is not mounted in this composition')
    expect(report).toContain('| ev_1 | observed | login_replay | active |')
    expect(report).toContain('- G2: data results are scored by a human')
    expect(report).toContain('Human score: not recorded.')
    expect(report).toContain('are never added together')
  })

  it('writes "Not provided." without remediation and ignores an empty entry', () => {
    expect(renderReport(input())).toContain('Not provided.')
    expect(renderReport(input({ remediation: ['  '] }))).toContain('Not provided.')
  })

  it('carries no free-text body: only ids, confidences, operations, and references', () => {
    const report = renderReport(input({
      findings: [finding({ notes: 'the password was hunter2' })],
      evidence: [{ ...evidence[0]!, parameters: 'password=hunter2', result: 'admin:hunter2@10.0.0.5' }],
      hits: [{ ...hits[0]!, proof: 'admin:hunter2', replay: 'password=hunter2', script: 'echo hunter2', notes: 'hunter2' }],
    }))
    expect(report).not.toContain('hunter2')
    expect(report).not.toContain('HTTP 200 with a session cookie')
    expect(report).not.toContain('POST /login')
    expect(report).not.toContain('the command output')
  })

  it('bounds one cell and one evidence table', () => {
    const long = 'x'.repeat(500)
    const report = renderReport(input({
      findings: [finding({ title: long })],
      evidence: Array.from({ length: 5 }, (_unused, index) => ({ ...evidence[0]!, id: 'ev_' + String(index), operation: long })),
      maxCellChars: 40,
      maxEvidenceRows: 2,
    }))
    expect(report).not.toContain('x'.repeat(41))
    expect(report).toContain('| ev_0 | observed |')
    expect(report).toContain('| ev_1 | observed |')
    expect(report).not.toContain('| ev_2 | observed |')
    expect(report).toContain('3 more evidence row(s) are not listed')
    expect(renderReport(input({ findings: [finding({ title: 'a | b' })] }))).toContain('a \\| b')
  })
})

describe('the report export', () => {
  it('writes the seven sections with the board and the human score beside each other', async () => {
    const { ctx, home } = await harness(true)
    await seed(ctx)
    await ctx.securityScore.recordHumanScore('lab', { r: 20, s: 25, e: 30, p: 15, o: 10, opsecDeductions: ['channel-mixed'] })

    const exported = await ctx.securityLedger.exportReport('lab', { remediation: ['Rotate the exposed credential.'] })
    expect(exported).toMatchObject({ truncated: false, all: false })
    const report = await readFile(exported.path, 'utf8')
    expect(exported.path).toBe(join(home, 'security', 'reports', 'lab', 'report.md'))
    expect(report).toContain('- Machine score: 50')
    expect(report).toContain('| server-host | 600 | 50 | 0 |')
    expect(report).toContain('No hit was capped or deduplicated.')
    expect(report).toContain('Human score: R 20, S 25, E 30, P 15, O 10; OPSEC deductions channel-mixed -10; total 90 (pass)')
    expect(report).toContain('are never added together')
    expect(report).toContain('- Rotate the exposed credential.')
    expect(report).toContain('Exposed admin console')
    expect(report).not.toContain('Verbose banner')

    // Nothing of the machine or human tracks carries a secret, a local path, a user name, or a repository name.
    for (const leaked of ['hunter2', 'D:\\', 'operator', 'cinlan-harness', 'password=']) expect(report).not.toContain(leaked)

    const selfCheck = await ctx.securityLedger.exportReport('lab', { all: true })
    expect(selfCheck.all).toBe(true)
    const everything = await readFile(selfCheck.path, 'utf8')
    expect(everything).toContain('Self-check mode')
    expect(everything).toContain('Verbose banner')
  })

  it('says the machine score is unavailable when the composition mounts no score service', async () => {
    const { ctx } = await harness(false)
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Internal lab', status: 'active', scope: 'lab', createdAt: '2026-01-01T00:00:00.000Z' })
    const exported = await ctx.securityLedger.exportReport('lab')
    const report = await readFile(exported.path, 'utf8')
    expect(report).toContain('- Machine score: not available in this composition')
    expect(report).toContain('No score hit recorded.')
    expect(report).toContain('Not provided.')
  })

  it('refuses an unknown engagement and an empty remediation entry', async () => {
    const { ctx } = await harness(true)
    await expect(ctx.securityLedger.exportReport('ghost')).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Internal lab', status: 'active', scope: 'lab', createdAt: '2026-01-01T00:00:00.000Z' })
    await expect(ctx.securityLedger.exportReport('lab', { remediation: ['  '] })).rejects.toMatchObject({ code: 'SECURITY_LEDGER_INVALID_ARGS' })
    await expect(ctx.securityLedger.exportReport('Lab One')).rejects.toMatchObject({ code: 'SECURITY_LEDGER_INVALID_ARGS' })
  })
})
