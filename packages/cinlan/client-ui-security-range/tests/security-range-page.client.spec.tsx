// @vitest-environment jsdom
/**
 * Security research panel behavior over injected listing doubles: the
 * engagement selector, the seven tabs, the status and fingerprint filters, the
 * refresh that reads again, the empty states, a failed read, a tab the session
 * may not read, the new-session dialog, the plain-text report, and the eight
 * dictionaries.
 */
import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import type {
  AssetRecord, EngagementSummary, EvidencePageOptions, EvidenceRecord, EvidenceStatus, FindingRecord, LedgerPage, PocPageOptions,
  PocRecord, ReportView, ResidualPageOptions, ResidualStatus, ResidualUnknownRecord, ScoreBoard, ScoreHitPageOptions,
  ScoreHitRecord,
} from '@cinlan/clh-cinlan-security-range/types'
import { AssetTable } from '../src/client/AssetTable.tsx'
import { EvidenceTable } from '../src/client/EvidenceTable.tsx'
import { FindingTable } from '../src/client/FindingTable.tsx'
import { PocTable } from '../src/client/PocTable.tsx'
import { ReportPanel } from '../src/client/ReportPanel.tsx'
import { ResidualTable } from '../src/client/ResidualTable.tsx'
import { ScoreBoardView } from '../src/client/ScoreBoardView.tsx'
import { ScoreHitTable } from '../src/client/ScoreHitTable.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type CinlanSecurityRangeKey } from '../src/client/locales.ts'
import { createEngagementSelection } from '../src/client/selection.ts'
import { SecurityRangePage, type SecurityRangePageProps } from '../src/client/SecurityRangePage.tsx'
import type { LedgerTabOwnerProps, ScoreBoardProps, ScoreHitOwnerProps } from '../src/client/slots.ts'

// The page's props type carries the namespace-bound `t` seat only once the plugin entry merges the key;
// the spec imports the page directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanSecurityRange': CinlanSecurityRangeKey
  }
}

const engagement = (id: string, name: string): EngagementSummary => ({ id, name, status: 'active', createdAt: '2026-02-01T00:00:00.000Z' })

const asset = (target: string): AssetRecord => ({
  id: 'asset-' + target,
  engagementId: 'lab',
  target,
  kind: 'host',
  ports: ['443/tcp'],
  fingerprint: 'nginx/1.25',
  priority: 'high',
  status: 'confirmed',
  firstSeen: '2026-02-01T00:00:00.000Z',
  lastSeen: '2026-02-02T00:00:00.000Z',
})

const finding = (title: string): FindingRecord => ({
  id: 'finding-' + title,
  engagementId: 'lab',
  target: '10.0.0.5',
  title,
  severity: 'high',
  action: 'scan',
  status: 'confirmed',
  evidenceRefs: ['e-1'],
  createdAt: '2026-02-02T00:00:00.000Z',
  updatedAt: '2026-02-02T00:00:00.000Z',
})

const evidenceRow = (id: string, status: EvidenceStatus): EvidenceRecord => ({
  id,
  engagementId: 'lab',
  target: '10.0.0.5',
  operation: 'shell',
  parameters: '-c id',
  result: 'uid=0(root)',
  confidence: 'observed',
  source: 'tool-output',
  supportingEvIds: [],
  status,
  createdAt: '2026-02-03T00:00:00.000Z',
  updatedAt: '2026-02-03T00:00:00.000Z',
})

const residualRow = (question: string, status: ResidualStatus): ResidualUnknownRecord => ({
  unkId: 'unk-' + question,
  engagementId: 'lab',
  question,
  domain: 'network',
  status,
  severity: 'high',
  recommendedProbe: 'nmap -sV',
  createdAt: '2026-02-03T00:00:00.000Z',
  updatedAt: '2026-02-03T00:00:00.000Z',
})

