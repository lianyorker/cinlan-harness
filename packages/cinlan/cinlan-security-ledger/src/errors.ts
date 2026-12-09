/**
 * Failures of the security ledger. Every expected failure is a
 * {@link SecurityLedgerError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-ledger/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityLedgerError} code:
 * - `SECURITY_LEDGER_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_LEDGER_NOT_GUARDED` — the guard registry holds no declaration for a guarded tool, so nothing can authorize it.
 */
export const SECURITY_LEDGER_ERROR_CODES = [
  'SECURITY_LEDGER_INVALID_ARGS',
  'SECURITY_LEDGER_NOT_GUARDED',
] as const

/** One code from {@link SECURITY_LEDGER_ERROR_CODES}. */
export type SecurityLedgerErrorCode = typeof SECURITY_LEDGER_ERROR_CODES[number]

/** A ledger failure carrying a stable {@link SecurityLedgerErrorCode}. */
export class SecurityLedgerError extends HarnessError {
  override readonly code: SecurityLedgerErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the failure class consumers route on.
   */
  constructor(message: string, code: SecurityLedgerErrorCode) {
    super(message, code)
    this.name = 'SecurityLedgerError'
    this.code = code
  }
}
