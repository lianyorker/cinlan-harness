/**
 * Types of the egress policy: how one backend's traffic is classified, the
 * verification record the service caches per backend, and the stable codes a
 * refusal carries. Everything here is JSON-serializable by construction and
 * never holds an address in plain text.
 * @module @cinlan/clh-cinlan-security-egress/src/types
 */

/**
 * How one call's traffic leaves. `host-direct` is a backend that is this
 * machine, whose traffic leaves from this machine's own connection and is
 * governed by the grant scope; `backend-direct` is a backend on another host,
 * whose own network identity must be verified to differ from this machine's;
 * `host-tunnel` is a command that runs on this machine while its traffic
 * leaves through a dynamic-forward tunnel to a backend on another host, whose
 * own network identity must be verified; `backend-proxy` is a command that
 * runs on a backend and leaves through one entry of that backend's proxy pool,
 * whose address must differ from this machine's and from the backend's own. A
 * cached record describes one backend and therefore never carries
 * `host-tunnel`; the mode names the call a decision was taken for.
 */
export type EgressMode = 'host-direct' | 'backend-direct' | 'host-tunnel' | 'backend-proxy'

/**
 * What the remote-DNS read proved for one pool entry.
 * - `remote` — the name resolved through the entry and not the way the backend resolves it directly.
 * - `local` — the name resolved the same way with and without the entry, so nothing proves it resolved remotely.
 * - `unknown` — the read through the entry could not be read.
 * - `not-configured` — the deployment declares no DNS probe.
 */
export type EgressDnsStatus = 'remote' | 'local' | 'unknown' | 'not-configured'

/**
 * What the service knows about one backend's egress.
 * - `verified` — the backend's egress addresses differ from every address this machine uses.
 * - `mismatch` — at least one backend egress address equals one of this machine's.
 * - `unknown` — a probe could not be read, so nothing is proved.
 * - `need-config` — no probe endpoint is configured, so nothing can be proved.
 * - `not-applicable` — the backend is this machine; the grant scope governs it.
 */
export type EgressStatus = 'verified' | 'mismatch' | 'unknown' | 'need-config' | 'not-applicable'

/** The probe command a deployment runs on a machine to learn the address its traffic leaves from. */
export interface ProbeCommand {
  /** Program name or path; the active subprocess provider resolves it. */
  readonly program: string
  /** Arguments before the endpoint, which the service appends as the last argument. */
  readonly args: readonly string[]
}

/** The command a deployment runs to learn where one name resolves. */
export interface DnsProbeCommand {
  /** The name the probe resolves; it is the deployment's own canary, never a target. */
  readonly name: string
  /** Program and arguments; the literal word `{name}` is replaced by `name`. */
  readonly argv: readonly string[]
}

/** One backend's verification as the service caches and reports it. */
export interface EgressVerification {
  /** Id of the backend this record describes. */
  readonly backendId: string
  /** How the backend's traffic leaves. */
  readonly mode: EgressMode
  /** What the last verification proved. */
  readonly status: EgressStatus
  /** Hashes of the addresses this machine leaves from; empty when they were not read. */
  readonly hostHashes: readonly string[]
  /** Hashes of the addresses the backend leaves from; empty when they were not read. */
  readonly backendHashes: readonly string[]
  /** Id of the pool entry this record describes; absent for a record about the backend itself. */
  readonly entryId?: string
  /** Hashes of the addresses the pool entry leaves from; absent unless the record describes one entry. */
  readonly proxyHashes?: readonly string[]
  /** What the remote-DNS read proved; absent unless the record describes one entry. */
  readonly dns?: EgressDnsStatus
  /** Epoch milliseconds of the verification, or null when the backend was never verified. */
  readonly checkedAt: number | null
  /** Epoch milliseconds after which the record is re-verified, or null when it never expires. */
  readonly expiresAt: number | null
  /** One short sentence naming why the status is what it is; it never contains an address. */
  readonly detail: string
}

/** Options of one verification. */
export interface VerifyOptions {
  /** Verify again even when a fresh record is cached. */
  readonly force?: boolean
  /** Caller cancellation; probing stops when it fires. */
  readonly signal?: AbortSignal
  /** Verify the backend's egress through this pool entry instead of the backend itself. */
  readonly proxyEntryId?: string
}
