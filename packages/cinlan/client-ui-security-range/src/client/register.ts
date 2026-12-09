/**
 * Registration assembly of the security research panel, browser half: the
 * **Security research** entry of the sidebar, the read-only page it opens in
 * the main column, and the two read-only right-column pages. The entry mounts
 * the generated `securityRange` Remote contribution itself and registers
 * every surface behind the Remote access gate of the endpoint it reads: the
 * page and the sidebar entry while the current Peer may list engagements, and
 * each tab body while the current Peer may read it. A tab whose endpoint is
 * not accessible stays in the tab bar and shows that the session may not read
 * it.
 *
 * The selected engagement is owned here, once per plugin fiber, and handed to
 * every registration through its `hooks` compartment: the main panel is a
 * root-scope registration and the right-column pages are session-scope ones, so
 * one declared store handle cannot span both. The panel writes the selection
 * through the owner's callbacks; the right-column pages only read it.
 */
import type { Context as ClientContext } from '@cinlan/cordis'
import type { RemoteResult } from '@cinlan/clh-typert-protocol'
// Type-only: the `remote` service and its `$mount` face, the `remoteAccess` merge, and the dictionaries.
import type {} from '@cinlan/clh-api-gateway/client'
import type {} from '@cinlan/clh-api-remotes/client'
import type {} from '@cinlan/clh-api-remote-access/client'
import type { RemoteEndpoint } from '@cinlan/clh-api-remote-access/client'
// Type-only: the Session Controller service that answers the on-screen Session's projected preset.
import type {} from '@cinlan/clh-api-session-controller/client'
import type {} from '@cinlan/clh-client-locale/client'
// Type-only: the root `main` keyed slot with the panel id brand, the `sidebar.panellist` list, and the right column.
import type {} from '@cinlan/clh-client-ui-layout/client'
import type {} from '@cinlan/clh-client-ui-renderer/client'
import type {} from '@cinlan/clh-client-ui-sidebar/client'
import type {} from '@cinlan/clh-client-ui-sidebar-right/client'
// Type-only: the `ctx.uiWorkspace` Context merge and its startSession face.
import type {} from '@cinlan/clh-client-ui-workspace/client'
// Type-only: the mounted namespace's own declaration and the tab slots this page declares.
import type {} from '@cinlan/clh-cinlan-security-range/remote'
import type {} from './slots.ts'
import type {
  AssetRecord, EngagementSummary, EvidencePageOptions, EvidenceRecord, FindingRecord, LedgerPage, PageOptions, PocPageOptions,
  PocRecord, ReportView, ResidualPageOptions, ResidualUnknownRecord, ScoreBoard, ScoreHitPageOptions, ScoreHitRecord,
} from '@cinlan/clh-cinlan-security-range/types'
import { AssetTable } from './AssetTable.tsx'
import { DeniedTab } from './DeniedTab.tsx'
import { EvidenceTable } from './EvidenceTable.tsx'
import { FindingTable } from './FindingTable.tsx'
import { PocTable } from './PocTable.tsx'
import { ReportPanel } from './ReportPanel.tsx'
import { ResidualTable } from './ResidualTable.tsx'
import { ScoreBoardView } from './ScoreBoardView.tsx'
import { ScoreDetailTab, type ScoreDetailInjected } from './ScoreDetailTab.tsx'
import { ScoreHitTable } from './ScoreHitTable.tsx'
import { TargetDetailTab, type TargetDetailInjected } from './TargetDetailTab.tsx'
import {
  PANEL_ID, type AssetTableInjected, type EvidenceTableInjected, type FindingTableInjected, type PocTableInjected,
  type ReportPanelInjected, type ResidualTableInjected, type ScoreBoardInjected, type ScoreHitTableInjected,
} from './definition.ts'
import { SecurityRangeIcon } from './SecurityRangeIcon.tsx'
import { SecurityRangePage, type SecurityRangeInjected } from './SecurityRangePage.tsx'
import { createEngagementSelection } from './selection.ts'
import {
  SCORE_DETAIL_ID, TARGET_DETAIL_ID, scoreDetailDefinition, targetDetailDefinition,
} from './sidebar-definitions.ts'
import { en, ja, es, fr, de, ru, pt, zh, NS, type CinlanSecurityRangeKey } from './locales.ts'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Security research panel copy. */
    'cinlanSecurityRange': CinlanSecurityRangeKey
  }
}

