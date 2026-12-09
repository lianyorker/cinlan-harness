/**
 * Failures of the egress policy. Every expected failure is a
 * {@link SecurityEgressError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-egress/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityEgressError} code:
 * - `SECURITY_EGRESS_INVALID_CONFIG` — a configured probe endpoint or probe command is unusable.
 * - `SECURITY_EGRESS_HOST_DIRECT_DENIED` — the backend is this machine and the grant scope does not permit this machine's egress.
 * - `SECURITY_EGRESS_NEED_CONFIG` — no probe endpoint is configured, so a backend on another host cannot be verified.
 * - `SECURITY_EGRESS_UNVERIFIED` — a probe could not be read, so the backend's egress is unknown and the call fails closed.
 * - `SECURITY_EGRESS_MISMATCH` — the backend leaves from an address this machine also uses.
 * - `SECURITY_EGRESS_DNS_NOT_REMOTE` — a pool entry's name resolution was not proved to happen through the proxy.
 */
export const SECURITY_EGRESS_ERROR_CODES = [
  'SECURITY_EGRESS_INVALID_CONFIG',
  'SECURITY_EGRESS_HOST_DIRECT_DENIED',
  'SECURITY_EGRESS_NEED_CONFIG',
  'SECURITY_EGRESS_UNVERIFIED',
  'SECURITY_EGRESS_MISMATCH',
  'SECURITY_EGRESS_DNS_NOT_REMOTE',
] as const

/** One code from {@link SECURITY_EGRESS_ERROR_CODES}. */
export type SecurityEgressErrorCode = typeof SECURITY_EGRESS_ERROR_CODES[number]

/** An egress refusal carrying a stable {@link SecurityEgressErrorCode}. */
export class SecurityEgressError extends HarnessError {
  override readonly code: SecurityEgressErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the refusal class consumers route on.
   */
  constructor(message: string, code: SecurityEgressErrorCode) {
    super(message, code)
    this.name = 'SecurityEgressError'
    this.code = code
  }
}
