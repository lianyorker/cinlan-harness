/**
 * Types of the security ledger domain: what the ledger service accepts and
 * returns. Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-ledger/src/types
 */

import type { AssetRecord, EngagementRecord, FindingRecord, LedgerPage } from '@cinlan/clh-cinlan-security-store/types'

/** Where an engagement's targets live. */
export type EngagementScope = 'external' | 'lab' | 'self-owned' | 'loopback'

/** What opening one engagement writes. */
export interface EngagementOpen {
  /** Engagement identity; it must be usable as a report directory name. */
  readonly id: string
  /** Display name. */
  readonly name: string
  /** Where the engagement's targets live. */
  readonly scope: EngagementScope
}

/** What recording one asset writes. */
export interface AssetWrite {
  /** Engagement the asset belongs to. */
  readonly engagementId: string
  /** Bare host the asset names. */
  readonly target: string
  /** Category of the asset. */
  readonly kind: string
  /** Ports observed on this call. */
  readonly ports?: readonly string[]
  /** Fingerprint observed on this call. */
  readonly fingerprint?: string
  /** Priority to record. */
  readonly priority?: string
  /** Lifecycle state to record. */
  readonly status?: string
  /** Notes to record. */
  readonly notes?: string
  /** Grant that authorized this call. */
  readonly grantId?: string
}

/** The three listings the ledger answers. */
export type LedgerQueryKind = 'engagements' | 'assets' | 'findings'

/** One bounded ledger query. */
export interface LedgerQuery {
  /** Which listing to answer. */
  readonly kind: LedgerQueryKind
  /** Engagement to read; required for the asset and finding listings. */
  readonly engagementId?: string
  /** Maximum number of items one page returns. */
  readonly limit?: number
  /** Continuation cursor of a previous page of the same listing. */
  readonly cursor?: string
}

/** One page of whichever listing the query asked for. */
export type LedgerQueryResult = LedgerPage<EngagementRecord> | LedgerPage<AssetRecord> | LedgerPage<FindingRecord>

/** What one report export renders. */
export interface ReportOptions {
  /** Whether the report lists every recorded finding instead of only the confirmed, exploited, at-least-medium ones. */
  readonly all?: boolean
  /** Remediation the model supplies at export time; the report writes "Not provided." without it. */
  readonly remediation?: readonly string[]
}

/** What one report export wrote. */
export interface ReportExport {
  /** Absolute path of the Markdown report. */
  readonly path: string
  /** Size of the written file in bytes. */
  readonly bytes: number
  /** Whether the report was cut at the configured size limit. */
  readonly truncated: boolean
  /** Whether the report listed every recorded finding rather than only the deliverable ones. */
  readonly all: boolean
}
