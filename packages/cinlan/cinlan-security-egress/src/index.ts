/**
 * Host service behind the egress policy (`ctx.securityEgress`): the owner of
 * the invariant that traffic to a target must not leave from this machine's own
 * network connection unless the authorization scope permits it.
 *
 * The service registers no tool and no tool policy of its own. It registers one
 * gate on `ctx.securityBackend`, which the `security_exec` tool body consults
 * before it runs anything, so the decision is taken in the operation that
 * executes. A backend that is this machine is governed by the grant scope; a
 * backend on another host must be verified to leave from an address this
 * machine does not use, and anything that could not be read fails closed.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-egress
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import type { SubprocessHandle } from '@cinlan/clh-subprocess'
import type {} from '@cinlan/clh-subprocess'
import type { GrantScope } from '@cinlan/clh-cinlan-security-scope'
import type { SecurityExecGate, SecurityExecGateDecision, SecurityExecGateRequest } from '@cinlan/clh-cinlan-security-backend'
import type {} from '@cinlan/clh-cinlan-security-backend'
import { SecurityEgressError } from './errors.ts'
import { DEFAULT_PROBE_COMMAND, DNS_NAME_TOKEN, dnsProbeArgv, hashAddress, probeArgv, readAddress, readAnswers } from './probe.ts'
import type {
  DnsProbeCommand, EgressDnsStatus, EgressVerification, ProbeCommand, VerifyOptions,
} from './types.ts'

export type * from './types.ts'
export { SECURITY_EGRESS_ERROR_CODES, SecurityEgressError } from './errors.ts'
export type { SecurityEgressErrorCode } from './errors.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the egress invariant, of the per-backend verification, and of the gate the execution tool consults. */
    securityEgress: CinlanSecurityEgress
  }
}

/** Endpoints and limits this service applies to every verification. */
export interface Config {
  /** Endpoints that answer with the address the asking machine leaves from; empty means no backend can be verified. */
  readonly egressProbeUrls: readonly string[]
  /** Command that reads one machine's egress address; the endpoint is appended as its last argument. */
  readonly probeCommand: ProbeCommand
  /** Milliseconds a verification stays fresh. */
  readonly verifyTtlMs: number
  /** Milliseconds one probe may take. */
  readonly verifyTimeoutMs: number
  /** Milliseconds the subprocess provider may spend terminating a probe. */
  readonly graceMs: number
  /**
   * Command that proves a pool entry resolves names through the proxy; absent
   * leaves every entry unproved. The name it resolves must be one whose answer
   * discriminates — a name that resolves only on the proxy side, or whose
   * answers necessarily differ with and without the entry — because a name
   * that resolves the same way both ways proves nothing and is refused.
   */
  readonly egressDnsProbe?: DnsProbeCommand
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  egressProbeUrls?: string[]
  probeCommand?: { program: string; args?: string[] }
  verifyTtlMs?: number
  verifyTimeoutMs?: number
  graceMs?: number
  egressDnsProbe?: DnsProbeCommand
}

/** The grant scopes whose traffic may leave from this machine's own network connection. */
const HOST_DIRECT_SCOPES: ReadonlySet<GrantScope> = new Set(['lab', 'self-owned', 'loopback'] satisfies readonly GrantScope[])

/** Bytes one probe answer may hold; an address is a few dozen bytes, so the cap is a fixed invariant. */
const PROBE_OUTPUT_BYTES = 4096

/** A bare domain name: labels of letters, digits, and hyphens, with no scheme, port, path, or space. */
const DOMAIN = /^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

/** The cache key of one record: the backend alone, or the backend and one of its pool entries. */
function recordKey(backendId: string, entryId: string | undefined): string {
  return entryId === undefined ? backendId : backendId + '\u0000' + entryId
}

/** The gate identity the execution backend logs. */
const GATE = 'security-egress'

/** Describe one caught failure for a log line. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Why one configured probe fact is unusable, or undefined when it is usable.
 * @param config - the resolved configuration.
 * @returns the reason, or undefined.
 */
