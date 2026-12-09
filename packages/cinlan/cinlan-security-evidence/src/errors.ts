/**
 * Failures of the security evidence domain. Every expected failure is a
 * {@link SecurityEvidenceError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-evidence/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityEvidenceError} code:
 * - `SECURITY_EVIDENCE_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_EVIDENCE_TOO_LARGE` — a field or a supporting-id list exceeds the configured bound.
 * - `SECURITY_EVIDENCE_NOT_GUARDED` — the guard registry holds no declaration for a guarded tool, so nothing can authorize it.
 * - `SECURITY_EVIDENCE_REDACT_RULE_INVALID` — a deployment-declared redaction rule is not a usable regular expression or placeholder.
 */
export const SECURITY_EVIDENCE_ERROR_CODES = [
  'SECURITY_EVIDENCE_INVALID_ARGS',
  'SECURITY_EVIDENCE_TOO_LARGE',
  'SECURITY_EVIDENCE_NOT_GUARDED',
  'SECURITY_EVIDENCE_REDACT_RULE_INVALID',
] as const

/** One code from {@link SECURITY_EVIDENCE_ERROR_CODES}. */
export type SecurityEvidenceErrorCode = typeof SECURITY_EVIDENCE_ERROR_CODES[number]

/** An evidence failure carrying a stable {@link SecurityEvidenceErrorCode}. */
export class SecurityEvidenceError extends HarnessError {
  override readonly code: SecurityEvidenceErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the failure class consumers route on.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: SecurityEvidenceErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'SecurityEvidenceError'
    this.code = code
  }
}
