/**
 * Host service behind the security toolchain (`ctx.securityToolkit`): the owner
 * of the declarative tool manifest, of what each backend actually has installed,
 * and of the preflight report that folds connectivity, host key, egress
 * identity, toolchain, and resources into one status per backend.
 *
 * The service installs and repairs nothing: it reports. It registers no tool
 * and no tool policy of its own; it registers one gate on
 * `ctx.securityBackend`, which the `security_exec` tool body consults before
 * it runs anything, so the whitelist and the presence check are enforced in the
 * operation that executes.
 *
 * Under `open` authorization (`open: true` on a gate request, and the
 * `securityScope` service reporting `open` for the preflight) the manifest is
 * a declaration and not a whitelist: a program it does not declare may run, and
 * a declared tool that is missing on a backend does not block that backend.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-toolkit
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import type {
  BackendKind, BackendView, SecurityExecGate, SecurityExecGateDecision, SecurityExecGateRequest,
  SecurityExecProxyPolicy,
} from '@cinlan/clh-cinlan-security-backend'
import type {} from '@cinlan/clh-cinlan-security-backend'
import type {} from '@cinlan/clh-cinlan-security-egress'
import type {} from '@cinlan/clh-cinlan-security-scope'
import { SecurityToolkitError } from './errors.ts'
import { declarationError, probeCandidates, readVersion } from './probe.ts'
import type {
  BackendToolchain, PreflightCheck, PreflightCheckName, PreflightReport, PreflightStatus, ProbeOptions,
  ToolDeclaration, ToolFinding, ToolState,
} from './types.ts'

export type * from './types.ts'
export { SECURITY_TOOLKIT_ERROR_CODES, SecurityToolkitError } from './errors.ts'
export type { SecurityToolkitErrorCode } from './errors.ts'
export { LOCATOR_TOKEN } from './probe.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the declared security tools, of the per-backend toolchain findings, and of the preflight report. */
    securityToolkit: CinlanSecurityToolkit
  }
}

/** The tool manifest and the limits this service applies to every probe. */
export interface Config {
  /** Tools a command may run through the security execution tool; nothing is declared by default. */
  readonly tools: readonly ToolDeclaration[]
  /** Milliseconds a probe's findings stay fresh. */
  readonly probeTtlMs: number
  /** Milliseconds one probe command may take. */
  readonly probeTimeoutMs: number
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  tools?: ToolDeclaration[]
  probeTtlMs?: number
  probeTimeoutMs?: number
}

/** The gate identity the execution backend logs. */
const GATE = 'security-toolkit'

/** The tool name the execution tool's messages use. */
const TOOL = 'security_exec'

/** The preflight items, in the order a report lists them. */
const CHECKS: readonly PreflightCheckName[] = [
  'connectivity', 'host-key', 'jump-chain', 'hop-trust', 'egress', 'proxy-pool', 'toolchain', 'resources', 'helper',
]

/** How one probe command ended: it ran and exited, or it could not be read. */
type ProbeRun =
  | { readonly ran: true; readonly exitCode: number | null; readonly stdout: string }
  | { readonly ran: false; readonly code: string | undefined }

/** The stable code one caught failure carries, when it carries one. */
function failureCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  return 'code' in error && typeof error.code === 'string' ? error.code : undefined
}

/** Describe one caught failure for a log line. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The Host half of the security toolchain. Findings are cached per backend for
 * `probeTtlMs`; a tool installed after a probe is seen once the cache expires
 * or the backend is invalidated.
 */
export class CinlanSecurityToolkit extends Service {
  /** The backend registry the probes run on and the egress service the preflight reads. */
  static inject = ['securityBackend', 'securityEgress']

