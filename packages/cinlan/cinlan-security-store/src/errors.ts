/**
 * Failures of the security ledger store. Every expected failure is a
 * {@link SecurityStoreError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-store/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityStoreError} code:
 * - `SECURITY_STORE_INVALID` — a request names something the store cannot act on.
 * - `SECURITY_STORE_ENGAGEMENT_UNKNOWN` — the engagement a request names does not exist.
 * - `SECURITY_STORE_ENGAGEMENT_EXISTS` — an engagement with the requested id already exists.
 * - `SECURITY_STORE_CURSOR_INVALID` — a continuation cursor is unreadable, belongs to another listing, or points past the end.
 * - `SECURITY_STORE_SCHEMA` — the database is not this store's, is newer than this build, or lacks its tables.
 * - `SECURITY_STORE_LOCKED` — another process holds the database past the busy timeout.
 * - `SECURITY_STORE_UNKNOWN_OUTCOME` — a transaction could not be committed or rolled back, so its writes may or may not have landed.
 * - `SECURITY_STORE_CORRUPT` — a stored row or JSON column does not hold the value its table declares.
 * - `SECURITY_STORE_CLOSED` — the service was unloaded while its database was opening.
 * - `SECURITY_STORE_EVIDENCE_INVALID` — an evidence request breaks a ledger invariant, such as an unverified `observed` row.
 * - `SECURITY_STORE_EVIDENCE_UNKNOWN` — the evidence a request names is not in the ledger.
 * - `SECURITY_STORE_EVIDENCE_CONFLICT` — another engagement or target already holds the id the request's content hashes to.
 * - `SECURITY_STORE_EVIDENCE_INTEGRITY` — a stored evidence row no longer hashes to its own id.
 * - `SECURITY_STORE_RESIDUAL_INVALID` — a residual-unknown request names an unusable state or an illegal transition.
 * - `SECURITY_STORE_RESIDUAL_UNKNOWN` — the residual unknown a request names is not in the ledger.
 * - `SECURITY_STORE_SCORE_POINT_INVALID` — a score-point definition is unusable.
 * - `SECURITY_STORE_SCORE_HIT_INVALID` — a score hit breaks a ledger invariant, such as citing no observed active evidence.
 * - `SECURITY_STORE_HUMAN_SCORE_INVALID` — a human score carries an unusable stage value, deduction, or total.
 * - `SECURITY_STORE_POC_INVALID` — a POC request breaks a ledger invariant, such as an empty fingerprint or an oversized body.
 * - `SECURITY_STORE_POC_UNKNOWN` — the POC a request names is not in the ledger.
 * - `SECURITY_STORE_POC_USE_INVALID` — a backfill breaks a ledger invariant, such as citing no observed active evidence.
 * - `SECURITY_STORE_POC_FTS_UNAVAILABLE` — the SQLite build behind this runtime cannot create the FTS5 index of the POC tables.
 */
export const SECURITY_STORE_ERROR_CODES = [
  'SECURITY_STORE_INVALID',
  'SECURITY_STORE_ENGAGEMENT_UNKNOWN',
  'SECURITY_STORE_ENGAGEMENT_EXISTS',
  'SECURITY_STORE_CURSOR_INVALID',
  'SECURITY_STORE_SCHEMA',
  'SECURITY_STORE_LOCKED',
  'SECURITY_STORE_UNKNOWN_OUTCOME',
  'SECURITY_STORE_CORRUPT',
  'SECURITY_STORE_CLOSED',
  'SECURITY_STORE_EVIDENCE_INVALID',
  'SECURITY_STORE_EVIDENCE_UNKNOWN',
  'SECURITY_STORE_EVIDENCE_CONFLICT',
  'SECURITY_STORE_EVIDENCE_INTEGRITY',
  'SECURITY_STORE_RESIDUAL_INVALID',
  'SECURITY_STORE_RESIDUAL_UNKNOWN',
  'SECURITY_STORE_SCORE_POINT_INVALID',
  'SECURITY_STORE_SCORE_HIT_INVALID',
  'SECURITY_STORE_HUMAN_SCORE_INVALID',
  'SECURITY_STORE_POC_INVALID',
  'SECURITY_STORE_POC_UNKNOWN',
  'SECURITY_STORE_POC_USE_INVALID',
  'SECURITY_STORE_POC_FTS_UNAVAILABLE',
] as const

/** One code from {@link SECURITY_STORE_ERROR_CODES}. */
export type SecurityStoreErrorCode = typeof SECURITY_STORE_ERROR_CODES[number]

/** A store failure carrying a stable {@link SecurityStoreErrorCode}. */
export class SecurityStoreError extends HarnessError {
  override readonly code: SecurityStoreErrorCode

  /**
   * @param message - what the caller must change, in task terms.
   * @param code - the failure class consumers route on.
   * @param options - standard `cause` chaining; the driver's own failure stays there.
   */
  constructor(message: string, code: SecurityStoreErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'SecurityStoreError'
    this.code = code
  }
}