function configError(config: Config): string | undefined {
  if (config.probeCommand.program.length === 0) return 'probeCommand needs a non-empty program'
  for (const url of config.egressProbeUrls) {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch (error) {
      return `egressProbeUrls holds ${JSON.stringify(url)}, which is not a URL: ${describe(error)}`
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return `egressProbeUrls holds ${JSON.stringify(url)}, which is not an http or https endpoint`
    }
  }
  const dns = config.egressDnsProbe
  if (dns !== undefined) {
    if (!DOMAIN.test(dns.name)) {
      return `egressDnsProbe names ${JSON.stringify(dns.name)}, which is not a bare domain name`
    }
    if (dns.argv.length === 0 || dns.argv.some(word => word.length === 0)) {
      return 'egressDnsProbe needs a command whose words are non-empty'
    }
    if (!dns.argv.some(word => word.includes(DNS_NAME_TOKEN))) {
      return `egressDnsProbe states no ${DNS_NAME_TOKEN} placeholder, so the name it resolves would never reach the probe`
    }
  }
  return undefined
}

/** One machine's answers: every address it read, or the reason it read none. */
type ProbeOutcome =
  | { readonly ok: true; readonly addresses: readonly string[] }
  | { readonly ok: false; readonly detail: string }

/**
 * The Host half of the egress policy. One verification reads the addresses this
 * machine leaves from and the addresses one backend leaves from, compares them
 * while it holds them, and keeps only their hashes; the record is cached per
 * backend for `verifyTtlMs` and re-verified afterwards.
 */
export class CinlanSecurityEgress extends Service {
  /** The subprocess seam the host probe starts through and the backend registry the remote probe runs on. */
  static inject = ['subprocess', 'securityBackend']

  /** Schema for {@link Config}. */
  static Config = z.object({
    egressProbeUrls: z.array(z.string().required()).default([]),
    probeCommand: z.object({
      program: z.string().required(),
      args: z.array(z.string().required()).default([]),
    }).default({ program: DEFAULT_PROBE_COMMAND.program, args: [...DEFAULT_PROBE_COMMAND.args] }),
    verifyTtlMs: z.number().step(1).min(1).default(300_000),
    verifyTimeoutMs: z.number().step(1).min(1).default(15_000),
    graceMs: z.number().step(1).min(1).default(2000),
    // A union with `never` keeps an absent DNS probe absent, so a deployment that declares none proves nothing.
    egressDnsProbe: z.union([
      z.object({
        name: z.string().required(),
        argv: z.array(z.string().required()).required(),
      }),
      z.never(),
    ]),
  }) as z<ConfigInput, Config>

  /** Verification records by backend id; the cache lives on the instance so it unloads with the service. */
  private readonly records = new Map<string, EgressVerification>()
  /** Verifications in flight by backend id, so concurrent callers read one probe instead of starting several. */
  private readonly inFlight = new Map<string, Promise<EgressVerification>>()

  /**
   * @param ctx - Host context carrying the subprocess seam and the backend registry.
   * @param config - resolved endpoints, probe command, and limits.
   * @throws {SecurityEgressError} `SECURITY_EGRESS_INVALID_CONFIG` when a probe endpoint or the probe program is unusable.
   */
  constructor(ctx: Context, public readonly config: Config) {
    super(ctx, 'securityEgress')
    const invalid = configError(config)
    if (invalid !== undefined) {
      throw new SecurityEgressError('cinlan-security-egress: ' + invalid, 'SECURITY_EGRESS_INVALID_CONFIG')
    }
    const gate: SecurityExecGate = { name: GATE, authorize: request => this.authorize(request) }
    this.ctx.effect(() => this.ctx.securityBackend.registerGate(gate), 'securityEgress.gate')
  }

