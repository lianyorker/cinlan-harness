/**
 * Slot declarations of the security research panel: the read-only tab bodies
 * the page renders. Each body is registered by its own Remote access gate, so
 * the panel shows a tab only while the current Peer may call the endpoint that
 * fills it.
 */

import type { InjectFace, OwnerOf, PropsLocale, PropsRenderSlots } from '@cinlan/clh-client-ui-slots/client'
import type {
  AssetTableInjected, EvidenceTableInjected, FindingTableInjected, PocTableInjected, ReportPanelInjected,
  ResidualTableInjected, ScoreBoardInjected, ScoreHitTableInjected,
} from './definition.ts'
import type { NS } from './locales.ts'

/** What the page hands to the tab body it renders: the engagement to read and the refresh generation. */
export interface LedgerTabOwnerProps {
  /** Engagement whose rows the body lists. */
  readonly engagementId: string
  /** Increments on every refresh, so a mounted body reads its listing again. */
  readonly refreshToken: number
}

/** What the score board hands to the score-hit table: the engagement share plus the hits a bucket winner beat. */
export interface ScoreHitOwnerProps extends LedgerTabOwnerProps {
  /** Hit id to the id of the hit that won its dedup bucket; a hit the board capped by no other hit is absent. */
  readonly cappedBy: Readonly<Record<string, string>>
}

declare module '@cinlan/clh-client-ui-slots/client' {
  interface SlotMap {
    /** Asset table of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.assets': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Finding table of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.findings': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Evidence table of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.evidence': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Residual-unknown table of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.residuals': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Machine-score board of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.score': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Score-hit table the board renders; the owner supplies the engagement, the refresh generation, and the bucket winners. */
    'main.securityRange.scoreHits': {
      kind: 'single'
      scope: 'root'
      owner: ScoreHitOwnerProps
    }
    /** Knowledge-base table; the owner supplies the selected engagement and the refresh generation. */
    'main.securityRange.knowledge': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
    /** Exported report of the selected engagement; the owner supplies the engagement and the refresh generation. */
    'main.securityRange.report': {
      kind: 'single'
      scope: 'root'
      owner: LedgerTabOwnerProps
    }
  }
}

/** Full props of the asset tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type AssetTableProps = OwnerOf<'main.securityRange.assets'>
& InjectFace<AssetTableInjected>
& PropsLocale<typeof NS>

/** Full props of the finding tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type FindingTableProps = OwnerOf<'main.securityRange.findings'>
& InjectFace<FindingTableInjected>
& PropsLocale<typeof NS>

/** Full props of the evidence tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type EvidenceTableProps = OwnerOf<'main.securityRange.evidence'>
& InjectFace<EvidenceTableInjected>
& PropsLocale<typeof NS>

/** Full props of the residual-unknown tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type ResidualTableProps = OwnerOf<'main.securityRange.residuals'>
& InjectFace<ResidualTableInjected>
& PropsLocale<typeof NS>

/** Full props of the score tab body: the owner's share, its own injected call, the hit table it renders, and the `t` seat. */
export type ScoreBoardProps = OwnerOf<'main.securityRange.score'>
& InjectFace<ScoreBoardInjected>
& PropsLocale<typeof NS>
& PropsRenderSlots<'main.securityRange.scoreHits'>

/** Full props of the score-hit table: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type ScoreHitTableProps = OwnerOf<'main.securityRange.scoreHits'>
& InjectFace<ScoreHitTableInjected>
& PropsLocale<typeof NS>

/** Full props of the knowledge-base tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type PocTableProps = OwnerOf<'main.securityRange.knowledge'>
& InjectFace<PocTableInjected>
& PropsLocale<typeof NS>

/** Full props of the report tab body: the owner's share, its own injected call, and the namespace-bound `t` seat. */
export type ReportPanelProps = OwnerOf<'main.securityRange.report'>
& InjectFace<ReportPanelInjected>
& PropsLocale<typeof NS>
