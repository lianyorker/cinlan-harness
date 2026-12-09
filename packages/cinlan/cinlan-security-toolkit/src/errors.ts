/**
 * Failures of the security toolchain. Every expected failure is a
 * {@link SecurityToolkitError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-toolkit/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityToolkitError} code:
 * - `SECURITY_TOOLKIT_INVALID_CONFIG` — a declared tool is unusable or declared twice.
 * - `SECURITY_TOOL_NOT_DECLARED` — the command's program is not a tool this deployment declares.
 * - `SECURITY_TOOL_MISSING` — the declared tool is not installed on the selected backend.
 * - `SECURITY_TOOL_UNKNOWN` — whether the declared tool is installed on the selected backend could not be read.
 */
export const SECURITY_TOOLKIT_ERROR_CODES = [
  'SECURITY_TOOLKIT_INVALID_CONFIG',
  'SECURITY_TOOL_NOT_DECLARED',
  'SECURITY_TOOL_MISSING',
  'SECURITY_TOOL_UNKNOWN',
] as const

/** One code from {@link SECURITY_TOOLKIT_ERROR_CODES}. */
export type SecurityToolkitErrorCode = typeof SECURITY_TOOLKIT_ERROR_CODES[number]

/** A toolchain refusal carrying a stable {@link SecurityToolkitErrorCode}. */
export class SecurityToolkitError extends HarnessError {
  override readonly code: SecurityToolkitErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the refusal class consumers route on.
   */
  constructor(message: string, code: SecurityToolkitErrorCode) {
    super(message, code)
    this.name = 'SecurityToolkitError'
    this.code = code
  }
}
