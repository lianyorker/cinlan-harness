/**
 * Types of the security finding domain: what the finding service accepts and
 * returns. Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-finding/src/types
 */

/** How serious a finding is. */
export type FindingSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical'

/** What recording one finding writes. */
export interface FindingWrite {
  /** Engagement the finding belongs to. */
  readonly engagementId: string
  /** Bare host the finding is about. */
  readonly target: string
  /** Short title of the finding. */
  readonly title: string
  /** How serious the finding is. */
  readonly severity: FindingSeverity
  /** Action class the recording call performed. */
  readonly action: string
  /** Lifecycle state to record. */
  readonly status?: string
  /** Opaque evidence ids this finding refers to; the ledger keeps them without interpreting them. */
  readonly evidenceRefs?: readonly string[]
  /** Free-text notes about the finding. */
  readonly notes?: string
  /** Grant that authorized this call. */
  readonly grantId?: string
}