  /** Schema for {@link Config}. */
  static Config = z.object({
    tools: z.array(z.object({
      name: z.string().required(),
      probeArgv: z.array(z.string().required()).required(),
      // A union with `never` keeps an absent `versionArgv` absent, so a tool without a version command declares none.
      versionArgv: z.union([z.array(z.string().required()), z.never()]),
      // A union with `never` keeps an absent `proxyArgs` absent, so a tool without proxy arguments declares none.
      proxyArgs: z.union([z.array(z.string().required()), z.never()]),
      requiredFor: z.array(z.union(['recon', 'scan', 'exploit', 'lateral'])).default([]),
    })).default([]),
    probeTtlMs: z.number().step(1).min(1).default(600_000),
    probeTimeoutMs: z.number().step(1).min(1).default(15_000),
  }) as z<ConfigInput, Config>

  /** Findings by backend id; the cache lives on the instance so it unloads with the service. */
  private readonly chains = new Map<string, BackendToolchain>()
  /** Probes in flight by backend id, so concurrent callers share one probe instead of starting several. */
  private readonly inFlight = new Map<string, Promise<BackendToolchain>>()

  /**
   * @param ctx - Host context carrying the backend registry and the egress service.
   * @param config - the declared tools and the probe limits.
   * @throws {SecurityToolkitError} `SECURITY_TOOLKIT_INVALID_CONFIG` when a declaration is unusable or a name is declared twice.
   */
  constructor(ctx: Context, public readonly config: Config) {
    super(ctx, 'securityToolkit')
    const seen = new Set<string>()
    for (const tool of config.tools) {
      const invalid = declarationError(tool)
      if (invalid !== undefined) {
        throw new SecurityToolkitError('cinlan-security-toolkit: ' + invalid, 'SECURITY_TOOLKIT_INVALID_CONFIG')
      }
      if (seen.has(tool.name)) {
        throw new SecurityToolkitError(
          `cinlan-security-toolkit: tool "${tool.name}" is declared twice`, 'SECURITY_TOOLKIT_INVALID_CONFIG',
        )
      }
      seen.add(tool.name)
    }
    const gate: SecurityExecGate = { name: GATE, authorize: request => this.authorize(request) }
    this.ctx.effect(() => this.ctx.securityBackend.registerGate(gate), 'securityToolkit.gate')
    // The manifest also answers which declared tools accept proxy arguments, which the execution tool asks before
    // it opens a tunnel.
    const proxy: SecurityExecProxyPolicy = {
      name: GATE,
      proxyArgs: program => this.config.tools.find(tool => tool.name === program)?.proxyArgs,
    }
    this.ctx.effect(() => this.ctx.securityBackend.registerProxyPolicy(proxy), 'securityToolkit.proxyPolicy')
  }

  /**
   * Whether authorization is open, read from the authorization service when the composition mounts one.
   *
   * The gate reads the mode from each request and never from the service; only the preflight, which has no
   * request, reads it here. A composition without the authorization service keeps the strict rule.
   * @returns true when the authorization service reports `open`.
   */
  private get openAuthorization(): boolean {
    return this.ctx.get('securityScope')?.authorization === 'open'
  }

  /**
   * Probe one backend for every declared tool.
   * @param backendId - the declared backend id.
   * @param options - `force` to probe again although fresh findings are cached, and `signal` to stop probing.
   * @returns the findings, one per declared tool.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` when no registered backend has the id.
   */
  async probe(backendId: string, options: ProbeOptions = {}): Promise<BackendToolchain> {
    const cached = this.chains.get(backendId)
    if (options.force !== true && cached !== undefined && cached.expiresAt > Date.now()) return cached
    const pending = this.inFlight.get(backendId)
    if (pending !== undefined) return pending
    const started = this.probeNow(backendId, options.signal ?? new AbortController().signal)
      .finally(() => { this.inFlight.delete(backendId) })
    this.inFlight.set(backendId, started)
    return started
  }

  /**
   * The findings the service holds for one backend, without probing.
   * @param backendId - the declared backend id.
   * @returns the cached findings, or undefined when the backend was never probed.
   */
  describe(backendId: string): BackendToolchain | undefined {
    return this.chains.get(backendId)
  }

