/**
 * Types of the POC knowledge base: the inputs the service accepts, the hits the
 * three-layer search returns, and the layer notes that say what a search could
 * not read. Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/types
 */

import type { PocKind, PocUseOutcome } from '@cinlan/clh-cinlan-security-store/types'

/** The three layers one search reads, in the order their hits are listed. */
export type PocLayer = 'library' | 'playbook' | 'nuclei'

/** How one library hit was found. */
export type PocMatch = 'fingerprint' | 'text' | 'recent'

/** One note about a layer: which layer it is and why the note exists. */
export interface LayerNote {
  /** The layer the note is about. */
  readonly layer: PocLayer
  /** What the layer could not do, in terms a reader can act on. */
  readonly reason: string
}

/** How often one record worked, exactly as the ledger counts it. */
export interface PocReliability {
  /** Backfills that ended `worked`. */
  readonly workedCount: number
  /** Backfills that ended `failed`. */
  readonly failedCount: number
  /** ISO-8601 instant of the last backfill, when one ran. */
  readonly lastUsedAt?: string
}

/** One hit of the POC library the ledger holds. */
export interface PocLibraryHit {
  /** The layer this hit came from. */
  readonly layer: 'library'
  /** How the search found the record. */
  readonly match: PocMatch
  /** Record identity. */
  readonly pocId: string
  /** Engagement the record belongs to; absent for a record every engagement may reuse. */
  readonly engagementId?: string
  /** Short title of the record. */
  readonly title: string
  /** The record's own text. */
  readonly body: string
  /** What the record is. */
  readonly kind: PocKind
  /** Fingerprint the record is bound to. */
  readonly fingerprint?: string
  /** Tags the recorder declared. */
  readonly tags: readonly string[]
  /** Where the record came from, when the recorder declared it. */
  readonly source?: string
  /** How often the record worked, as the ledger counts it. */
  readonly reliability: PocReliability
  /** ISO-8601 instant of the last write to the record. */
  readonly updatedAt: string
}

/** One hit of the local playbook corpus. */
export interface PocPlaybookHit {
  /** The layer this hit came from. */
  readonly layer: 'playbook'
  /** Absolute path of the file the hit came from. */
  readonly path: string
  /** The file's title, or its name when the file declares none. */
  readonly title: string
  /** The passage around the first match. */
  readonly snippet: string
  /** Whether the file was longer than the per-file bound and was read up to it. */
  readonly truncated: boolean
}

/** One hit of the local nuclei template index. */
export interface PocNucleiHit {
  /** The layer this hit came from. */
  readonly layer: 'nuclei'
  /** Template id the file declares. */
  readonly id: string
  /** `info.name` the file declares. */
  readonly name: string
  /** `info.severity` the file declares, when it declares one. */
  readonly severity?: string
  /** `info.tags` the file declares. */
  readonly tags: readonly string[]
  /** Absolute path of the template file. */
  readonly path: string
}

/** One hit of a three-layer search. */
export type PocLayerHit = PocLibraryHit | PocPlaybookHit | PocNucleiHit

/** What one search returned. */
export interface PocSearchResult {
  /** The hits, library fingerprint hits first, then library text hits, then the playbook corpus, then the nuclei index. */
  readonly results: readonly PocLayerHit[]
  /** Layers that produced no index at all, with the reason. */
  readonly skipped: readonly LayerNote[]
  /** Layers that were read but cut by a bound, or whose files could not all be read, with the reason. */
  readonly truncated: readonly LayerNote[]
}

/** What recording one POC record writes. */
export interface PocWrite {
  /** Bare host the record applies to. The ledger's POC table has no target column, so the host authorizes the call and is logged. */
  readonly target: string
  /** Engagement the record belongs to; absent for a record every engagement may reuse. */
  readonly engagementId?: string
  /** Short title of the record. */
  readonly title: string
  /** The record's own text. */
  readonly body: string
  /** What the record is. */
  readonly kind: PocKind
  /** Fingerprint the record is bound to. */
  readonly fingerprint: string
  /** Tags to record. */
  readonly tags?: readonly string[]
  /** Where the record came from. */
  readonly source?: string
  /** Grant that authorized this call; the record carries no grant column, so it is logged. */
  readonly grantId?: string
}

/** What recording one use of a POC record writes. */
export interface PocUseWrite {
  /** POC the use is about. */
  readonly pocId: string
  /** Engagement the use belongs to. */
  readonly engagementId: string
  /** Bare host the use acted on. */
  readonly target: string
  /** How the use ended. */
  readonly outcome: PocUseOutcome
  /** Evidence ids the use rests on; at least one must be observed and active evidence of the same engagement. */
  readonly evIds: readonly string[]
  /** Free-text notes. */
  readonly notes?: string
  /** Grant that authorized this call. */
  readonly grantId?: string
}

/** One three-layer search request. */
export interface PocSearchInput {
  /** Fingerprint to match; the library matches it exactly and the corpus layers match it as text. */
  readonly fingerprint?: string
  /** Full-text query; the library runs it through FTS5 and the corpus layers match its terms as text. */
  readonly query?: string
  /** Kind to search in the library; the corpus layers have no kind and are searched whatever it is. */
  readonly kind?: PocKind
  /** Maximum number of hits the whole search returns. */
  readonly limit?: number
}