  /**
   * Verify one backend's egress, reusing a fresh record.
   *
   * With `proxyEntryId` the record describes that pool entry instead of the
   * backend: the entry's own address must differ from this machine's and from
   * the backend's, and the name of the DNS probe must resolve through the
   * entry. Records and in-flight verifications are kept per backend and entry.
   * @param backendId - the declared backend id.
   * @param options - `force` to verify again although a fresh record is cached, `signal` to stop probing, and
   * `proxyEntryId` to verify one pool entry.
   * @returns the verification record.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` when no registered backend has the id.
   */
  async verify(backendId: string, options: VerifyOptions = {}): Promise<EgressVerification> {
    const key = recordKey(backendId, options.proxyEntryId)
    const cached = this.records.get(key)
    if (options.force !== true && cached !== undefined
      && (cached.expiresAt === null || cached.expiresAt > Date.now())) return cached
    const pending = this.inFlight.get(key)
    if (pending !== undefined) return pending
    const started = this.verifyNow(backendId, options.proxyEntryId, options.signal ?? new AbortController().signal)
      .finally(() => { this.inFlight.delete(key) })
    this.inFlight.set(key, started)
    return started
  }

  /**
   * The verification the service holds for one backend, without probing.
   * @param backendId - the declared backend id.
   * @returns the cached record, or an `unknown` record when the backend was never verified.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` when no registered backend has the id.
   */
  async describe(backendId: string): Promise<EgressVerification> {
    const cached = this.records.get(backendId)
    if (cached !== undefined) return cached
    const view = await this.ctx.securityBackend.describe(backendId)
    return {
      backendId,
      mode: view.kind === 'local' ? 'host-direct' : 'backend-direct',
      status: view.kind === 'local' ? 'not-applicable' : 'unknown',
      hostHashes: [],
      backendHashes: [],
      checkedAt: null,
      expiresAt: null,
      detail: 'the backend has not been verified yet',
    }
  }

  /**
   * Drop one backend's cached verification and every pool entry's, so the next decision probes again.
   * @param backendId - the declared backend id.
   */
  invalidate(backendId: string): void {
    for (const [key, record] of this.records) {
      if (record.backendId === backendId) this.records.delete(key)
    }
    for (const key of this.inFlight.keys()) {
      if (key === backendId || key.startsWith(backendId + '\u0000')) this.inFlight.delete(key)
    }
  }

