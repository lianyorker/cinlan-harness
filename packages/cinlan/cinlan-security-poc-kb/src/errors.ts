/**
 * Failures of the POC knowledge base. Every expected failure is a
 * {@link SecurityPocKbError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityPocKbError} code:
 * - `SECURITY_POC_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_POC_NOT_GUARDED` — the guard registry holds no declaration for a guarded tool, so nothing can authorize it.
 * - `SECURITY_POC_FTS_UNAVAILABLE` — this runtime cannot create the FTS5 index the library search runs on.
 */
export const SECURITY_POC_KB_ERROR_CODES = [
  'SECURITY_POC_INVALID_ARGS',
  'SECURITY_POC_NOT_GUARDED',
  'SECURITY_POC_FTS_UNAVAILABLE',
] as const

/** One code from {@link SECURITY_POC_KB_ERROR_CODES}. */
export type SecurityPocKbErrorCode = typeof SECURITY_POC_KB_ERROR_CODES[number]

/** A POC knowledge-base failure carrying a stable {@link SecurityPocKbErrorCode}. */
export class SecurityPocKbError extends HarnessError {
  override readonly code: SecurityPocKbErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the failure class consumers route on.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: SecurityPocKbErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'SecurityPocKbError'
    this.code = code
  }
}
