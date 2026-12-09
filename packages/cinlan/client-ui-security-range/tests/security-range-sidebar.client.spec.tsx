// @vitest-environment jsdom
/**
 * Right-column page behavior over injected Remote doubles: the target-detail
 * page lists the assets and the findings of the selected engagement, the
 * score-detail page shows the machine-score board and its hits and never a
 * human score, both pages report a failed read, both ask for a selection while
 * the panel selected none, and the denied notice states that the session may
 * not read the page.
 */
import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import type {
  AssetRecord, FindingRecord, ScoreBoard, ScoreHitRecord,
} from '@cinlan/clh-cinlan-security-range/types'
import { DeniedTab, type DeniedTabProps } from '../src/client/DeniedTab.tsx'
import { ScoreDetailTab, type ScoreDetailTabProps } from '../src/client/ScoreDetailTab.tsx'
import { TargetDetailTab, type TargetDetailTabProps } from '../src/client/TargetDetailTab.tsx'
import { en } from '../src/client/locales.ts'
import { createEngagementSelection } from '../src/client/selection.ts'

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

/** Standard props a right-column page never reads; a read fails loud instead of answering a guessed value. */
const unread = (): never => { throw new Error('the right-column page reads no Session or tab state') }

/** The runtime share the tab framework hands every body; the pages read none of it. */
const runtime = { useTabInfo: unread as never }

afterEach(cleanup)

describe('target-detail page', () => {
  /** Mount the page over recorded calls and the selection the panel wrote. */
  function mount(calls: {
    readonly listAssets: TargetDetailTabProps['listAssets']
    readonly listFindings: TargetDetailTabProps['listFindings']
  }, selected?: string): void {
    const selection = createEngagementSelection()
    if (selected !== undefined) selection.select(selected)
    const props = {
      ...runtime,
      useSelection: bindSnapshotSelector(selection.source),
      listAssets: calls.listAssets,
      listFindings: calls.listFindings,
      t: makeTranslate(en),
    } as TargetDetailTabProps
    render(<TargetDetailTab {...props} />)
  }

  it('lists the assets and the findings of the selected engagement', async () => {
    const listAssets = vi.fn(async () => ({ items: [asset('10.0.0.5')] }))
    const listFindings = vi.fn(async () => ({ items: [finding('Open port')] }))

    mount({ listAssets, listFindings }, 'lab')

    const assets = await screen.findByRole('table', { name: en['assets.aria'] })
    expect(assets.textContent).toContain('10.0.0.5')
    expect(assets.textContent).toContain('443/tcp')
    const findings = await screen.findByRole('table', { name: en['findings.aria'] })
    expect(findings.textContent).toContain('Open port')
    await waitFor(() => { expect(listAssets).toHaveBeenCalledWith('lab') })
    await waitFor(() => { expect(listFindings).toHaveBeenCalledWith('lab') })
    expect(screen.getByRole('heading', { name: en['sidebar.targets.title'] })).toBeTruthy()
  })

  it('reads both listings again when its own refresh is pressed', async () => {
    const listAssets = vi.fn(async () => ({ items: [asset('10.0.0.5')] }))
    const listFindings = vi.fn(async () => ({ items: [finding('Open port')] }))
    mount({ listAssets, listFindings }, 'lab')
    await screen.findByRole('table', { name: en['assets.aria'] })

    fireEvent.click(screen.getByRole('button', { name: en['refresh'] }))

    await waitFor(() => { expect(listAssets).toHaveBeenCalledTimes(2) })
    expect(listFindings).toHaveBeenCalledTimes(2)
  })

  it('reports a failed read with its message', async () => {
    mount({
      listAssets: async () => { throw new Error('security-range/read-failed: denied') },
      listFindings: async () => ({ items: [] }),
    }, 'lab')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('security-range/read-failed')
    expect(alert.textContent).toContain('denied')
  })

  it('asks for a selection while the panel selected no engagement', () => {
    mount({ listAssets: async () => ({ items: [] }), listFindings: async () => ({ items: [] }) })

    expect(screen.getByText(en['sidebar.noSelection'])).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('score-detail page', () => {
  /** Mount the page over recorded calls and the selection the panel wrote. */
  function mount(calls: {
    readonly getScoreBoard: ScoreDetailTabProps['getScoreBoard']
    readonly listScoreHits: ScoreDetailTabProps['listScoreHits']
  }, selected?: string): void {
    const selection = createEngagementSelection()
    if (selected !== undefined) selection.select(selected)
    const props = {
      ...runtime,
      useSelection: bindSnapshotSelector(selection.source),
      getScoreBoard: calls.getScoreBoard,
      listScoreHits: calls.listScoreHits,
      t: makeTranslate(en),
    } as ScoreDetailTabProps
    render(<ScoreDetailTab {...props} />)
  }

  it('shows the machine-score board, its hits, and the note that the human score is not added', async () => {
    mount({ getScoreBoard: async () => board(), listScoreHits: async () => ({ items: [scoreHit('hit-1'), scoreHit('hit-2')] }) }, 'lab')

    expect(await screen.findByText(en['score.total'].replace('{points}', '50'))).toBeTruthy()
    expect(screen.getByText(en['score.humanNote'])).toBeTruthy()
    const hits = await screen.findByRole('table', { name: en['hits.aria'] })
    expect(hits.textContent).toContain('server-host')
    expect(hits.textContent).toContain('hit-1')
    expect(screen.getByRole('heading', { name: en['sidebar.score.title'] })).toBeTruthy()
  })

  it('reports a failed read with its message', async () => {
    mount({
      getScoreBoard: async () => { throw new Error('security-range/read-failed: denied') },
      listScoreHits: async () => ({ items: [] }),
    }, 'lab')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('security-range/read-failed')
  })

  it('asks for a selection while the panel selected no engagement', () => {
    mount({ getScoreBoard: async () => board(), listScoreHits: async () => ({ items: [] }) })

    expect(screen.getByText(en['sidebar.noSelection'])).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('denied notice', () => {
  it('states that this session may not read the page', () => {
    const props = { ...runtime, t: makeTranslate(en) } as DeniedTabProps
    render(<DeniedTab {...props} /> as ReactNode)

    expect(screen.getByText(en['sidebar.denied'])).toBeTruthy()
  })
})
