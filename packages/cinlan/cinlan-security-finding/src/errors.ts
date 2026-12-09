/**
 * Failures of the security finding domain. Every expected failure is a
 * {@link SecurityFindingError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-finding/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityFindingError} code:
 * - `SECURITY_FINDING_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_FINDING_NOT_GUARDED` — the guard registry holds no declaration for the tool, so nothing can authorize it.
 */
export const SECURITY_FINDING_ERROR_CODES = [
  'SECURITY_FINDING_INVALID_ARGS',
  'SECURITY_FINDING_NOT_GUARDED',
] as const

/** One code from {@link SECURITY_FINDING_ERROR_CODES}. */
export type SecurityFindingErrorCode = typeof SECURITY_FINDING_ERROR_CODES[number]

/** A finding failure carrying a stable {@link SecurityFindingErrorCode}. */
export class SecurityFindingError extends HarnessError {
  override readonly code: SecurityFindingErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the failure class consumers route on.
   */
  constructor(message: string, code: SecurityFindingErrorCode) {
    super(message, code)
    this.name = 'SecurityFindingError'
    this.code = code
  }
}