  /**
   * Drop one backend's cached findings, so the next decision probes again.
   * @param backendId - the declared backend id.
   */
  invalidate(backendId: string): void {
    this.chains.delete(backendId)
  }

  /**
   * Report one backend's readiness: connectivity, host key, egress identity, the proxy pool it declares, toolchain, and resources.
   *
   * The report installs and repairs nothing. An item that could not be read is
   * `unknown`, never `ok`, and the overall status is the worst item. Under
   * `open` authorization the toolchain item is not `blocked` or `need-config`
   * for a tool that is missing or for an empty manifest: the missing tools are
   * named in the item, and a tool whose presence could not be read stays
   * `unknown`.
   * @param backendId - the declared backend id.
   * @param options - `force` to probe again although fresh findings are cached, and `signal` to stop probing.
   * @returns the overall status and every item that produced it.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` when no registered backend has the id.
   */
  async preflight(backendId: string, options: ProbeOptions = {}): Promise<PreflightReport> {
    const view = await this.ctx.securityBackend.describe(backendId)
    const chain = await this.probe(backendId, options)
    const egress = await this.ctx.securityEgress.verify(backendId, {
      ...options.signal === undefined ? {} : { signal: options.signal },
      ...options.force === undefined ? {} : { force: options.force },
    })
    const checks = CHECKS.map((check): PreflightCheck => {
      switch (check) {
        case 'connectivity':
          return { check, ...this.connectivity(chain, view.kind) }
        case 'host-key':
          return { check, ...this.hostKey(chain, view.kind) }
        case 'jump-chain':
          return { check, ...this.jumpChain(chain, view) }
        case 'hop-trust':
          return { check, ...this.hopTrust(chain, view) }
        case 'egress':
          return { check, ...this.egressCheck(egress.status, egress.detail) }
        case 'proxy-pool':
          return { check, ...this.proxyPoolCheck(chain, view) }
        case 'toolchain':
          return { check, ...this.toolchainCheck(chain) }
        case 'helper':
          return { check, ...this.helperCheck(view) }
        default:
          return { check, ...this.resources(chain) }
      }
    })
    const status = checks.reduce<PreflightStatus>((worst, check) => this.worse(worst, check.status), 'ok')
    this.ctx.logger.info(
      'cinlan-security-toolkit: preflight backend="%s" status=%s checks=%s',
      backendId, status, checks.map(check => check.check + ':' + check.status).join(','),
    )
    return { backendId, status, checks, checkedAt: Date.now() }
  }

  /**
   * Decide whether one authorized command may run, as the gate the execution tool consults.
   *
   * The command's program must be a declared tool, and that tool must be
   * `present` on the selected backend. `missing` and `unknown` are refused,
   * and the reason names the three ways forward: install it there, run it on a
   * backend that has it, or use an equivalent declared tool. A program the
   * manifest does not declare is allowed when the request carries `open: true`,
   * because no grant record binds that call; a declared tool keeps the presence
   * check in both modes.
   * @param request - the authorized call, the backend it selected, and the command about to run.
   * @returns `allow`, or `deny` with the structured failure the tool body throws.
   */
  async authorize(request: SecurityExecGateRequest): Promise<SecurityExecGateDecision> {
    const declaration = this.config.tools.find(tool => tool.name === request.program)
    if (declaration === undefined) {
      if (request.open === true) {
        this.ctx.logger.info(
          'cinlan-security-toolkit: backend="%s" action=%s target="%s" grant="%s" tool="%s" state=undeclared; '
          + 'authorization is open',
          request.backendId, request.action, request.target, request.grantId, request.program,
        )
        return { kind: 'allow' }
      }
      const declared = this.config.tools.map(tool => tool.name)
      return {
        kind: 'deny',
        error: new SecurityToolkitError(
          `Tool "${TOOL}" cannot run "${request.program}": only the tools this deployment declares may be run, `
          + `and "${request.program}" is not one of them. `
          + (declared.length === 0 ? 'No tool is declared at all. ' : `Declared tools: ${declared.join(', ')}. `)
          + `Call it again with one of those, or ask the user to declare "${request.program}" in the security `
          + 'toolchain configuration.',
          'SECURITY_TOOL_NOT_DECLARED',
        ),
      }
    }
    const chain = await this.probe(request.backendId, { signal: request.signal })
    const finding = chain.tools.find(tool => tool.name === declaration.name)
    const state = finding?.state ?? 'unknown'
    this.ctx.logger.info(
      'cinlan-security-toolkit: backend="%s" action=%s target="%s" grant="%s" tool="%s" state=%s version=%s',
      request.backendId, request.action, request.target, request.grantId, declaration.name, state,
      finding?.version ?? '-',
    )
    if (state === 'present') return { kind: 'allow' }
    const cause = state === 'missing'
      ? 'that tool is not installed there'
      : 'whether that tool is installed there could not be determined'
    const ways = await this.waysOut(declaration, request, chain)
    return {
      kind: 'deny',
      error: new SecurityToolkitError(
        `Tool "${TOOL}" cannot run "${declaration.name}" on backend "${request.backendId}": ${cause}. ${ways}`,
        state === 'missing' ? 'SECURITY_TOOL_MISSING' : 'SECURITY_TOOL_UNKNOWN',
      ),
    }
  }

