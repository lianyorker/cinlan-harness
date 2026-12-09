/**
 * Shared identity and injected faces of the security research panel: the
 * main-panel key the sidebar entry and the page share, and the Remote calls
 * each surface reads.
 */

import type { MainPanelId } from '@cinlan/clh-client-ui-layout/client'
import type {
  AssetRecord, EvidencePageOptions, EvidenceRecord, FindingRecord, LedgerPage, PageOptions, PocPageOptions,
  PocRecord, ReportView, ResidualPageOptions, ResidualUnknownRecord, ScoreBoard, ScoreHitPageOptions, ScoreHitRecord,
} from '@cinlan/clh-cinlan-security-range/types'

/** The id shared by the sidebar entry and the main panel it opens. */
export const PANEL_ID = 'security-range' as MainPanelId

/** The Remote call the asset tab body reads. */
export interface AssetTableInjected {
  /** Read one bounded page of the engagement's assets. */
  readonly listAssets: (engagementId: string, options?: PageOptions) => Promise<LedgerPage<AssetRecord>>
}

/** The Remote call the finding tab body reads. */
export interface FindingTableInjected {
  /** Read one bounded page of the engagement's findings. */
  readonly listFindings: (engagementId: string, options?: PageOptions) => Promise<LedgerPage<FindingRecord>>
}

/** The Remote call the evidence tab body reads. */
export interface EvidenceTableInjected {
  /** Read one bounded page of the engagement's evidence, optionally of one audit state. */
  readonly listEvidence: (engagementId: string, options?: EvidencePageOptions) => Promise<LedgerPage<EvidenceRecord>>
}

/** The Remote call the residual-unknown tab body reads. */
export interface ResidualTableInjected {
  /** Read one bounded page of the engagement's residual unknowns, optionally of one lifecycle state. */
  readonly listResidualUnknowns: (engagementId: string, options?: ResidualPageOptions) => Promise<LedgerPage<ResidualUnknownRecord>>
}

/** The Remote call the score tab body reads. */
export interface ScoreBoardInjected {
  /** Read the machine-score board of the engagement; it never carries the human score. */
  readonly getScoreBoard: (engagementId: string) => Promise<ScoreBoard>
}

/** The Remote call the score-hit table reads. */
export interface ScoreHitTableInjected {
  /** Read one bounded page of the engagement's score hits. */
  readonly listScoreHits: (engagementId: string, options?: ScoreHitPageOptions) => Promise<LedgerPage<ScoreHitRecord>>
}

/** The Remote call the knowledge-base tab body reads. */
export interface PocTableInjected {
  /** Read one bounded page of the knowledge base, optionally of one fingerprint. */
  readonly listPocs: (options?: PocPageOptions) => Promise<LedgerPage<PocRecord>>
}

/** The Remote call the report tab body reads. */
export interface ReportPanelInjected {
  /** Read the engagement's exported report, or undefined when none was exported. */
  readonly getReport: (engagementId: string) => Promise<ReportView | undefined>
}