const scoreHit = (id: string): ScoreHitRecord => ({
  id,
  engagementId: 'lab',
  ruleCode: 'server-host',
  points: 50,
  quantity: 1,
  target: '10.0.0.5',
  ipv6: false,
  selfCreated: false,
  status: 'active',
  evIds: ['ev_1'],
  createdAt: '2026-02-03T00:00:00.000Z',
  updatedAt: '2026-02-03T00:00:00.000Z',
})

const poc = (title: string, fingerprint: string): PocRecord => ({
  id: 'poc-' + title,
  title,
  body: 'curl -sS target',
  kind: 'poc',
  fingerprint,
  tags: [],
  workedCount: 2,
  failedCount: 1,
  lastUsedAt: '2026-02-04T00:00:00.000Z',
  createdAt: '2026-02-01T00:00:00.000Z',
  updatedAt: '2026-02-04T00:00:00.000Z',
})

/** The board of one engagement with a counted hit and one a bucket winner beat. */
const board = (): ScoreBoard => ({
  total: 50,
  hits: [
    { ...scoreHit('hit-1'), verdict: 'counted', effectivePoints: 50, multiplier: 1, multiplierReasons: [], legacy: false },
    { ...scoreHit('hit-2'), verdict: 'capped-dedup', effectivePoints: 0, multiplier: 1, multiplierReasons: [], cappedBy: 'hit-1', cappedByPoints: 50, legacy: false },
  ],
  byRule: [{ ruleCode: 'server-host', name: 'Server host', groupName: 'web', countedHits: 1, points: 50, cappedHits: 1 }],
  byGroup: [{ groupName: 'web', countedHits: 1, points: 50 }],
  caps: [{ ruleCode: 'server-host', cap: 100, used: 50, cappedHits: 1 }],
  buckets: [{ key: 'server-host:10.0.0.5:443', ruleCode: 'server-host', scope: 'service', hitIds: ['hit-1', 'hit-2'], bestHitId: 'hit-1' }],
  manualReview: [{ code: 'G8', reason: 'No score point covers this result', hitId: 'hit-2', ruleCode: 'server-host' }],
  unverifiedEvidenceCount: 3,
})

/** The board of an engagement that recorded no hit. */
const emptyBoard = (): ScoreBoard => ({
  total: 0, hits: [], byRule: [], byGroup: [], caps: [], buckets: [], manualReview: [], unverifiedEvidenceCount: 0,
})

const report = (overrides: Partial<ReportView> = {}): ReportView => ({
  path: '/home/.clh/security/reports/lab/report.md',
  bytes: 64,
  truncated: false,
  markdown: '# Security research report: Lab\n<img src=x onerror=alert(1)>',
  ...overrides,
})

/** One recorded call per surface; an absent call leaves its tab unregistered, as an inaccessible endpoint does. */
interface Doubles {
  readonly listEngagements: SecurityRangePageProps['listEngagements']
  readonly startSecuritySession?: (prompt: string) => void
  readonly listAssets?: (engagementId: string) => Promise<LedgerPage<AssetRecord>>
  readonly listFindings?: (engagementId: string) => Promise<LedgerPage<FindingRecord>>
  readonly listEvidence?: (engagementId: string, options?: EvidencePageOptions) => Promise<LedgerPage<EvidenceRecord>>
  readonly listResidualUnknowns?: (engagementId: string, options?: ResidualPageOptions) => Promise<LedgerPage<ResidualUnknownRecord>>
  readonly getScoreBoard?: (engagementId: string) => Promise<ScoreBoard>
  readonly listScoreHits?: (engagementId: string, options?: ScoreHitPageOptions) => Promise<LedgerPage<ScoreHitRecord>>
  readonly listPocs?: (options?: PocPageOptions) => Promise<LedgerPage<PocRecord>>
  readonly getReport?: (engagementId: string) => Promise<ReportView | undefined>
}