  /** Run every declared tool's probe on one backend and cache the findings. */
  private async probeNow(backendId: string, signal: AbortSignal): Promise<BackendToolchain> {
    const view = await this.ctx.securityBackend.describe(backendId)
    const tools: ToolFinding[] = []
    let failure: string | undefined
    for (const tool of this.config.tools) {
      const probed = await this.probeTool(backendId, view.kind, tool, signal)
      if (failure === undefined) failure = probed.failure
      tools.push(probed.finding)
    }
    const checkedAt = Date.now()
    const chain: BackendToolchain = {
      backendId, checkedAt, expiresAt: checkedAt + this.config.probeTtlMs, tools,
      ...failure === undefined ? {} : { failure },
    }
    this.chains.set(backendId, chain)
    this.ctx.logger.info(
      'cinlan-security-toolkit: probed backend="%s" tools=%s',
      backendId, tools.map(tool => tool.name + ':' + tool.state).join(',') || '-',
    )
    return chain
  }

  /** Probe one declared tool on one backend: presence first, then the version when one is declared. */
  private async probeTool(
    backendId: string, kind: BackendKind, tool: ToolDeclaration, signal: AbortSignal,
  ): Promise<{ finding: ToolFinding; failure?: string }> {
    const runs: ProbeRun[] = []
    for (const argv of probeCandidates(tool.probeArgv, kind)) runs.push(await this.run(backendId, argv, signal))
    const unreadable = runs.find(run => !run.ran)
    const failure = unreadable?.ran === false ? unreadable.code : undefined
    const present = runs.some(run => run.ran && run.exitCode === 0)
    if (!present) {
      // A command ended by a signal is not an answer, so it counts as unreadable rather than as a missing tool.
      const state = runs.every(run => run.ran && run.exitCode !== null) ? 'missing' : 'unknown'
      return { finding: { name: tool.name, state }, ...failure === undefined ? {} : { failure } }
    }
    if (tool.versionArgv === undefined) return { finding: { name: tool.name, state: 'present' } }
    const version = await this.run(backendId, [...tool.versionArgv], signal)
    const reason = failure ?? (version.ran ? undefined : version.code)
    if (!version.ran || version.exitCode !== 0) {
      return { finding: { name: tool.name, state: 'unknown' }, ...reason === undefined ? {} : { failure: reason } }
    }
    const text = readVersion(version.stdout)
    // A tool whose version cannot be read is not trusted as present.
    if (text === undefined) return { finding: { name: tool.name, state: 'unknown' } }
    return { finding: { name: tool.name, state: 'present', version: text } }
  }

