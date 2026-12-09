/**
 * Types of the security evidence domain: what the evidence service accepts
 * and returns. Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-evidence/src/types
 */

import type {
  EvidenceConfidence, EvidencePageOptions, EvidenceRecord, EvidenceSource, EvidenceVerdict, LedgerPage, ResidualPageOptions,
  ResidualSeverity, ResidualStatus, ResidualUnknownRecord,
} from '@cinlan/clh-cinlan-security-store/types'

export type {
  EvidenceConfidence, EvidenceRecord, EvidenceSource, EvidenceStatus, EvidenceVerdict, EvidenceVerificationResult,
  EvidenceWriteResult, ResidualSeverity, ResidualStatus, ResidualUnknownRecord, ResidualUnknownWriteResult,
} from '@cinlan/clh-cinlan-security-store/types'

/** What recording one evidence writes; every text field is redacted before it is stored. */
export interface EvidenceWrite {
  /** Engagement the evidence belongs to. */
  readonly engagementId: string
  /** Bare host the evidence is about; it is stored in clear. */
  readonly target: string
  /** Operation the evidence records. */
  readonly operation: string
  /** Parameters the operation ran with. */
  readonly parameters: string
  /** Result the operation produced. */
  readonly result: string
  /** Confidence level to record. */
  readonly confidence: EvidenceConfidence
  /** Where the evidence came from. */
  readonly source: EvidenceSource
  /** Authority to record. */
  readonly authority?: string
  /** Limitations to record. */
  readonly limitations?: string
  /** Supporting evidence ids; each must exist in the same engagement. */
  readonly supportingEvIds?: readonly string[]
  /** Grant that authorized this call. */
  readonly grantId?: string
}

/** What verifying one evidence writes; the verified result is redacted before it is stored. */
export interface EvidenceVerify {
  /** Evidence to verify. */
  readonly evidenceId: string
  /** Bare host the caller acts on; it must equal the evidence's own target. */
  readonly target: string
  /** What the verification decided. */
  readonly verdict: EvidenceVerdict
  /** Result the verification produced. */
  readonly verifiedResult: string
  /** Grant that authorized this call. */
  readonly grantId?: string
}

/** What recording one residual unknown writes; every text field is redacted before it is stored. */
export interface ResidualWrite {
  /** Engagement the question belongs to. */
  readonly engagementId: string
  /** The question the engagement still has to answer. */
  readonly question: string
  /** Domain the question belongs to. */
  readonly domain: string
  /** How serious the question is. */
  readonly severity?: ResidualSeverity
  /** Authority an answer needs. */
  readonly requiredAuthority?: string
  /** Confidence an answer needs. */
  readonly requiredConfidence?: EvidenceConfidence
  /** Probe to recommend next. */
  readonly recommendedProbe?: string
}

/** What updating one residual unknown writes. */
export interface ResidualUpdate {
  /** Question to update. */
  readonly unkId: string
  /** Lifecycle state to record. */
  readonly status: ResidualStatus
  /** Probe to recommend next. */
  readonly recommendedProbe?: string
}

/** The two listings the evidence query answers. */
export type EvidenceQueryKind = 'evidence' | 'residual'

/** One bounded evidence query. */
export interface EvidenceQuery {
  /** Engagement to read. */
  readonly engagementId: string
  /** Which listing to answer. */
  readonly kind: EvidenceQueryKind
  /** State to list: an evidence audit state for `evidence`, a lifecycle state for `residual`; every state when absent. */
  readonly status?: string
  /** Maximum number of items one page returns. */
  readonly limit?: number
  /** Continuation cursor of a previous page of the same listing. */
  readonly cursor?: string
}

/** The page options one query resolved to, with the cursor branded for the store. */
export type EvidenceQueryOptions = EvidencePageOptions | ResidualPageOptions

/** One page of whichever listing the query asked for. */
export type EvidenceQueryResult = LedgerPage<EvidenceRecord> | LedgerPage<ResidualUnknownRecord>