/** Mount the page over recorded calls, rendering the real tab bodies in place of the slot renderer. */
function mount(doubles: Doubles): void {
  const t = makeTranslate(en)
  // The page reads and writes the selection through the owner the registration hands it.
  const selection = createEngagementSelection()
  const tabSlot = (name: string, values: LedgerTabOwnerProps, opts?: { fallback?: ReactNode }): ReactNode => {
    const shared = { engagementId: values.engagementId, refreshToken: values.refreshToken, t }
    switch (name) {
      case 'main.securityRange.assets':
        return doubles.listAssets === undefined ? opts?.fallback : <AssetTable {...shared} listAssets={doubles.listAssets} />
      case 'main.securityRange.findings':
        return doubles.listFindings === undefined ? opts?.fallback : <FindingTable {...shared} listFindings={doubles.listFindings} />
      case 'main.securityRange.evidence':
        return doubles.listEvidence === undefined ? opts?.fallback : <EvidenceTable {...shared} listEvidence={doubles.listEvidence} />
      case 'main.securityRange.residuals':
        return doubles.listResidualUnknowns === undefined
          ? opts?.fallback
          : <ResidualTable {...shared} listResidualUnknowns={doubles.listResidualUnknowns} />
      case 'main.securityRange.score': {
        if (doubles.getScoreBoard === undefined) return opts?.fallback
        const hitSlot = (_name: string, hitValues: ScoreHitOwnerProps, hitOpts?: { fallback?: ReactNode }): ReactNode =>
          doubles.listScoreHits === undefined
            ? hitOpts?.fallback
            : <ScoreHitTable {...shared} cappedBy={hitValues.cappedBy} listScoreHits={doubles.listScoreHits} />
        // The framework's renderer is generic over its declared slots; the fake renders the one declared hit table.
        const renderHits = hitSlot as ScoreBoardProps['renderSlot']
        return <ScoreBoardView {...shared} getScoreBoard={doubles.getScoreBoard} renderSlot={renderHits} />
      }
      case 'main.securityRange.knowledge':
        return doubles.listPocs === undefined ? opts?.fallback : <PocTable {...shared} listPocs={doubles.listPocs} />
      case 'main.securityRange.report':
        return doubles.getReport === undefined ? opts?.fallback : <ReportPanel {...shared} getReport={doubles.getReport} />
      default:
        return opts?.fallback
    }
  }
  // The framework's renderer is generic over its declared slots; every tab here shares one owner share.
  const renderSlot = tabSlot as SecurityRangePageProps['renderSlot']
  render(
    <SecurityRangePage
      useSelection={bindSnapshotSelector(selection.source)}
      listEngagements={doubles.listEngagements}
      selectEngagement={selection.select}
      settleEngagementSelection={selection.settle}
      startSecuritySession={doubles.startSecuritySession ?? (() => {})}
      renderSlot={renderSlot}
      t={t}
    />,
  )
}

/** Open one tab of the mounted page. */
async function openTab(key: CinlanSecurityRangeKey): Promise<void> {
  fireEvent.click(await screen.findByRole('tab', { name: en[key] }))
}

const oneEngagement = [engagement('lab', 'Internal lab')]
const failure = async (): Promise<never> => { throw new Error('security-range/read-failed: denied') }

afterEach(cleanup)