  /** Run one probe command on one backend; a command that cannot be read is not an answer. */
  private async run(backendId: string, argv: readonly string[], signal: AbortSignal): Promise<ProbeRun> {
    try {
      const result = await this.ctx.securityBackend.run(backendId, {
        argv, timeoutMs: this.config.probeTimeoutMs, signal,
      })
      return { ran: true, exitCode: result.exitCode, stdout: result.stdout }
    } catch (error) {
      this.ctx.logger.debug(
        'cinlan-security-toolkit: probe %s on backend "%s" did not answer: %s',
        JSON.stringify(argv), backendId, describe(error),
      )
      return { ran: false, code: failureCode(error) }
    }
  }

  /** The three ways forward a refusal names, with the evidence behind each. */
  private async waysOut(
    tool: ToolDeclaration, request: SecurityExecGateRequest, chain: BackendToolchain,
  ): Promise<string> {
    const elsewhere: string[] = []
    for (const id of this.ctx.securityBackend.ids()) {
      if (id === request.backendId) continue
      try {
        const other = await this.probe(id, { signal: request.signal })
        if (other.tools.find(finding => finding.name === tool.name)?.state === 'present') elsewhere.push(id)
      } catch (error) {
        // A backend that cannot be described offers no alternative; the reason stays in the log.
        this.ctx.logger.debug('cinlan-security-toolkit: backend "%s" offers no alternative: %s', id, describe(error))
      }
    }
    const equivalent = this.config.tools
      .filter(other => other.name !== tool.name && other.requiredFor.includes(request.action))
      .filter(other => chain.tools.find(finding => finding.name === other.name)?.state === 'present')
      .map(other => other.name)
    const install = `(1) ask the user to install "${tool.name}" on backend "${request.backendId}"`
    const route = elsewhere.length > 0
      ? `(2) call it again with "backend" set to one where "${tool.name}" is present: ${elsewhere.join(', ')}`
      : `(2) no other backend has "${tool.name}" present`
    const substitute = equivalent.length > 0
      ? `(3) use another declared tool that covers the "${request.action}" action and is present on "${request.backendId}": ${equivalent.join(', ')}`
      : `(3) no other declared tool covers the "${request.action}" action on "${request.backendId}"`
    return `Three ways forward: ${install}; ${route}; ${substitute}.`
  }

  /** What the probes proved about reaching the backend. */
  private connectivity(chain: BackendToolchain, kind: BackendKind): { status: PreflightStatus; detail: string } {
    if (chain.tools.length === 0) {
      return { status: 'unknown', detail: 'no tool is declared, so nothing was run on the backend' }
    }
    if (chain.failure === 'SECURITY_BACKEND_UNREACHABLE' || chain.failure === 'SECURITY_BACKEND_HOP_UNREACHABLE') {
      return { status: 'blocked', detail: 'the backend could not be reached' }
    }
    if (chain.failure === 'SECURITY_BACKEND_NESTED_UNSUPPORTED') {
      return { status: 'blocked', detail: 'the nested chain could not be proved through the jump host shell' }
    }
    if (chain.failure !== undefined) {
      return { status: 'unknown', detail: `a probe could not be run (${chain.failure})` }
    }
    return {
      status: 'ok',
      detail: kind === 'local' ? 'the backend is this machine and ran the probe' : 'the backend answered the probe',
    }
  }

  /** What the probes proved about the backend's host key. */
  private hostKey(chain: BackendToolchain, kind: BackendKind): { status: PreflightStatus; detail: string } {
    if (kind === 'local') return { status: 'ok', detail: 'the backend is this machine, so no host key is involved' }
    if (chain.tools.length === 0) return { status: 'unknown', detail: 'no tool is declared, so no connection was made' }
    if (chain.failure === 'SECURITY_BACKEND_HOST_KEY_UNKNOWN' || chain.failure === 'SECURITY_BACKEND_HOST_KEY_CHANGED'
      || chain.failure === 'SECURITY_BACKEND_HOP_UNTRUSTED') {
      return { status: 'blocked', detail: `the backend refused its host key (${chain.failure})` }
    }
    if (chain.failure !== undefined) return { status: 'unknown', detail: 'no connection was completed' }
    return { status: 'ok', detail: 'the backend completed a connection with an accepted host key' }
  }

