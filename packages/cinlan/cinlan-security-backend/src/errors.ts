/**
 * Failures of the security execution backends. Every expected failure is a
 * {@link SecurityBackendError} carrying one stable code, so a caller routes on
 * the code and never on the message.
 * @module @cinlan/clh-cinlan-security-backend/src/errors
 */

import { HarnessError } from '@cinlan/clh-error'

/**
 * Every {@link SecurityBackendError} code:
 * - `SECURITY_BACKEND_INVALID` — a declaration or a run request names something the service cannot act on.
 * - `SECURITY_BACKEND_ALREADY_REGISTERED` — a backend id is declared twice.
 * - `SECURITY_BACKEND_UNKNOWN` — no registered backend has the requested id.
 * - `SECURITY_BACKEND_BUSY` — the backend already runs as many commands as it admits; the call is retryable.
 * - `SECURITY_BACKEND_TIMEOUT` — the command did not finish inside its budget and was terminated.
 * - `SECURITY_BACKEND_ABORTED` — the caller cancelled the command.
 * - `SECURITY_BACKEND_SPAWN_FAILED` — the program could not be started, or the process provider failed.
 * - `SECURITY_BACKEND_UNREACHABLE` — the ssh host of a single-hop backend could not be reached.
 * - `SECURITY_BACKEND_HOST_KEY_UNKNOWN` — the ssh host key of a single-hop backend is unrecorded and its policy refuses it.
 * - `SECURITY_BACKEND_HOST_KEY_CHANGED` — the ssh host key of a single-hop backend differs from the recorded one.
 * - `SECURITY_BACKEND_HOP_UNREACHABLE` — one host of a multi-hop chain could not be reached.
 * - `SECURITY_BACKEND_HOP_UNTRUSTED` — one host of a chain offered a key the policy, the record, or the pin refuses.
 * - `SECURITY_BACKEND_NESTED_UNSUPPORTED` — the nested chain could not prove that the jump host's shell parses its command.
 * - `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` — the file channel does not exist for this backend or chain.
 * - `SECURITY_BACKEND_FILE_TOO_LARGE` — the file exceeds the service's per-transfer byte limit.
 * - `SECURITY_BACKEND_FILE_TRANSFER_FAILED` — scp did not complete the transfer.
 * - `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED` — the helper channel cannot carry the declared connection policy.
 * - `SECURITY_BACKEND_HELPER_UNAVAILABLE` — no helper answered on the final host.
 * - `SECURITY_BACKEND_HELPER_MISMATCH` — the helper answered with a digest or a launch kind the declaration does not name.
 * - `SECURITY_BACKEND_SANDBOX_DENIED` — the remote sandbox denied the command, or its confinement runner failed to start it.
 * - `SECURITY_BACKEND_TUNNEL_FAILED` — a dynamic-forward tunnel never accepted connections on its local port, or its
 *   ssh client exited first.
 */
export const SECURITY_BACKEND_ERROR_CODES = [
  'SECURITY_BACKEND_INVALID',
  'SECURITY_BACKEND_ALREADY_REGISTERED',
  'SECURITY_BACKEND_UNKNOWN',
  'SECURITY_BACKEND_BUSY',
  'SECURITY_BACKEND_TIMEOUT',
  'SECURITY_BACKEND_ABORTED',
  'SECURITY_BACKEND_SPAWN_FAILED',
  'SECURITY_BACKEND_UNREACHABLE',
  'SECURITY_BACKEND_HOST_KEY_UNKNOWN',
  'SECURITY_BACKEND_HOST_KEY_CHANGED',
  'SECURITY_BACKEND_HOP_UNREACHABLE',
  'SECURITY_BACKEND_HOP_UNTRUSTED',
  'SECURITY_BACKEND_NESTED_UNSUPPORTED',
  'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
  'SECURITY_BACKEND_FILE_TOO_LARGE',
  'SECURITY_BACKEND_FILE_TRANSFER_FAILED',
  'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED',
  'SECURITY_BACKEND_HELPER_UNAVAILABLE',
  'SECURITY_BACKEND_HELPER_MISMATCH',
  'SECURITY_BACKEND_SANDBOX_DENIED',
  'SECURITY_BACKEND_TUNNEL_FAILED',
] as const

/** One code from {@link SECURITY_BACKEND_ERROR_CODES}. */
export type SecurityBackendErrorCode = typeof SECURITY_BACKEND_ERROR_CODES[number]

/** A backend failure carrying a stable {@link SecurityBackendErrorCode}. */
export class SecurityBackendError extends HarnessError {
  override readonly code: SecurityBackendErrorCode

  /**
   * @param message - names the backend and the safe next step.
   * @param code - the failure class consumers route on.
   * @param options - standard `cause` chaining; the provider's own failure stays there.
   */
  constructor(message: string, code: SecurityBackendErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'SecurityBackendError'
    this.code = code
  }
}