describe('security research page', () => {
  it('selects the newest engagement and lists its assets', async () => {
    const listAssets = vi.fn(async () => ({ items: [asset('10.0.0.5')] }))
    mount({
      listEngagements: async () => [engagement('lab', 'Internal lab'), engagement('ctf', 'CTF run')],
      listAssets,
    })

    const table = await screen.findByRole('table', { name: en['assets.aria'] })
    expect(table.textContent).toContain('10.0.0.5')
    expect(table.textContent).toContain('443/tcp')
    expect(table.textContent).toContain('nginx/1.25')
    expect(table.textContent).toContain('confirmed')
    expect(screen.getByRole('columnheader', { name: en['column.fingerprint'] })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: en['column.priority'] })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: en['column.lastSeen'] })).toBeTruthy()
    expect(screen.getByText(en['count'].replace('{count}', '2'))).toBeTruthy()
    await waitFor(() => { expect(listAssets).toHaveBeenCalledWith('lab') })
  })

  it('reads the tab body of the engagement the selector chooses', async () => {
    const listAssets = vi.fn(async (engagementId: string) => ({ items: [asset(engagementId === 'ctf' ? '10.0.0.9' : '10.0.0.5')] }))
    mount({ listEngagements: async () => [engagement('lab', 'Internal lab'), engagement('ctf', 'CTF run')], listAssets })
    await screen.findByText('10.0.0.5')

    fireEvent.click(screen.getByRole('button', { name: 'Internal lab (lab)' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'CTF run (ctf)' }))

    expect(await screen.findByText('10.0.0.9')).toBeTruthy()
    await waitFor(() => { expect(listAssets).toHaveBeenCalledWith('ctf') })
  })

  it('reads the engagements and the tab listing again when refresh is pressed', async () => {
    const listEngagements = vi.fn<SecurityRangePageProps['listEngagements']>(async () => oneEngagement)
    const listAssets = vi.fn(async () => ({ items: [asset('10.0.0.5')] }))
    mount({ listEngagements, listAssets })
    await screen.findByText('10.0.0.5')
    listAssets.mockResolvedValueOnce({ items: [asset('10.0.0.9')] })

    fireEvent.click(screen.getByRole('button', { name: en['refresh'] }))

    expect(await screen.findByText('10.0.0.9')).toBeTruthy()
    await waitFor(() => { expect(listEngagements).toHaveBeenCalledTimes(2) })
    expect(screen.queryByText('10.0.0.5')).toBeNull()
  })

  it('shows the empty state when the ledger holds no engagement', async () => {
    mount({ listEngagements: async () => [] })
    expect((await screen.findByText(en['empty'])).textContent).toBe(en['empty'])
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('reports a failed read with its message', async () => {
    mount({ listEngagements: async () => { throw new Error('securityRange.listEngagements failed: security-range/read-failed: denied') } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('security-range/read-failed')
    expect(alert.textContent).toContain('denied')
  })

  it('opens with a prompt that leaves authorization to the tools instead of asking for a grant record', () => {
    for (const dictionary of [zh, en, ja, es, fr, de, ru, pt]) {
      const lines = dictionary['session.prompt.initial'].split('\n')
      // The first line states how a refusal is handled; a target and a phase follow, and no grant record is asked for.
      expect(lines, 'first line').toHaveLength(3)
      expect(lines[0]).toContain('security_*')
    }
    expect(en['session.prompt.initial']).not.toMatch(/scope|grant record/i)
    expect(zh['session.prompt.initial']).not.toContain('授权范围')
    expect(zh['session.prompt.hint']).not.toContain('授权')
  })

  it('starts a security-research Session with the opening prompt the operator edited', async () => {
    const startSecuritySession = vi.fn()
    mount({ listEngagements: async () => oneEngagement, startSecuritySession })

    fireEvent.click(screen.getByRole('button', { name: en['session.new'] }))
    const field = await screen.findByLabelText(en['session.prompt.label'])
    expect((field as HTMLTextAreaElement).value).toBe(en['session.prompt.initial'])
    expect(screen.getByText(en['session.preset'])).toBeTruthy()
    fireEvent.change(field, { target: { value: 'Targets: 10.0.0.5' } })
    fireEvent.click(screen.getByRole('button', { name: en['session.start'] }))

    expect(startSecuritySession).toHaveBeenCalledWith('Targets: 10.0.0.5')
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  })

  it('shows the state of a tab whose endpoint the session may not read, and keeps the other tabs', async () => {
    mount({ listEngagements: async () => oneEngagement, listAssets: async () => ({ items: [asset('10.0.0.5')] }) })
    await screen.findByText('10.0.0.5')

    await openTab('tab.evidence')

    expect((await screen.findByText(en['tab.unavailable'])).textContent).toBe(en['tab.unavailable'])
    await openTab('tab.assets')
    expect(await screen.findByText('10.0.0.5')).toBeTruthy()
  })

  it('carries every key in every dictionary', () => {
    const keys = Object.keys(zh).sort()
    for (const dictionary of [en, ja, es, fr, de, ru, pt]) {
      expect(Object.keys(dictionary).sort()).toEqual(keys)
      for (const key of keys) expect(dictionary[key as CinlanSecurityRangeKey]).toBeTruthy()
    }
  })
})

describe('findings tab', () => {
  it('lists the findings of the selected engagement', async () => {
    const listFindings = vi.fn(async () => ({ items: [finding('Open port')] }))
    mount({ listEngagements: async () => oneEngagement, listFindings })

    await openTab('tab.findings')

    const table = await screen.findByRole('table', { name: en['findings.aria'] })
    expect(table.textContent).toContain('Open port')
    expect(table.textContent).toContain('high')
    expect(table.textContent).toContain('confirmed')
    expect(screen.getByRole('columnheader', { name: en['column.evidence'] })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: en['column.created'] })).toBeTruthy()
  })
})

