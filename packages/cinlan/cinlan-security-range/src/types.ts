/**
 * Wire types of the `securityRange` Remote namespace: the engagement, asset,
 * and finding listings the security panel reads. The record types come from the
 * ledger store that owns them; everything here is JSON-serializable by
 * construction.
 * @module @cinlan/clh-cinlan-security-range/src/types
 */

import type {} from '@cinlan/clh-typert-protocol'

export type * from '@cinlan/clh-cinlan-security-store/types'
export type { ScoreBoard } from '@cinlan/clh-cinlan-security-score/types'

/** One exported engagement report as the panel reads it. */
export interface ReportView {
  /** Absolute path of the report file under the Harness home. */
  readonly path: string
  /** Size of the report file in bytes. */
  readonly bytes: number
  /** Whether the file is larger than the configured bound, so `markdown` carries only its beginning. */
  readonly truncated: boolean
  /** The report text, cut at a character boundary when the file exceeds the bound. */
  readonly markdown: string
}

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The ledger could not be read; `detail` carries the failure the store reported. */
    'security-range/read-failed': { readonly detail: string }
    /** The engagement a listing named is not in the ledger. */
    'security-range/unknown-engagement': { readonly engagementId: string }
    /** The listing request is not usable; `detail` carries the reason. */
    'security-range/invalid-request': { readonly detail: string }
    /** The composition mounts no security score service, so no board can be read. */
    'security-range/score-unavailable': { readonly engagementId: string }
    /** The engagement has no exported report under the Harness home. */
    'security-range/report-missing': { readonly engagementId: string }
  }
}