/** Unwrap one Remote result into its value, throwing a readable failure otherwise. */
async function unwrap<Value>(call: Promise<RemoteResult<Value>>, operation: string): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  throw new Error(`${operation} failed: ${result.error.code}: ${result.error.message}`)
}

/** The Agent preset a Session started from the panel runs; it is locked on the Session's first round. */
const SECURITY_PRESET = 'security-research'

/** Services the registrations read: the mounted namespace, the slots, the dictionaries, the access gate, and the column faces. */
export const registerInject = [
  'remote.securityRange', 'slots', 'locale', 'remoteAccess', 'uiWorkspace', 'sidebarRight', 'sidebarRightTabs', 'sessions',
]

/**
 * Register the dictionaries, the main panel, the sidebar entry, the seven tab bodies, the score-hit table, and the right-column pages.
 * @param ctx - the browser context carrying the mounted namespace, the slots, the dictionaries, the access gate, and the column faces.
 */
export function registerSecurityRange(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'client-ui-security-range: dictionaries')
  const t = ctx.locale.bind(NS)
  const selection = createEngagementSelection()
  const listEngagements = async (): Promise<readonly EngagementSummary[]> =>
    unwrap(ctx.remote.securityRange.listEngagements(), 'securityRange.listEngagements')
  const listAssets = async (engagementId: string, options?: PageOptions): Promise<LedgerPage<AssetRecord>> =>
    unwrap(ctx.remote.securityRange.listAssets(engagementId, options), 'securityRange.listAssets')
  const listFindings = async (engagementId: string, options?: PageOptions): Promise<LedgerPage<FindingRecord>> =>
    unwrap(ctx.remote.securityRange.listFindings(engagementId, options), 'securityRange.listFindings')
  const listEvidence = async (engagementId: string, options?: EvidencePageOptions): Promise<LedgerPage<EvidenceRecord>> =>
    unwrap(ctx.remote.securityRange.listEvidence(engagementId, options), 'securityRange.listEvidence')
  const listResidualUnknowns = async (engagementId: string, options?: ResidualPageOptions): Promise<LedgerPage<ResidualUnknownRecord>> =>
    unwrap(ctx.remote.securityRange.listResidualUnknowns(engagementId, options), 'securityRange.listResidualUnknowns')
  const getScoreBoard = async (engagementId: string): Promise<ScoreBoard> =>
    unwrap(ctx.remote.securityRange.getScoreBoard(engagementId), 'securityRange.getScoreBoard')
  const listScoreHits = async (engagementId: string, options?: ScoreHitPageOptions): Promise<LedgerPage<ScoreHitRecord>> =>
    unwrap(ctx.remote.securityRange.listScoreHits(engagementId, options), 'securityRange.listScoreHits')
  const listPocs = async (options?: PocPageOptions): Promise<LedgerPage<PocRecord>> =>
    unwrap(ctx.remote.securityRange.listPocs(options), 'securityRange.listPocs')
  // An engagement with no exported report is an empty tab, not a failure of the tab.
  const getReport = async (engagementId: string): Promise<ReportView | undefined> => {
    const result = await ctx.remote.securityRange.getReport(engagementId)
    if (result.ok) return result.value
    if (result.error.code === 'security-range/report-missing') return undefined
    throw new Error(`securityRange.getReport failed: ${result.error.code}: ${result.error.message}`)
  }
  // Workspace navigation reuses a blank Session or creates one, which is the only Session a locked preset can start on;
  // a draft the reused blank still holds is replaced by the opening prompt.
  const startSecuritySession = (prompt: string): void => {
    ctx.uiWorkspace.startSession(undefined, { agentPreset: SECURITY_PRESET, prompt, whenDraftExists: 'replace' })
  }
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listEngagements', function* () {
    yield ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main',
      key: PANEL_ID,
      locale: NS,
      children: {
        'main.securityRange.assets': { kind: 'single', scope: 'root' },
        'main.securityRange.findings': { kind: 'single', scope: 'root' },
        'main.securityRange.evidence': { kind: 'single', scope: 'root' },
        'main.securityRange.residuals': { kind: 'single', scope: 'root' },
        'main.securityRange.score': { kind: 'single', scope: 'root' },
        'main.securityRange.knowledge': { kind: 'single', scope: 'root' },
        'main.securityRange.report': { kind: 'single', scope: 'root' },
      },
      inject: (): SecurityRangeInjected => ({
        hooks: { selection: selection.source },
        listEngagements,
        selectEngagement: selection.select,
        settleEngagementSelection: selection.settle,
        startSecuritySession,
      }),
    }, SecurityRangePage))
    yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist',
      id: PANEL_ID,
      order: 8,
      label: () => t('panel'),
      locale: NS,
    }, SecurityRangeIcon))
  }), 'client-ui-security-range: panel')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listAssets', function* () {
    yield ctx.slots.inject('main.securityRange.assets', () => ctx.slots.register({
      name: 'main.securityRange.assets',
      locale: NS,
      inject: (): AssetTableInjected => ({ listAssets }),
    }, AssetTable))
  }), 'client-ui-security-range: assets tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listFindings', function* () {
    yield ctx.slots.inject('main.securityRange.findings', () => ctx.slots.register({
      name: 'main.securityRange.findings',
      locale: NS,
      inject: (): FindingTableInjected => ({ listFindings }),
    }, FindingTable))
  }), 'client-ui-security-range: findings tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listEvidence', function* () {
    yield ctx.slots.inject('main.securityRange.evidence', () => ctx.slots.register({
      name: 'main.securityRange.evidence',
      locale: NS,
      inject: (): EvidenceTableInjected => ({ listEvidence }),
    }, EvidenceTable))
  }), 'client-ui-security-range: evidence tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listResidualUnknowns', function* () {
    yield ctx.slots.inject('main.securityRange.residuals', () => ctx.slots.register({
      name: 'main.securityRange.residuals',
      locale: NS,
      inject: (): ResidualTableInjected => ({ listResidualUnknowns }),
    }, ResidualTable))
  }), 'client-ui-security-range: residual unknowns tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/getScoreBoard', function* () {
    yield ctx.slots.inject('main.securityRange.score', () => ctx.slots.register({
      name: 'main.securityRange.score',
      locale: NS,
      children: {
        'main.securityRange.scoreHits': { kind: 'single', scope: 'root' },
      },
      inject: (): ScoreBoardInjected => ({ getScoreBoard }),
    }, ScoreBoardView))
  }), 'client-ui-security-range: score tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listScoreHits', function* () {
    yield ctx.slots.inject('main.securityRange.scoreHits', () => ctx.slots.register({
      name: 'main.securityRange.scoreHits',
      locale: NS,
      inject: (): ScoreHitTableInjected => ({ listScoreHits }),
    }, ScoreHitTable))
  }), 'client-ui-security-range: score hits table')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listPocs', function* () {
    yield ctx.slots.inject('main.securityRange.knowledge', () => ctx.slots.register({
      name: 'main.securityRange.knowledge',
      locale: NS,
      inject: (): PocTableInjected => ({ listPocs }),
    }, PocTable))
  }), 'client-ui-security-range: knowledge base tab')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/getReport', function* () {
    yield ctx.slots.inject('main.securityRange.report', () => ctx.slots.register({
      name: 'main.securityRange.report',
      locale: NS,
      inject: (): ReportPanelInjected => ({ getReport }),
    }, ReportPanel))
  }), 'client-ui-security-range: report tab')

  // The right-column pages: the two tab types and their bodies live only while the on-screen
  // Session runs the security-research preset, and a body swaps to the denied notice while one
  // endpoint it reads is not accessible.
  const registerRightColumn = (): (() => void) => {
    const disposeTypes = [
      ctx.sidebarRightTabs.register(targetDetailDefinition(t)),
      ctx.sidebarRightTabs.register(scoreDetailDefinition(t)),
    ]
    const disposeBodies = [
      guardedBody(ctx, ['securityRange/listAssets', 'securityRange/listFindings'], allowed => allowed
        ? ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TARGET_DETAIL_ID,
          locale: NS,
          inject: (): TargetDetailInjected => ({ hooks: { selection: selection.source }, listAssets, listFindings }),
        }, TargetDetailTab))
        : ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TARGET_DETAIL_ID,
          locale: NS,
        }, DeniedTab))),
      guardedBody(ctx, ['securityRange/getScoreBoard', 'securityRange/listScoreHits'], allowed => allowed
        ? ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: SCORE_DETAIL_ID,
          locale: NS,
          inject: (): ScoreDetailInjected => ({ hooks: { selection: selection.source }, getScoreBoard, listScoreHits }),
        }, ScoreDetailTab))
        : ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: SCORE_DETAIL_ID,
          locale: NS,
        }, DeniedTab))),
    ]
    return () => {
      for (const dispose of [...disposeBodies, ...disposeTypes].reverse()) dispose()
    }
  }
  ctx.effect(() => {
    let disposeColumn: (() => void) | undefined
    let stopPreset: (() => void) | undefined
    /** The preset face of the Session on screen; absent while no Session is on screen. */
    const presetFace = () => {
      const sessionId = ctx.sidebarRight.mounted.getSnapshot()
      return sessionId === undefined ? undefined : ctx.sessions.binding(sessionId)?.session.projections.faceOf('agentPreset')
    }
    const syncColumn = (): void => {
      const wanted = presetFace()?.getSnapshot() === SECURITY_PRESET
      if (wanted === (disposeColumn !== undefined)) return
      disposeColumn?.()
      disposeColumn = wanted ? registerRightColumn() : undefined
    }
    const syncSession = (): void => {
      stopPreset?.()
      stopPreset = undefined
      const face = presetFace()
      if (face !== undefined) stopPreset = face.subscribe(syncColumn)
      syncColumn()
    }
    const stopMounted = ctx.sidebarRight.mounted.subscribe(syncSession)
    syncSession()
    return () => {
      stopMounted()
      stopPreset?.()
      disposeColumn?.()
    }
  }, 'client-ui-security-range: right column pages')
}

/**
 * Keep one right-column page body in step with the access answers of every endpoint it reads.
 * @param ctx - the browser context owning the registrations and the access gate.
 * @param actions - the Remote endpoints the page reads; every one must be accessible.
 * @param register - registers the reading body when allowed, the denied notice otherwise.
 * @returns disposer that stops following the access answers and withdraws the body.
 */
function guardedBody(
  ctx: ClientContext,
  actions: readonly RemoteEndpoint[],
  register: (allowed: boolean) => () => void,
): () => void {
  const granted = new Set<string>()
  let disposeBody: (() => void) | undefined
  let allowed = false
  const apply = (): void => {
    const next = actions.every(action => granted.has(action))
    if (next === allowed && disposeBody !== undefined) return
    disposeBody?.()
    allowed = next
    disposeBody = register(next)
  }
  const stops = actions.map(action => ctx.remoteAccess.whenAccess(action, () => {
    granted.add(action)
    apply()
    return () => {
      granted.delete(action)
      apply()
    }
  }))
  apply()
  return () => {
    for (const stop of stops) stop()
    disposeBody?.()
  }
}