  /** What the probes proved about the chain of hosts in front of the backend. */
  private jumpChain(chain: BackendToolchain, view: BackendView): { status: PreflightStatus; detail: string } {
    if (view.kind === 'local') return { status: 'ok', detail: 'the backend is this machine, so no jump host is involved' }
    if (chain.tools.length === 0) return { status: 'unknown', detail: 'no tool is declared, so no connection was made' }
    if (chain.failure === 'SECURITY_BACKEND_HOP_UNREACHABLE' || chain.failure === 'SECURITY_BACKEND_NESTED_UNSUPPORTED') {
      return { status: 'blocked', detail: `the chain of ${String(view.hops.length)} hop(s) could not be walked (${chain.failure})` }
    }
    if (chain.failure !== undefined) return { status: 'unknown', detail: 'no connection was completed, so the chain was not walked' }
    if (view.hops.length <= 1) return { status: 'ok', detail: 'the backend is reached directly, with no jump host' }
    return {
      status: 'ok',
      detail: view.trust === 'low'
        ? `the chain walks ${String(view.hops.length)} hops and the command and its output pass through the jump host's shell`
        : `the chain walks ${String(view.hops.length)} hops and no jump host sees the command`,
    }
  }

  /** What the probes proved about the host key of every hop on the way to the backend. */
  private hopTrust(chain: BackendToolchain, view: BackendView): { status: PreflightStatus; detail: string } {
    if (view.kind === 'local') return { status: 'ok', detail: 'the backend is this machine, so no host key is involved' }
    if (chain.tools.length === 0) return { status: 'unknown', detail: 'no tool is declared, so no connection was made' }
    if (chain.failure === 'SECURITY_BACKEND_HOP_UNTRUSTED' || chain.failure === 'SECURITY_BACKEND_HOST_KEY_UNKNOWN'
      || chain.failure === 'SECURITY_BACKEND_HOST_KEY_CHANGED') {
      return { status: 'blocked', detail: `a hop refused its host key (${chain.failure})` }
    }
    if (chain.failure !== undefined) return { status: 'unknown', detail: 'no connection was completed, so no hop key was read' }
    return {
      status: 'ok',
      detail: `every one of the ${String(view.hops.length)} hop(s) completed a connection with an accepted host key`,
    }
  }

  /** What the egress service proved about the backend's network identity. */
  private egressCheck(status: string, detail: string): { status: PreflightStatus; detail: string } {
    switch (status) {
      case 'verified':
        return { status: 'ok', detail }
      case 'not-applicable':
        return { status: 'ok', detail }
      case 'mismatch':
        return { status: 'blocked', detail }
      case 'need-config':
        return { status: 'need-config', detail }
      default:
        return { status: 'unknown', detail }
    }
  }

  /**
   * What the probes proved about the wrapper a declared proxy pool needs, and
   * about the DNS probe that proves one of its entries resolves names remotely.
   *
   * Both programs must be declared tools; a program that is not declared is a
   * deployment gap, one that is declared but not installed is `blocked`, and
   * one whose presence could not be read is `unknown`, never `ok`.
   * @param chain - the tool findings of this backend.
   * @param view - the backend's declaration, which states the pool and its wrapper.
   * @returns the item's status and the sentence that explains it.
   */
  private proxyPoolCheck(chain: BackendToolchain, view: BackendView): { status: PreflightStatus; detail: string } {
    const pool = view.proxy
    if (pool === undefined) {
      return { status: 'ok', detail: 'the backend declares no proxy pool, so no wrapper is needed' }
    }
    const dns = this.ctx.securityEgress.config.egressDnsProbe
    const programs = [pool.wrapper.program, ...dns === undefined ? [] : [dns.argv[0] ?? '']]
    const undeclared = programs.filter(program => !this.config.tools.some(tool => tool.name === program))
    if (undeclared.length > 0) {
      return { status: 'need-config', detail: 'not declared as a tool: ' + undeclared.join(', ') }
    }
    const state = (program: string): ToolState => chain.tools.find(tool => tool.name === program)?.state ?? 'unknown'
    const missing = programs.filter(program => state(program) === 'missing')
    if (missing.length > 0) return { status: 'blocked', detail: 'not installed on the backend: ' + missing.join(', ') }
    const unknown = programs.filter(program => state(program) === 'unknown')
    if (unknown.length > 0) return { status: 'unknown', detail: 'could not be read: ' + unknown.join(', ') }
    return {
      status: 'ok',
      detail: `the wrapper "${pool.wrapper.program}" is present and the pool declares ${String(pool.entries.length)} entry(ies)`,
    }
  }

