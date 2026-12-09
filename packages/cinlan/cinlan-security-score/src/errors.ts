/**
 * Failures of the security score domain. Every expected failure is a
 * {@link SecurityScoreError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-score/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityScoreError} code:
 * - `SECURITY_SCORE_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_SCORE_CONFIG_INVALID` — a deployment-declared score point, stage weight, or deduction is unusable.
 * - `SECURITY_SCORE_RULE_UNKNOWN` — the rule code names no score point of this ledger.
 * - `SECURITY_SCORE_RULE_DISABLED` — the score point is turned off, so nothing can be recorded against it.
 * - `SECURITY_SCORE_TIER_UNKNOWN` — the points are not one of the score point's tiers.
 * - `SECURITY_SCORE_CONFIRM_MISSING` — the hit does not answer the acceptance wording its score point requires.
 * - `SECURITY_SCORE_BOARD_TOO_LARGE` — the board is larger than the configured bound, so it is refused instead of being cut.
 * - `SECURITY_SCORE_HUMAN_INVALID` — a human score stage or deduction is unusable.
 * - `SECURITY_SCORE_NOT_GUARDED` — the guard registry holds no declaration for a guarded tool, so nothing can authorize it.
 */
export const SECURITY_SCORE_ERROR_CODES = [
  'SECURITY_SCORE_INVALID_ARGS',
  'SECURITY_SCORE_CONFIG_INVALID',
  'SECURITY_SCORE_RULE_UNKNOWN',
  'SECURITY_SCORE_RULE_DISABLED',
  'SECURITY_SCORE_TIER_UNKNOWN',
  'SECURITY_SCORE_CONFIRM_MISSING',
  'SECURITY_SCORE_BOARD_TOO_LARGE',
  'SECURITY_SCORE_HUMAN_INVALID',
  'SECURITY_SCORE_NOT_GUARDED',
] as const

/** One code from {@link SECURITY_SCORE_ERROR_CODES}. */
export type SecurityScoreErrorCode = typeof SECURITY_SCORE_ERROR_CODES[number]

/** A score failure carrying a stable {@link SecurityScoreErrorCode}. */
export class SecurityScoreError extends HarnessError {
  override readonly code: SecurityScoreErrorCode

  /**
   * @param message - what the model or the deployment must change, in task terms.
   * @param code - the failure class consumers route on.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: SecurityScoreErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'SecurityScoreError'
    this.code = code
  }
}