describe('evidence tab', () => {
  it('lists the operation and metadata of every row and never its parameters or result', async () => {
    mount({ listEngagements: async () => oneEngagement, listEvidence: async () => ({ items: [evidenceRow('ev_1', 'active')] }) })

    await openTab('tab.evidence')

    const table = await screen.findByRole('table', { name: en['evidence.aria'] })
    expect(table.textContent).toContain('ev_1')
    expect(table.textContent).toContain('shell')
    expect(table.textContent).toContain('observed')
    expect(table.textContent).toContain('tool-output')
    expect(table.textContent).not.toContain('uid=0(root)')
    expect(table.textContent).not.toContain('-c id')
  })

  it('reads the listing of the audit state the filter selects', async () => {
    const listEvidence = vi.fn(async (_engagementId: string, options?: EvidencePageOptions) => ({
      items: options?.status === 'contradicted' ? [evidenceRow('ev_2', 'contradicted')] : [evidenceRow('ev_1', 'active'), evidenceRow('ev_2', 'contradicted')],
    }))
    mount({ listEngagements: async () => oneEngagement, listEvidence })
    await openTab('tab.evidence')
    await screen.findByText('ev_1')

    fireEvent.click(screen.getByRole('button', { name: en['evidence.filter.contradicted'] }))

    await waitFor(() => { expect(listEvidence).toHaveBeenCalledWith('lab', { status: 'contradicted' }) })
    await waitFor(() => { expect(screen.queryByText('ev_1')).toBeNull() })
    expect(await screen.findByText('ev_2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['filter.all'] }))
    await waitFor(() => { expect(listEvidence).toHaveBeenCalledWith('lab', {}) })
  })
})

describe('residual unknowns tab', () => {
  it('lists the questions the engagement has not answered', async () => {
    mount({ listEngagements: async () => oneEngagement, listResidualUnknowns: async () => ({ items: [residualRow('Is the backup reachable?', 'open')] }) })

    await openTab('tab.residuals')

    const table = await screen.findByRole('table', { name: en['residuals.aria'] })
    expect(table.textContent).toContain('Is the backup reachable?')
    expect(table.textContent).toContain('network')
    expect(table.textContent).toContain('open')
    expect(table.textContent).toContain('nmap -sV')
    expect(screen.getByRole('columnheader', { name: en['column.probe'] })).toBeTruthy()
  })

  it('reads the listing of the lifecycle state the filter selects', async () => {
    const listResidualUnknowns = vi.fn(async (_engagementId: string, options?: ResidualPageOptions) => ({
      items: options?.status === 'resolved' ? [residualRow('Resolved question', 'resolved')] : [residualRow('Open question', 'open')],
    }))
    mount({ listEngagements: async () => oneEngagement, listResidualUnknowns })
    await openTab('tab.residuals')
    await screen.findByText('Open question')

    fireEvent.click(screen.getByRole('button', { name: en['residuals.filter.resolved'] }))

    await waitFor(() => { expect(listResidualUnknowns).toHaveBeenCalledWith('lab', { status: 'resolved' }) })
    expect(await screen.findByText('Resolved question')).toBeTruthy()
  })
})

describe('score tab', () => {
  it('shows the machine-score board and the hits below it', async () => {
    mount({
      listEngagements: async () => oneEngagement,
      getScoreBoard: async () => board(),
      listScoreHits: async () => ({ items: [scoreHit('hit-1'), scoreHit('hit-2')] }),
    })

    await openTab('tab.score')

    expect(await screen.findByText(en['score.total'].replace('{points}', '50'))).toBeTruthy()
    expect(screen.getByText(en['score.unverified'].replace('{count}', '3'))).toBeTruthy()
    expect(screen.getByText(en['score.humanNote'])).toBeTruthy()
    const byRule = screen.getByRole('table', { name: en['score.byRule'] })
    expect(byRule.textContent).toContain('Server host')
    expect(byRule.textContent).toContain('web')
    expect(screen.getByRole('table', { name: en['score.byGroup'] }).textContent).toContain('web')
    expect(screen.getByRole('table', { name: en['score.caps'] }).textContent).toContain('100')
    const buckets = screen.getByRole('table', { name: en['score.buckets'] })
    expect(buckets.textContent).toContain('server-host:10.0.0.5:443')
    expect(buckets.textContent).toContain('service')
    const review = screen.getByRole('table', { name: en['score.manualReview'] })
    expect(review.textContent).toContain('G8')
    expect(review.textContent).toContain('No score point covers this result')

    const hits = await screen.findByRole('table', { name: en['hits.aria'] })
    expect(hits.textContent).toContain('server-host')
    expect(hits.textContent).toContain('10.0.0.5')
    expect(hits.textContent).toContain('ev_1')
    const beaten = hits.querySelectorAll('tbody tr')[1]
    expect(beaten?.textContent).toContain('hit-1')
  })

  it('shows the empty state of an engagement with no hit', async () => {
    mount({ listEngagements: async () => oneEngagement, getScoreBoard: async () => emptyBoard() })

    await openTab('tab.score')

    expect((await screen.findByText(en['score.empty'])).textContent).toBe(en['score.empty'])
  })

  it('shows that the hit table is not readable while the board stays', async () => {
    mount({ listEngagements: async () => oneEngagement, getScoreBoard: async () => board() })

    await openTab('tab.score')

    expect(await screen.findByText(en['score.total'].replace('{points}', '50'))).toBeTruthy()
    expect((await screen.findByText(en['tab.unavailable'])).textContent).toBe(en['tab.unavailable'])
  })
})

describe('knowledge base tab', () => {
  it('lists the library and narrows it to the fingerprint the field holds', async () => {
    const listPocs = vi.fn(async (options?: PocPageOptions) => ({
      items: options?.fingerprint === 'nginx/1.25' ? [poc('Nginx probe', 'nginx/1.25')] : [poc('Nginx probe', 'nginx/1.25'), poc('Apache probe', 'apache/2.4')],
    }))
    mount({ listEngagements: async () => oneEngagement, listPocs })

    await openTab('tab.knowledge')

    const table = await screen.findByRole('table', { name: en['pocs.aria'] })
    expect(table.textContent).toContain('Nginx probe')
    expect(table.textContent).toContain('apache/2.4')
    expect(table.textContent).toContain('2')
    expect(screen.getByRole('columnheader', { name: en['column.lastUsed'] })).toBeTruthy()

    fireEvent.change(screen.getByLabelText(en['pocs.fingerprint.label']), { target: { value: ' nginx/1.25 ' } })

    await waitFor(() => { expect(listPocs).toHaveBeenCalledWith({ fingerprint: 'nginx/1.25' }) })
    await waitFor(() => { expect(screen.queryByText('Apache probe')).toBeNull() })
  })
})

describe('report tab', () => {
  it('shows the exported report as plain text with its path and size', async () => {
    mount({ listEngagements: async () => oneEngagement, getReport: async () => report() })

    await openTab('tab.report')

    const text = await screen.findByLabelText(en['report.aria'])
    expect(text.tagName).toBe('PRE')
    expect(text.textContent).toBe('# Security research report: Lab\n<img src=x onerror=alert(1)>')
    expect(text.children.length).toBe(0)
    expect(text.querySelector('img')).toBeNull()
    expect(screen.getByText(en['report.path'].replace('{path}', '/home/.clh/security/reports/lab/report.md'))).toBeTruthy()
    expect(screen.getByText(en['report.bytes'].replace('{bytes}', '64'))).toBeTruthy()
    expect(screen.queryByText(en['report.truncated'].replace('{bytes}', '64'))).toBeNull()
  })

  it('marks a report the read bound cut', async () => {
    mount({ listEngagements: async () => oneEngagement, getReport: async () => report({ truncated: true, bytes: 2_000_000 }) })

    await openTab('tab.report')

    expect(await screen.findByText(en['report.truncated'].replace('{bytes}', '2000000'))).toBeTruthy()
  })

  it('shows the empty state of an engagement with no exported report', async () => {
    mount({ listEngagements: async () => oneEngagement, getReport: async () => undefined })

    await openTab('tab.report')

    expect((await screen.findByText(en['report.empty'])).textContent).toBe(en['report.empty'])
  })
})

describe('tab states', () => {
  const cases = [
    { tab: 'tab.assets', empty: 'assets.empty', error: 'assets.error', doubles: { listAssets: async () => ({ items: [] }) }, failing: { listAssets: failure } },
    { tab: 'tab.findings', empty: 'findings.empty', error: 'findings.error', doubles: { listFindings: async () => ({ items: [] }) }, failing: { listFindings: failure } },
    { tab: 'tab.evidence', empty: 'evidence.empty', error: 'evidence.error', doubles: { listEvidence: async () => ({ items: [] }) }, failing: { listEvidence: failure } },
    {
      tab: 'tab.residuals', empty: 'residuals.empty', error: 'residuals.error',
      doubles: { listResidualUnknowns: async () => ({ items: [] }) }, failing: { listResidualUnknowns: failure },
    },
    { tab: 'tab.score', empty: 'score.empty', error: 'score.error', doubles: { getScoreBoard: async () => emptyBoard() }, failing: { getScoreBoard: failure } },
    { tab: 'tab.knowledge', empty: 'pocs.empty', error: 'pocs.error', doubles: { listPocs: async () => ({ items: [] }) }, failing: { listPocs: failure } },
    { tab: 'tab.report', empty: 'report.empty', error: 'report.error', doubles: { getReport: async () => undefined }, failing: { getReport: failure } },
  ] as const

  for (const entry of cases) {
    it(`shows the empty state of the ${entry.tab} tab`, async () => {
      mount({ listEngagements: async () => oneEngagement, ...entry.doubles })
      await openTab(entry.tab)
      expect((await screen.findByText(en[entry.empty])).textContent).toBe(en[entry.empty])
    })

    it(`reports a failed read of the ${entry.tab} tab`, async () => {
      mount({ listEngagements: async () => oneEngagement, ...entry.failing })
      await openTab(entry.tab)
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toContain(en[entry.error].replace('{message}', ''))
      expect(alert.textContent).toContain('security-range/read-failed')
    })
  }
})