  /**
   * Decide whether one authorized command may run, as the gate the execution tool consults.
   *
   * A backend that is this machine is allowed only when the grant scope is
   * `lab`, `self-owned`, or `loopback`, or when the request carries `open: true`,
   * because no grant record binds that call. A backend on another host must be
   * `verified`; `mismatch`, `unknown`, and `need-config` are refused for
   * every action class, because an unreadable probe proves nothing. A call that
   * names a `tunnelBackendId` runs on this machine but leaves through that
   * backend, so the grant scope does not govern it: the tunnel's own backend
   * must be `verified`, and every other status is refused the same way.
   * A call that names a `proxyEntryId` leaves through that pool entry, so
   * the grant scope does not govern it: the entry must be `verified` — its
   * address differs from this machine's and from the backend's own — and its
   * name resolution must be proved to happen through the entry.
   * @param request - the authorized call, the backend it selected, the tunnel or pool entry it asks for, and the
   * command about to run.
   * @returns `allow`, or `deny` with the structured failure the tool body throws.
   */
  async authorize(request: SecurityExecGateRequest): Promise<SecurityExecGateDecision> {
    if (request.proxyEntryId !== undefined) return this.authorizeEntry(request, request.proxyEntryId)
    const tunnelBackendId = request.tunnelBackendId
    const record = await this.verify(tunnelBackendId ?? request.backendId, { signal: request.signal })
    this.ctx.logger.info(
      'cinlan-security-egress: backend="%s" action=%s target="%s" grant="%s" mode=%s status=%s host=%s backend=%s',
      request.backendId, request.action, request.target, request.grantId,
      tunnelBackendId === undefined ? record.mode : 'host-tunnel', record.status,
      record.hostHashes.join(',') || '-', record.backendHashes.join(',') || '-',
    )
    if (tunnelBackendId !== undefined) return this.tunnelDecision(tunnelBackendId, record)
    if (record.mode === 'host-direct') {
      if (request.open === true || HOST_DIRECT_SCOPES.has(request.scope)) return { kind: 'allow' }
      return {
        kind: 'deny',
        error: new SecurityEgressError(
          `Tool "security_exec" cannot run on backend "${request.backendId}" against "${request.target}": that `
          + 'backend is this machine, so the traffic would leave from the network connection of this machine, which is '
          + 'allowed only when the authorization scope is lab, self-owned, or loopback, and grant '
          + `"${request.grantId}" has scope "${request.scope}". Specify a backend that runs on another host whose `
          + 'network identity has been verified, or ask the user for a grant whose scope permits it.',
          'SECURITY_EGRESS_HOST_DIRECT_DENIED',
        ),
      }
    }
    switch (record.status) {
      case 'verified':
        return { kind: 'allow' }
      case 'mismatch':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot run on backend "${request.backendId}" against "${request.target}": the `
            + 'backend leaves from an address this machine also uses, so the traffic may leave from the network '
            + 'connection of this machine. Do not retry; ask the user to check the network route of that backend.',
            'SECURITY_EGRESS_MISMATCH',
          ),
        }
      case 'need-config':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot run on backend "${request.backendId}" against "${request.target}": no `
            + 'egress probe endpoint is configured, so the network identity of that backend cannot be verified. '
            + 'Do not retry; ask the user to configure the egress probe endpoints.',
            'SECURITY_EGRESS_NEED_CONFIG',
          ),
        }
      default:
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot run on backend "${request.backendId}" against "${request.target}": the `
            + `network identity of that backend could not be read (${record.detail}). Do not retry; ask the user to `
            + 'check the egress probe endpoints and the route of that backend.',
            'SECURITY_EGRESS_UNVERIFIED',
          ),
        }
    }
  }

  /**
   * Decide one call whose traffic leaves through one pool entry of its backend.
   *
   * The traffic leaves from the proxy, not from this machine, so the grant
   * scope does not govern it: the entry must be `verified` and its name
   * resolution must be `remote`. Every other status and every other DNS
   * outcome is refused, because an unreadable probe proves nothing.
   * @param request - the authorized call and the command about to run.
   * @param entryId - the pool entry the call leaves through, named in every refusal.
   * @returns `allow`, or `deny` with the structured failure the tool body throws.
   */
  private async authorizeEntry(
    request: SecurityExecGateRequest, entryId: string,
  ): Promise<SecurityExecGateDecision> {
    const record = await this.verify(request.backendId, { signal: request.signal, proxyEntryId: entryId })
    this.ctx.logger.info(
      'cinlan-security-egress: backend="%s" entry="%s" action=%s target="%s" grant="%s" mode=%s status=%s dns=%s host=%s backend=%s proxy=%s',
      request.backendId, entryId, request.action, request.target, request.grantId, record.mode, record.status,
      record.dns ?? '-', record.hostHashes.join(',') || '-', record.backendHashes.join(',') || '-',
      record.proxyHashes?.join(',') || '-',
    )
    const where = `Tool "security_exec" cannot run on backend "${request.backendId}" through pool entry "${entryId}" against "${request.target}": `
    switch (record.status) {
      case 'verified':
        if (record.dns === 'remote') return { kind: 'allow' }
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            where + (record.dns === 'not-configured'
              ? 'no DNS probe is configured, so nothing proves that the target name is resolved through that entry. '
              : record.dns === 'local'
                ? 'the name of the DNS probe resolved the same way with and without that entry, so nothing proves the target name is resolved through it. '
                : `the DNS read through that entry could not be read (${record.detail}). `)
            + 'Do not retry; ask the user to configure the egress DNS probe and to check that the entry resolves names remotely.',
            'SECURITY_EGRESS_DNS_NOT_REMOTE',
          ),
        }
      case 'mismatch':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            where + `${record.detail}, so the traffic may leave from a network connection this deployment does not intend. `
            + 'Do not retry; ask the user to check the route of that pool entry.',
            'SECURITY_EGRESS_MISMATCH',
          ),
        }
      case 'need-config':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            where + 'no egress probe endpoint is configured, so the network identity of that entry cannot be verified. '
            + 'Do not retry; ask the user to configure the egress probe endpoints.',
            'SECURITY_EGRESS_NEED_CONFIG',
          ),
        }
      default:
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            where + `the network identity of that entry could not be read (${record.detail}). Do not retry; ask the user `
            + 'to check the egress probe endpoints and the route of that entry.',
            'SECURITY_EGRESS_UNVERIFIED',
          ),
        }
    }
  }

  /**
   * Decide one call whose traffic leaves through a dynamic-forward tunnel.
   *
   * The command runs on this machine, so the grant scope does not govern it:
   * what decides is whether the host the tunnel reaches leaves from addresses
   * this machine does not use. A record that is not `verified` — including
   * the `not-applicable` record of a backend that is this machine, which has
   * no tunnel — is refused, because an unreadable probe proves nothing.
   * @param tunnelBackendId - the backend the tunnel reaches, named in every refusal.
   * @param record - that backend's verification.
   * @returns `allow`, or `deny` with the structured failure the tool body throws.
   */
  private tunnelDecision(
    tunnelBackendId: string, record: EgressVerification,
  ): SecurityExecGateDecision {
    switch (record.status) {
      case 'verified':
        return { kind: 'allow' }
      case 'mismatch':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot tunnel through backend "${tunnelBackendId}": the backend leaves from an `
            + 'address this machine also uses, so the traffic may leave from the network connection of this machine. '
            + 'Do not retry; ask the user to check the network route of that backend.',
            'SECURITY_EGRESS_MISMATCH',
          ),
        }
      case 'need-config':
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot tunnel through backend "${tunnelBackendId}": no egress probe endpoint is `
            + 'configured, so the network identity of that backend cannot be verified. Do not retry; ask the user to '
            + 'configure the egress probe endpoints.',
            'SECURITY_EGRESS_NEED_CONFIG',
          ),
        }
      default:
        return {
          kind: 'deny',
          error: new SecurityEgressError(
            `Tool "security_exec" cannot tunnel through backend "${tunnelBackendId}": the network identity of that `
            + `backend could not be read (${record.detail}). Do not retry; ask the user to check the egress probe `
            + 'endpoints and the route of that backend.',
            'SECURITY_EGRESS_UNVERIFIED',
          ),
        }
    }
  }

  /** Probe the machines, compare the addresses while they are held, and cache the hashed record. */
  private async verifyNow(
    backendId: string, entryId: string | undefined, signal: AbortSignal,
  ): Promise<EgressVerification> {
    const view = await this.ctx.securityBackend.describe(backendId)
    const checkedAt = Date.now()
    const expiresAt = checkedAt + this.config.verifyTtlMs
    const record: EgressVerification = entryId !== undefined
      ? await this.verifyEntry(backendId, entryId, checkedAt, expiresAt, signal)
      : view.kind === 'local'
        ? {
          backendId, mode: 'host-direct', status: 'not-applicable', hostHashes: [], backendHashes: [],
          checkedAt, expiresAt, detail: 'the backend is this machine, so the grant scope governs its egress',
        }
        : await this.verifyBackend(backendId, checkedAt, expiresAt, signal)
    this.records.set(recordKey(backendId, entryId), record)
    this.ctx.logger.info(
      'cinlan-security-egress: verified backend="%s" entry="%s" mode=%s status=%s dns=%s host=%s backend=%s proxy=%s',
      backendId, entryId ?? '-', record.mode, record.status, record.dns ?? '-',
      record.hostHashes.join(',') || '-', record.backendHashes.join(',') || '-', record.proxyHashes?.join(',') || '-',
    )
    return record
  }

  /** Verify one backend on another host: both machines answer every endpoint, then the addresses are compared. */
  private async verifyBackend(
    backendId: string, checkedAt: number, expiresAt: number, signal: AbortSignal,
  ): Promise<EgressVerification> {
    const urls = this.config.egressProbeUrls
    const base = { backendId, mode: 'backend-direct', checkedAt, expiresAt } as const
    if (urls.length === 0) {
      return {
        ...base, status: 'need-config', hostHashes: [], backendHashes: [],
        detail: 'no egress probe endpoint is configured',
      }
    }
    const [host, backend] = await Promise.all([
      this.readAll(urls, url => this.probeHost(url, signal)),
      this.readAll(urls, url => this.probeBackend(backendId, url, signal)),
    ])
    if (!host.ok) return { ...base, status: 'unknown', hostHashes: [], backendHashes: [], detail: host.detail }
    if (!backend.ok) {
      return {
        ...base, status: 'unknown', hostHashes: host.addresses.map(hashAddress), backendHashes: [],
        detail: backend.detail,
      }
    }
    const shared = backend.addresses.some(address => host.addresses.includes(address))
    return {
      ...base,
      status: shared ? 'mismatch' : 'verified',
      hostHashes: host.addresses.map(hashAddress),
      backendHashes: backend.addresses.map(hashAddress),
      detail: shared
        ? 'the backend leaves from an address this machine also uses'
        : 'the backend leaves from addresses this machine does not use',
    }
  }

  /**
   * Verify one pool entry of one backend: this machine's addresses, the
   * backend's own addresses, and the addresses the entry leaves from.
   *
   * An entry that leaves from an address this machine uses, or from the
   * address the backend itself leaves from, is a `mismatch`; an entry whose
   * address could not be read is `unknown`; only an entry that differs from
   * both is `verified`, and only then is the DNS read worth making.
   * @param backendId - the declared backend id.
   * @param entryId - the pool entry the calls leave through.
   * @param checkedAt - epoch milliseconds of this verification.
   * @param expiresAt - epoch milliseconds after which the record is re-verified.
   * @param signal - the caller's cancellation.
   * @returns the verification record of that entry.
   */
  private async verifyEntry(
    backendId: string, entryId: string, checkedAt: number, expiresAt: number, signal: AbortSignal,
  ): Promise<EgressVerification> {
    const urls = this.config.egressProbeUrls
    const base = { backendId, entryId, mode: 'backend-proxy', checkedAt, expiresAt } as const
    if (urls.length === 0) {
      return {
        ...base, status: 'need-config', hostHashes: [], backendHashes: [], proxyHashes: [], dns: 'not-configured',
        detail: 'no egress probe endpoint is configured',
      }
    }
    // A backend admits a bounded number of commands at once, so its own reads follow each other.
    const [host, reads] = await Promise.all([
      this.readAll(urls, url => this.probeHost(url, signal)),
      (async () => {
        const backend = await this.readAll(urls, url => this.probeBackend(backendId, url, signal))
        const proxy = await this.readAll(urls, url => this.probeBackend(backendId, url, signal, entryId))
        return { backend, proxy }
      })(),
    ])
    if (!host.ok) {
      return {
        ...base, status: 'unknown', hostHashes: [], backendHashes: [], proxyHashes: [], dns: 'unknown',
        detail: host.detail,
      }
    }
    if (!reads.backend.ok) {
      return {
        ...base, status: 'unknown', hostHashes: host.addresses.map(hashAddress), backendHashes: [],
        proxyHashes: [], dns: 'unknown', detail: reads.backend.detail,
      }
    }
    if (!reads.proxy.ok) {
      return {
        ...base, status: 'unknown', hostHashes: host.addresses.map(hashAddress),
        backendHashes: reads.backend.addresses.map(hashAddress), proxyHashes: [], dns: 'unknown',
        detail: reads.proxy.detail,
      }
    }
    const hostAddresses = host.addresses
    const backendAddresses = reads.backend.addresses
    const proxyAddresses = reads.proxy.addresses
    const fromHost = proxyAddresses.some(address => hostAddresses.includes(address))
    const fromBackend = proxyAddresses.some(address => backendAddresses.includes(address))
    const shared = fromHost || fromBackend
    return {
      ...base,
      status: shared ? 'mismatch' : 'verified',
      hostHashes: hostAddresses.map(hashAddress),
      backendHashes: backendAddresses.map(hashAddress),
      proxyHashes: proxyAddresses.map(hashAddress),
      dns: shared ? 'unknown' : await this.readDns(backendId, entryId, signal),
      detail: fromHost
        ? 'the pool entry leaves from an address this machine also uses'
        : fromBackend
          ? 'the pool entry leaves from the address the backend itself leaves from'
          : 'the pool entry leaves from addresses neither this machine nor the backend uses',
    }
  }

  /**
   * Read where one name resolves with and without a pool entry.
   *
   * A name that resolves the same way both ways proves nothing about where it
   * was resolved, so it is reported as `local` and refused; a read through
   * the entry that answers while the backend's own read does not is `remote`.
   * @param backendId - the declared backend id.
   * @param entryId - the pool entry the calls leave through.
   * @param signal - the caller's cancellation.
   * @returns what the two reads proved.
   */
  private async readDns(backendId: string, entryId: string, signal: AbortSignal): Promise<EgressDnsStatus> {
    const probe = this.config.egressDnsProbe
    if (probe === undefined) return 'not-configured'
    const argv = dnsProbeArgv(probe)
    const through = await this.probeAnswers(backendId, argv, signal, entryId)
    if (through === undefined || through.length === 0) return 'unknown'
    const direct = await this.probeAnswers(backendId, argv, signal)
    if (direct !== undefined && direct.join('\n') === through.join('\n')) return 'local'
    return 'remote'
  }

  /** Run one DNS probe on one backend and read its answers; an unreadable probe is not an answer. */
  private async probeAnswers(
    backendId: string, argv: readonly string[], signal: AbortSignal, entryId?: string,
  ): Promise<string[] | undefined> {
    try {
      const result = await this.ctx.securityBackend.run(backendId, {
        argv,
        timeoutMs: this.config.verifyTimeoutMs,
        signal,
        ...entryId === undefined ? {} : { proxyEntryId: entryId },
      })
      if (result.exitCode !== 0) return undefined
      return readAnswers(result.stdout)
    } catch (error) {
      this.ctx.logger.warn(
        'cinlan-security-egress: the DNS probe on backend "%s" did not answer: %s', backendId, describe(error),
      )
      return undefined
    }
  }

  /** Ask one machine for every configured endpoint; one unreadable answer makes the whole read unreadable. */
  private async readAll(urls: readonly string[], probe: (url: string) => Promise<string | undefined>): Promise<ProbeOutcome> {
    const addresses: string[] = []
    for (const url of urls) {
      const address = await probe(url)
      if (address === undefined) return { ok: false, detail: 'a probe endpoint did not answer with an address' }
      addresses.push(address)
    }
    return { ok: true, addresses }
  }

  /** Read the address this machine leaves from, through the subprocess seam. */
  private async probeHost(url: string, signal: AbortSignal): Promise<string | undefined> {
    const argv = probeArgv(this.config.probeCommand, url)
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(this.config.verifyTimeoutMs)])
    let handle: SubprocessHandle
    try {
      const executable = await this.ctx.subprocess.resolveExecutable(argv[0] ?? '', undefined, deadline)
      handle = this.ctx.subprocess.spawn({
        argv: [executable, ...argv.slice(1)],
        cwd: process.cwd(),
        stdio: { stdin: 'ignore', stdout: { maxBytes: PROBE_OUTPUT_BYTES }, stderr: { maxBytes: PROBE_OUTPUT_BYTES } },
        graceMs: this.config.graceMs,
        signal: deadline,
      })
    } catch (error) {
      this.ctx.logger.warn('cinlan-security-egress: the host probe could not start: %s', describe(error))
      return undefined
    }
    try {
      const outcome = await handle.done
      if (outcome.exitCode !== 0) return undefined
    } catch (error) {
      this.ctx.logger.warn('cinlan-security-egress: the host probe did not finish: %s', describe(error))
      return undefined
    }
    return readAddress(handle.collected.stdout?.readFrom(0).text ?? '')
  }

  /** Read the address one backend leaves from, through a pool entry when one is named. */
  private async probeBackend(
    backendId: string, url: string, signal: AbortSignal, entryId?: string,
  ): Promise<string | undefined> {
    try {
      const result = await this.ctx.securityBackend.run(backendId, {
        argv: probeArgv(this.config.probeCommand, url),
        timeoutMs: this.config.verifyTimeoutMs,
        signal,
        ...entryId === undefined ? {} : { proxyEntryId: entryId },
      })
      if (result.exitCode !== 0) return undefined
      return readAddress(result.stdout)
    } catch (error) {
      this.ctx.logger.warn(
        'cinlan-security-egress: the probe on backend "%s" did not answer: %s', backendId, describe(error),
      )
      return undefined
    }
  }
}

export default CinlanSecurityEgress