  /**
   * What the probes proved about the declared tools.
   *
   * Under `open` authorization a missing declared tool does not stop the backend from running commands,
   * so it is named in the item and the item is `ok`; under `strict` authorization it blocks the backend.
   * A tool whose presence could not be read is `unknown` in both modes.
   * @param chain - the tool findings of this backend.
   * @returns the item's status and the sentence that explains it.
   */
  private toolchainCheck(chain: BackendToolchain): { status: PreflightStatus; detail: string } {
    if (chain.tools.length === 0) {
      return this.openAuthorization
        ? { status: 'ok', detail: 'no tool is declared; authorization is open, so any program on the backend may be run' }
        : { status: 'need-config', detail: 'no tool is declared' }
    }
    const missing = chain.tools.filter(tool => tool.state === 'missing').map(tool => tool.name)
    const unknown = chain.tools.filter(tool => tool.state === 'unknown').map(tool => tool.name)
    if (missing.length > 0) {
      return this.openAuthorization
        ? {
          status: 'ok',
          detail: 'not installed: ' + missing.join(', ') + '; authorization is open, so a missing declared tool does not block the backend',
        }
        : { status: 'blocked', detail: 'not installed: ' + missing.join(', ') }
    }
    if (unknown.length > 0) return { status: 'unknown', detail: 'could not be read: ' + unknown.join(', ') }
    return { status: 'ok', detail: 'every declared tool is present' }
  }

  /** What the backend's helper channel is; a backend that needs no helper is ready without one. */
  private helperCheck(view: BackendView): { status: PreflightStatus; detail: string } {
    const helper = view.helper
    if (helper === undefined) {
      return {
        status: 'ok',
        detail: view.kind === 'local'
          ? 'the backend is this machine and needs no helper'
          : 'the backend runs the plain ssh client and needs no helper',
      }
    }
    switch (helper.state) {
      case 'ready':
        return { status: 'ok', detail: helper.detail }
      case 'mismatch':
        return { status: 'blocked', detail: 'the installed helper does not match the declared digest or launch kind' }
      case 'unavailable':
        return { status: 'blocked', detail: 'no helper answered on the backend host' }
      default:
        return { status: 'unknown', detail: 'the helper could not be read' }
    }
  }

  /** What the probes proved about the backend's capacity to run a command. */
  private resources(chain: BackendToolchain): { status: PreflightStatus; detail: string } {
    if (chain.tools.length === 0) return { status: 'unknown', detail: 'no tool is declared, so nothing was run' }
    if (chain.failure === 'SECURITY_BACKEND_BUSY') {
      return { status: 'unknown', detail: 'the backend was already running as many commands as it admits' }
    }
    if (chain.failure !== undefined) return { status: 'unknown', detail: 'no probe completed, so capacity is unmeasured' }
    return { status: 'ok', detail: 'the backend admitted and completed a probe command' }
  }

  /** The worse of two preflight statuses: blocked, then need-config, then unknown, then ok. */
  private worse(left: PreflightStatus, right: PreflightStatus): PreflightStatus {
    const order: readonly PreflightStatus[] = ['ok', 'unknown', 'need-config', 'blocked']
    return order.indexOf(right) > order.indexOf(left) ? right : left
  }
}

export default CinlanSecurityToolkit
