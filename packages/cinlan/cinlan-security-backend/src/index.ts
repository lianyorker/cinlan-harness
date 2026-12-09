/**
 * Host service behind the security execution backends (`ctx.securityBackend`):
 * the registry of declared backends, the local and ssh-exec providers, and the
 * bounded, gated execution of one command on one backend.
 *
 * The service registers no tool and no tool policy. A session gains the
 * `security_exec` tool only where `@cinlan/clh-cinlan-security-backend/session`
 * is mounted, so an ordinary session neither sees the tool nor pays for the
 * registry.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-backend
 */

import { readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { classifyProbe, isFingerprint } from '@cinlan/clh-cinlan-mcp-ssh/ssh-command'
import type { SshProbeVerdict } from '@cinlan/clh-cinlan-mcp-ssh'
import type { SubprocessHandle } from '@cinlan/clh-subprocess'
import type {} from '@cinlan/clh-subprocess'
import { SecurityBackendError } from './errors.ts'
import { BoundedText } from './output.ts'
import { findProxyEntry, proxyDeclarationError, wrapArgv } from './proxy.ts'
import { execArgv, forwardSpec, hopProbeArgv, resolveSshTarget, scpArgv, terminalArgv, tunnelArgv } from './ssh.ts'
import type { ResolvedSshTarget } from './ssh.ts'
import {
  createHelperWorld, getHelperFile, helperError, helperUnsupportedReason, openHelperTerminal, putHelperFile,
  runHelperCommand,
} from './helper.ts'
import type { HelperWorld } from './helper.ts'
import { TerminalChannel } from './terminal.ts'
import { TunnelChannel, freeLoopbackPort, waitForLoopbackPort } from './tunnel.ts'
import type { SubprocessTerminalHandle } from '@cinlan/clh-subprocess'
import type {
  BackendDeclaration, BackendKind, BackendView, FileTransferRequest, FileTransferResult, HelperCapability, HelperView,
  Hop, OpenTerminalOptions, OpenTunnelOptions, RunRequest, RunResult, SecurityExecGate, SecurityExecProxyPolicy,
  SecurityTerminalHandle, SecurityTunnel, SshBackendTarget, SshHelperDeclaration,
} from './types.ts'

export type * from './types.ts'
export { SecurityBackendError } from './errors.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the backend registry and of the local and ssh-exec providers. */
    securityBackend: CinlanSecurityBackend
  }
}

/** Limits and deployment facts this service applies to every run. */
export interface Config {
  /** Backends registered when the service loads; a deployment adds more through `register()`. */
  readonly backends: readonly BackendDeclaration[]
  /** Longest wall-clock budget one run may ask for, in milliseconds. */
  readonly maxTimeoutMs: number
  /** Bytes retained per output stream of one run. */
  readonly maxOutputBytes: number
  /** Commands one backend admits at once, unless its declaration states its own limit. */
  readonly maxConcurrentPerBackend: number
  /** ssh executable name or path, resolved by the active subprocess provider. */
  readonly sshExecutable: string
  /** OpenSSH client configuration the ssh-exec provider resolves aliases from. */
  readonly sshConfigFile: string
  /** Seconds ssh waits for a TCP connection. */
  readonly connectTimeoutSec: number
  /** Milliseconds the subprocess provider may spend terminating a command. */
  readonly graceMs: number
  /** Longest file, in bytes, one file-channel call may move. */
  readonly maxFileBytes: number
  /** scp executable name or path, resolved by the active subprocess provider. */
  readonly scpExecutable: string
  /** Deadline of one request to an installed helper, in milliseconds. */
  readonly helperRequestTimeoutMs: number
  /** Milliseconds a dynamic-forward tunnel may take to accept connections on its local port. */
  readonly tunnelTimeoutMs: number
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  backends?: BackendDeclaration[]
  maxTimeoutMs?: number
  maxOutputBytes?: number
  maxConcurrentPerBackend?: number
  sshExecutable?: string
  sshConfigFile?: string
  connectTimeoutSec?: number
  graceMs?: number
  maxFileBytes?: number
  scpExecutable?: string
  helperRequestTimeoutMs?: number
  tunnelTimeoutMs?: number
}

/** The backend kinds this service provides. */
const KINDS: readonly BackendKind[] = ['local', 'ssh-exec', 'ssh-helper']

/** Capabilities one open helper channel offers. */
const HELPER_CAPABILITIES: readonly HelperCapability[] = ['process', 'terminal', 'fs', 'sandbox']

/** The absolute POSIX path one helper fact must be. */
function isAbsoluteRemotePath(value: string): boolean {
  return value.startsWith('/') && !value.includes('\0')
}

/**
 * Why one declared helper cannot be registered, or undefined when it can.
 * @param backendId - the declared id, named in the reason.
 * @param helper - the declared helper facts.
 * @returns the reason, or undefined.
 */
function helperDeclarationError(backendId: string, helper: SshHelperDeclaration): string | undefined {
  if (!isAbsoluteRemotePath(helper.path)) return `backend "${backendId}" needs an absolute remote helper path`
  if (!/^[0-9a-f]{64}$/.test(helper.helperHash)) {
    return `backend "${backendId}" needs the lowercase SHA-256 digest of its installed helper`
  }
  if (!isAbsoluteRemotePath(helper.workspace)) return `backend "${backendId}" needs an absolute remote helper workspace`
  if (helper.launch.kind === 'node-script') {
    if (!isAbsoluteRemotePath(helper.launch.node)) return `backend "${backendId}" needs an absolute remote Node executable`
    if ((helper.launch.bootstrapPath === undefined) !== (helper.launch.bootstrapHash === undefined)) {
      return `backend "${backendId}" must declare the helper bootstrap path and its digest together`
    }
    if (helper.launch.bootstrapPath !== undefined && !isAbsoluteRemotePath(helper.launch.bootstrapPath)) {
      return `backend "${backendId}" needs an absolute remote helper bootstrap path`
    }
  }
  return undefined
}

/**
 * Why one terminal request cannot be executed, or undefined when it can.
 * @param options - the request to check.
 * @returns the reason, or undefined.
 */
function terminalOptionsError(options: OpenTerminalOptions): string | undefined {
  if (!Number.isInteger(options.rows) || options.rows < 1) return 'rows must be a positive integer'
  if (!Number.isInteger(options.cols) || options.cols < 1) return 'cols must be a positive integer'
  if (options.terminalType.length === 0) return 'terminalType must name a terminal emulation'
  if (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0)) {
    return 'timeoutMs must be a positive number of milliseconds'
  }
  return undefined
}

/** Describe one caught failure for a log line or a message. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Why one declaration cannot be registered, or undefined when it can.
 *
 * A declared proxy pool is checked as well: an unusable endpoint, a repeated
 * entry id, a stage that names an entry the pool does not declare, two stages
 * that share one entry, and a wrapper that is missing, empty, or an
 * environment-variable proxy are all refused here, at load.
 * @param backend - the declaration to check.
 * @returns the reason, or undefined.
 */
function declarationError(backend: BackendDeclaration): string | undefined {
  return connectionError(backend)
    ?? (backend.proxy === undefined ? undefined : proxyDeclarationError(backend.id, backend.proxy))
}

/**
 * Why one declaration's connection facts cannot be registered, or undefined when they can.
 * @param backend - the declaration to check.
 * @returns the reason, or undefined.
 */
function connectionError(backend: BackendDeclaration): string | undefined {
  if (backend.id.length === 0) return 'a backend needs a non-empty id'
  if (backend.label.length === 0) return `backend "${backend.id}" needs a non-empty label`
  if (!KINDS.includes(backend.kind)) return `backend "${backend.id}" has unknown kind ${JSON.stringify(backend.kind)}`
  if (backend.concurrency !== undefined && (!Number.isInteger(backend.concurrency) || backend.concurrency < 1)) {
    return `backend "${backend.id}" needs a positive integer concurrency`
  }
  if (backend.kind === 'local') {
    return backend.ssh === undefined ? undefined : `local backend "${backend.id}" cannot declare ssh connection facts`
  }
  const ssh = backend.ssh
  if (ssh === undefined) return `${backend.kind} backend "${backend.id}" needs ssh connection facts`
  if (ssh.target.length === 0 || ssh.target.startsWith('-')) return `backend "${backend.id}" needs an ssh target that is not an option`
  if (ssh.port !== undefined && (!Number.isInteger(ssh.port) || ssh.port < 1 || ssh.port > 65535)) {
    return `backend "${backend.id}" needs an ssh port between 1 and 65535`
  }
  if (ssh.identityFile !== undefined && (ssh.identityFile.length === 0 || ssh.identityFile.startsWith('-'))) {
    return `backend "${backend.id}" needs an ssh identity file path that is not an option`
  }
  if (ssh.pin !== undefined && !isFingerprint(ssh.pin)) {
    return `backend "${backend.id}" pins ${JSON.stringify(ssh.pin)}, which is not a SHA256 host-key fingerprint`
  }
  if (ssh.nested === true && ssh.jump === undefined) {
    return `backend "${backend.id}" declares "nested": true without a jump host`
  }
  const jump = ssh.jump
  if (jump !== undefined) {
    if (jump.target.length === 0 || jump.target.startsWith('-')) {
      return `backend "${backend.id}" needs a jump host target that is not an option`
    }
    if (jump.port !== undefined && (!Number.isInteger(jump.port) || jump.port < 1 || jump.port > 65535)) {
      return `backend "${backend.id}" needs a jump host port between 1 and 65535`
    }
    if (jump.identityFile !== undefined && (jump.identityFile.length === 0 || jump.identityFile.startsWith('-'))) {
      return `backend "${backend.id}" needs a jump host identity file path that is not an option`
    }
    if (jump.pin !== undefined && !isFingerprint(jump.pin)) {
      return `backend "${backend.id}" pins ${JSON.stringify(jump.pin)} for its jump host, which is not a SHA256 host-key fingerprint`
    }
  }
  if (backend.kind === 'ssh-helper') {
    return ssh.helper === undefined
      ? `ssh-helper backend "${backend.id}" needs ssh.helper facts`
      : helperDeclarationError(backend.id, ssh.helper)
  }
  return ssh.helper === undefined ? undefined : `${backend.kind} backend "${backend.id}" cannot declare helper facts`
}

/**
 * Why one file transfer request cannot be executed, or undefined when it can.
 * @param request - the request to check.
 * @returns the reason, or undefined.
 */
function transferError(request: FileTransferRequest): string | undefined {
  if (request.localPath.length === 0) return 'localPath must name a file'
  if (request.localPath.startsWith('-')) return 'localPath must not start with a hyphen'
  if (request.remotePath.length === 0) return 'remotePath must name a file'
  if (request.timeoutMs !== undefined && (!Number.isFinite(request.timeoutMs) || request.timeoutMs <= 0)) {
    return 'timeoutMs must be a positive number of milliseconds'
  }
  return undefined
}

/** The last host-key fingerprint a verbose connection printed; a nested probe prints one per hop. */
function lastFingerprint(stderr: string): string | undefined {
  let last: string | undefined
  for (const match of stderr.matchAll(/Server host key: \S+ (SHA256:\S+)/g)) last = match[1] ?? last
  return last
}

/**
 * Why one run request cannot be executed, or undefined when it can.
 * @param request - the request to check.
 * @returns the reason, or undefined.
 */
function requestError(request: RunRequest): string | undefined {
  const program = request.argv[0]
  if (program === undefined || program.length === 0) return 'argv must name a program in its first entry'
  if (request.argv.some(word => word.length === 0)) return 'every argv entry must be non-empty'
  if (!Number.isFinite(request.timeoutMs) || request.timeoutMs <= 0) return 'timeoutMs must be a positive number of milliseconds'
  return undefined
}

/**
 * The Host half of the security execution backends. Every run is bounded in
 * time, output, and concurrency, and an ssh-exec run proves its connection
 * before it executes anything.
 */
export class CinlanSecurityBackend extends Service {
  /** The subprocess seam every provider starts its commands through. */
  static inject = ['subprocess']

  /** Schema for {@link Config}. */
  static Config = z.object({
    backends: z.array(z.object({
      id: z.string().required(),
      kind: z.union(['local', 'ssh-exec', 'ssh-helper']).required(),
      label: z.string().required(),
      // A union with `never` keeps an absent `ssh` absent, so a local backend carries no ssh facts; `register()` checks the pair.
      ssh: z.union([
        z.object({
          target: z.string().required(),
          port: z.number().step(1).min(1).max(65535),
          user: z.string(),
          identityFile: z.string(),
          hostKeyPolicy: z.union(['strict', 'accept-new']),
          pin: z.string(),
          // A union with `never` keeps an absent `jump` absent, as the `ssh` field above does for a local backend.
          jump: z.union([
            z.object({
              target: z.string().required(),
              port: z.number().step(1).min(1).max(65535),
              user: z.string(),
              identityFile: z.string(),
              hostKeyPolicy: z.union(['strict', 'accept-new']),
              pin: z.string(),
            }),
            z.never(),
          ]),
          nested: z.boolean(),
          // A union with `never` keeps an absent `helper` absent, as the `ssh` field does for a local backend; the
          // launch facts are one flat object because a union of objects cannot sit inside a union member.
          helper: z.union([
            z.object({
              path: z.string().required(),
              helperHash: z.string().required(),
              launch: z.object({
                kind: z.union(['node-script', 'executable']).required(),
                node: z.string(),
                bootstrapPath: z.string(),
                bootstrapHash: z.string(),
              }).required(),
              workspace: z.string().required(),
              // A union with `never` keeps an absent `sandbox` absent; a bare nested object would make the member unusable.
              sandbox: z.union([
                z.object({ mode: z.union(['read-only', 'workspace-write']).required() }),
                z.never(),
              ]),
            }),
            z.never(),
          ]),
        }),
        z.never(),
      ]),
      concurrency: z.number().step(1).min(1),
      // A union with `never` keeps an absent `proxy` absent, so a backend without a pool declares none.
      proxy: z.union([
        z.object({
          entries: z.array(z.object({
            id: z.string().required(),
            endpoint: z.string().required(),
            label: z.string(),
          })).required(),
          wrapper: z.object({
            program: z.string().required(),
            args: z.array(z.string().required()).default([]),
          }).required(),
          confPath: z.string(),
          stageEntries: z.union([
            z.object({
              recon: z.string(),
              scan: z.string(),
              exploit: z.string(),
              lateral: z.string(),
            }),
            z.never(),
          ]),
        }),
        z.never(),
      ]),
    })).default([]),
    maxTimeoutMs: z.number().step(1).min(1).default(300_000),
    maxOutputBytes: z.number().step(1).min(1).default(256 * 1024),
    maxConcurrentPerBackend: z.number().step(1).min(1).default(2),
    sshExecutable: z.string().default('ssh'),
    sshConfigFile: z.string().default(join(homedir(), '.ssh', 'config')),
    connectTimeoutSec: z.number().step(1).min(1).max(600).default(10),
    graceMs: z.number().step(1).min(1).default(2000),
    maxFileBytes: z.number().step(1).min(1).default(64 * 1024 * 1024),
    scpExecutable: z.string().default('scp'),
    helperRequestTimeoutMs: z.number().step(1).min(1).default(30_000),
    tunnelTimeoutMs: z.number().step(1).min(1).default(15_000),
  }) as z<ConfigInput, Config>

  /** Declared backends by id; the registry lives on the instance so it unloads with the service. */
  private readonly declared = new Map<string, BackendDeclaration>()
  /** Commands in flight per backend id. */
  private readonly running = new Map<string, number>()
  /** Gates the `security_exec` tool body consults, in registration order. */
  private readonly gateList: SecurityExecGate[] = []
  /** Open helper worlds by backend id; a rejected establishment is dropped so the next call retries. */
  private readonly worlds = new Map<string, Promise<HelperWorld>>()
  /** Persistent terminal channels this service owns, so a reload leaves no process behind. */
  private readonly terminals = new Set<TerminalChannel>()
  /** Next persistent terminal identity. */
  private nextTerminal = 0
  /** Dynamic-forward tunnels this service owns, so a reload leaves no process behind. */
  private readonly tunnels = new Set<TunnelChannel>()
  /** Next tunnel identity. */
  private nextTunnel = 0
  /** Policies that state which declared tools accept proxy arguments, in registration order. */
  private readonly proxyPolicies: SecurityExecProxyPolicy[] = []

  /**
   * @param ctx - Host context carrying the subprocess seam.
   * @param config - resolved limits, ssh facts, and the backends to register.
   * @throws {SecurityBackendError} when a configured backend declaration is invalid or declares an id twice.
   */
  constructor(ctx: Context, public readonly config: Config) {
    super(ctx, 'securityBackend')
    for (const backend of config.backends) this.register(backend)
    this.ctx.effect(() => async () => {
      await this.closeTunnels()
      await this.closeTerminals()
      const worlds = [...this.worlds.values()]
      this.worlds.clear()
      const settled = await Promise.allSettled(worlds.map(async (pending) => { await (await pending).dispose() }))
      for (const outcome of settled) {
        if (outcome.status === 'rejected') {
          this.ctx.logger.warn('cinlan-security-backend: a helper world did not dispose cleanly: %s', describe(outcome.reason))
        }
      }
    }, 'securityBackend.helperWorlds')
  }

  /**
   * Declare one backend. An id may be declared once; a second declaration is
   * rejected instead of replacing the first, so two owners cannot disagree
   * about what a backend is.
   * @param backend - identity, kind, label, and connection facts.
   * @returns the disposer that withdraws the declaration.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when a field is unusable and
   * `SECURITY_BACKEND_ALREADY_REGISTERED` when the id is already declared.
   */
  register(backend: BackendDeclaration): () => Promise<void> {
    const invalid = declarationError(backend)
    if (invalid !== undefined) {
      throw new SecurityBackendError('cinlan-security-backend: ' + invalid, 'SECURITY_BACKEND_INVALID')
    }
    if (this.declared.has(backend.id)) {
      throw new SecurityBackendError(
        `cinlan-security-backend: backend "${backend.id}" is already registered`,
        'SECURITY_BACKEND_ALREADY_REGISTERED',
      )
    }
    return this.ctx.effect(() => {
      this.declared.set(backend.id, backend)
      return async () => {
        if (this.declared.get(backend.id) !== backend) return
        this.declared.delete(backend.id)
        // A withdrawn declaration owns no channel: its tunnels and terminals close and its helper world is released.
        await this.closeTunnels(backend.id)
        await this.closeTerminals(backend.id)
        const world = this.worlds.get(backend.id)
        this.worlds.delete(backend.id)
        if (world !== undefined) {
          try {
            await (await world).dispose()
          } catch (error) {
            this.ctx.logger.warn('cinlan-security-backend: backend "%s" left a helper world behind: %s', backend.id, describe(error))
          }
        }
      }
    }, 'securityBackend.register()')
  }

  /**
   * The ids of every registered backend, in registration order.
   * @returns the declared ids; an empty list when no backend is declared.
   */
  ids(): readonly string[] {
    return [...this.declared.keys()]
  }

  /**
   * Register one policy the `security_exec` tool body must consult before it runs a command.
   *
   * The service holds no rule of its own: a gate owns its rule, its stable
   * code, and its model-facing reason, and the tool body throws exactly what a
   * refusing gate hands back. Gates answer in registration order, so a
   * composition decides which refusal the model reads first.
   * @param gate - the policy to consult before every `security_exec` run.
   * @returns the disposer that withdraws the gate.
   */
  registerGate(gate: SecurityExecGate): () => Promise<void> {
    return this.ctx.effect(() => {
      this.gateList.push(gate)
      return () => {
        const index = this.gateList.indexOf(gate)
        if (index >= 0) this.gateList.splice(index, 1)
      }
    }, 'securityBackend.registerGate()')
  }

  /**
   * The gates the `security_exec` tool body consults, in registration order.
   * @returns a snapshot of the registered gates.
   */
  gates(): readonly SecurityExecGate[] {
    return [...this.gateList]
  }

  /**
   * Register one policy that states which declared tools accept proxy arguments.
   *
   * The service holds no manifest of its own: a policy owns the declarations,
   * and the `security_exec` tool body asks for one program's proxy arguments
   * in the operation that opens a tunnel. Policies answer in registration
   * order, and the first one that states arguments for a program wins.
   * @param policy - the declarations to consult before a tunnel is opened.
   * @returns the disposer that withdraws the policy.
   */
  registerProxyPolicy(policy: SecurityExecProxyPolicy): () => Promise<void> {
    return this.ctx.effect(() => {
      this.proxyPolicies.push(policy)
      return () => {
        const index = this.proxyPolicies.indexOf(policy)
        if (index >= 0) this.proxyPolicies.splice(index, 1)
      }
    }, 'securityBackend.registerProxyPolicy()')
  }

  /**
   * The proxy argument template one program is declared with.
   * @param program - the command's first `argv` entry.
   * @returns the declared words, or undefined when no registered policy states any.
   */
  proxyArgs(program: string): readonly string[] | undefined {
    for (const policy of this.proxyPolicies) {
      const declared = policy.proxyArgs(program)
      if (declared !== undefined) return declared
    }
    return undefined
  }

  /**
   * Read one backend, resolving an ssh connection and its chain against the OpenSSH configuration.
   *
   * An `ssh-helper` backend also reports what its helper channel is: the read
   * walks the chain first, exactly as a run does, and then asks the official
   * connection whether the declared helper answers and matches. A helper that
   * cannot be read is reported as such and never as ready.
   * @param backendId - the declared id.
   * @returns the backend's kind, label, resolved ssh facts, every hop on the way to it, its own concurrency limit, its helper
   * facts, and its proxy pool.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` when no registered backend has the id.
   */
  async describe(backendId: string): Promise<BackendView> {
    const backend = this.require(backendId)
    const pool = backend.proxy === undefined ? {} : { proxy: backend.proxy }
    const concurrency = backend.concurrency ?? null
    if (backend.kind === 'local' || backend.ssh === undefined) {
      return { id: backend.id, kind: backend.kind, label: backend.label, hops: [], chain: 'direct', trust: 'high', concurrency, ...pool }
    }
    const resolved = await this.resolve(backend.ssh)
    const view: BackendView = {
      id: backend.id,
      kind: backend.kind,
      label: backend.label,
      ssh: resolved.view,
      hops: resolved.hops.map((hop): Hop => ({
        role: hop.role,
        destination: hop.destination,
        hostKeyPolicy: hop.hostKeyPolicy,
        source: hop.source,
        ...hop.pin === undefined ? {} : { pin: hop.pin },
      })),
      chain: resolved.chain,
      trust: resolved.trust,
      concurrency,
      ...pool,
    }
    if (backend.kind !== 'ssh-helper' || backend.ssh.helper === undefined) return view
    return { ...view, helper: await this.helperView(backend, backend.ssh.helper, resolved) }
  }

  /**
   * Run one command on one backend.
   *
   * The run is bounded three ways: its budget is the smaller of the request's
   * `timeoutMs` and `maxTimeoutMs`, each output stream keeps `maxOutputBytes`,
   * and the backend admits `concurrency` commands at once. A command that
   * exceeds its budget has its whole process range terminated. An ssh-exec run
   * probes its host first and executes nothing unless the probe reaches it.
   * @param backendId - the declared id.
   * @param request - program and arguments, budget, caller cancellation, and the proxy pool entry to leave through.
   * @returns the exit code, the bounded output, and the duration.
   * @throws {SecurityBackendError} with the code of the failed condition; `SECURITY_BACKEND_BUSY` is retryable.
   */
  async run(backendId: string, request: RunRequest): Promise<RunResult> {
    const backend = this.require(backendId)
    const invalid = requestError(request)
    if (invalid !== undefined) {
      throw new SecurityBackendError(`cinlan-security-backend: ${invalid}`, 'SECURITY_BACKEND_INVALID')
    }
    this.admit(backend, backendId)
    try {
      return await this.execute(backend, request)
    } finally {
      this.release(backendId)
    }
  }

  /**
   * Copy one file from this machine to a backend's final host.
   *
   * The chain is walked hop by hop first, the file is bounded by
   * `maxFileBytes` before and after the transfer, and nothing is written on a
   * jump host.
   * @param backendId - the declared id.
   * @param request - the local and remote paths, the budget, and caller cancellation.
   * @returns the bytes the local file holds and the duration.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the backend or its chain has no file
   * channel, `SECURITY_BACKEND_FILE_TOO_LARGE` when the file is above the bound, and the run codes for a refused chain.
   */
  async putFile(backendId: string, request: FileTransferRequest): Promise<FileTransferResult> {
    return this.transfer('put', backendId, request)
  }

  /**
   * Copy one file from a backend's final host to this machine.
   * @param backendId - the declared id.
   * @param request - the remote and local paths, the budget, and caller cancellation.
   * @returns the bytes the local file holds and the duration.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the backend or its chain has no file
   * channel, `SECURITY_BACKEND_FILE_TOO_LARGE` when the file is above the bound, and the run codes for a refused chain.
   */
  async getFile(backendId: string, request: FileTransferRequest): Promise<FileTransferResult> {
    return this.transfer('get', backendId, request)
  }

  /** Reserve one slot of a backend, or refuse when it admits no more operations at once. */
  private admit(backend: BackendDeclaration, backendId: string): void {
    const limit = backend.concurrency ?? this.config.maxConcurrentPerBackend
    const active = this.running.get(backendId) ?? 0
    if (active >= limit) {
      throw new SecurityBackendError(
        `backend "${backendId}" is running ${String(active)} command(s) and admits ${String(limit)} at a time; retry once one finishes`,
        'SECURITY_BACKEND_BUSY',
      )
    }
    this.running.set(backendId, active + 1)
  }

  /** Give back the slot one finished operation held. */
  private release(backendId: string): void {
    const now = this.running.get(backendId) ?? 1
    if (now <= 1) this.running.delete(backendId)
    else this.running.set(backendId, now - 1)
  }

  /** The declaration of one id, or the failure naming the ids that exist. */
  private require(backendId: string): BackendDeclaration {
    const backend = this.declared.get(backendId)
    if (backend !== undefined) return backend
    const known = [...this.declared.keys()]
    throw new SecurityBackendError(
      `backend "${backendId}" is not registered; ${known.length === 0 ? 'no backend is registered' : 'registered backends: ' + known.join(', ')}`,
      'SECURITY_BACKEND_UNKNOWN',
    )
  }

  /** Resolve one ssh target, turning a configuration failure into the service's own code. */
  private async resolve(target: SshBackendTarget): Promise<ResolvedSshTarget> {
    try {
      return await resolveSshTarget(target, this.config.sshConfigFile, this.config.connectTimeoutSec)
    } catch (error) {
      if (error instanceof SecurityBackendError) throw error
      throw new SecurityBackendError(
        `cannot read the OpenSSH configuration ${this.config.sshConfigFile}: ${describe(error)}`,
        'SECURITY_BACKEND_INVALID',
        { cause: error },
      )
    }
  }

  /**
   * The failure a spent budget or a cancelled call means, or undefined when
   * neither happened. A provider may report a terminated command as an ordinary
   * exit, so the budget is read again after the command settles.
   */
  private cancellation(
    backendId: string, timeoutMs: number, deadline: AbortSignal, caller: AbortSignal, cause?: unknown,
  ): Error | undefined {
    if (deadline.aborted) {
      return new SecurityBackendError(
        `backend "${backendId}" did not finish within ${String(timeoutMs)} ms and the command was terminated; `
        + 'raise "timeoutMs" or run a shorter command',
        'SECURITY_BACKEND_TIMEOUT',
        { cause },
      )
    }
    if (caller.aborted) {
      const reason: unknown = caller.reason
      if (reason instanceof Error) return reason
      return new SecurityBackendError(
        `the command on backend "${backendId}" was cancelled`, 'SECURITY_BACKEND_ABORTED', { cause },
      )
    }
    return undefined
  }

  /**
   * The command line one request runs: its own words, or those words behind
   * the wrapper of the pool entry the request names.
   * @param backend - the declared backend.
   * @param request - the request, whose `proxyEntryId` selects the entry.
   * @returns the command line to run on the final hop.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when the request names an entry the backend does not declare.
   */
  private command(backend: BackendDeclaration, request: RunRequest): readonly string[] {
    const entryId = request.proxyEntryId
    if (entryId === undefined) return request.argv
    const pool = backend.proxy
    const entry = pool === undefined ? undefined : findProxyEntry(pool, entryId)
    if (pool === undefined || entry === undefined) {
      throw new SecurityBackendError(
        `backend "${backend.id}" has no proxy entry "${entryId}": `
        + (pool === undefined ? 'it declares no proxy pool' : `its pool declares ${pool.entries.map(candidate => candidate.id).join(', ')}`)
        + '. Nothing ran.',
        'SECURITY_BACKEND_INVALID',
      )
    }
    return wrapArgv(pool, entry, request.argv)
  }

  /** Probe and run one command under one budget, classifying cancellation and timeout. */
  private async execute(backend: BackendDeclaration, request: RunRequest): Promise<RunResult> {
    // The pool entry is resolved before anything connects, so an entry the backend does not declare runs nothing.
    const argv = this.command(backend, request)
    const startedAt = Date.now()
    const timeoutMs = Math.min(request.timeoutMs, this.config.maxTimeoutMs)
    const deadline = AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([request.signal, deadline])
    try {
      let result: Omit<RunResult, 'durationMs'>
      if (backend.kind !== 'local' && backend.ssh !== undefined) {
        const resolved = await this.resolve(backend.ssh)
        // The forward is validated before any connection, so an unusable one opens nothing.
        if (request.forward !== undefined) forwardSpec(request.forward)
        if (backend.kind === 'ssh-helper' && request.forward !== undefined) {
          throw new SecurityBackendError(
            `backend "${backend.id}" has no reverse forward: the helper channel clears every forwarding, so the `
            + 'forward would not be opened. Run the command on an "ssh-exec" backend that reaches the same host.',
            'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
          )
        }
        // An unsupported combination is refused before the first probe: nothing connects on its behalf.
        if (backend.kind === 'ssh-helper') this.assertHelperChannel(backend, resolved)
        await this.verifyChain(backend.id, resolved, signal)
        this.ctx.logger.debug(
          'cinlan-security-backend: backend "%s" reached %s through %d hop(s) (%s, %s)',
          backend.id, resolved.destination, resolved.hops.length, resolved.chain, resolved.view.source,
        )
        result = backend.kind === 'ssh-helper'
          ? await runHelperCommand(await this.helperWorld(backend, resolved, signal), argv, {
            graceMs: this.config.graceMs,
            maxOutputBytes: this.config.maxOutputBytes,
            signal,
          })
          : await this.collect(
            execArgv(this.config.sshExecutable, resolved, argv, request.forward), signal,
          )
      } else {
        result = await this.collect(argv, signal)
      }
      const cancelled = this.cancellation(backend.id, timeoutMs, deadline, request.signal)
      if (cancelled !== undefined) throw cancelled
      return { ...result, durationMs: Date.now() - startedAt }
    } catch (error) {
      const cancelled = this.cancellation(backend.id, timeoutMs, deadline, request.signal, error)
      if (cancelled !== undefined) throw cancelled
      throw error
    }
  }

  /** The failure one probe verdict means for a single-hop backend, with ssh's own diagnostic. */
  private probeFailure(backendId: string, verdict: SshProbeVerdict, output: string | undefined): SecurityBackendError {
    const detail = output === undefined || output === '' ? '' : ` ssh reported: ${output}`
    switch (verdict) {
      case 'unknown-key':
        return new SecurityBackendError(
          `backend "${backendId}" refused the connection: the host key is not recorded and the backend's policy is strict. `
          + `Record the host key in known_hosts, or declare hostKeyPolicy "accept-new" for a lab host.${detail}`,
          'SECURITY_BACKEND_HOST_KEY_UNKNOWN',
        )
      case 'changed-key':
        return new SecurityBackendError(
          `backend "${backendId}" refused the connection: the host key differs from the recorded one. `
          + `Do not retry until the user has verified the host.${detail}`,
          'SECURITY_BACKEND_HOST_KEY_CHANGED',
        )
      default:
        return new SecurityBackendError(
          `backend "${backendId}" cannot reach its host; check that the host is reachable and that ssh can `
          + `authenticate without a prompt.${detail}`,
          'SECURITY_BACKEND_UNREACHABLE',
        )
    }
  }

  /**
   * Walk one chain hop by hop before anything runs on it.
   *
   * Every hop is probed on its own, through the hops in front of it, and its
   * verdict, its pinned fingerprint, and — for a hop OpenSSH reaches with its
   * own `-J` sub-connection — its effective ssh configuration decide whether
   * the chain may be used. A hop that cannot be read refuses the chain: nothing
   * runs on an unproved hop.
   * @param backendId - the declared id, named in every failure.
   * @param resolved - the resolved connection and chain.
   * @param signal - the run's cancellation and budget.
   * @throws {SecurityBackendError} the code of the hop that refused the chain.
   */
  private async verifyChain(backendId: string, resolved: ResolvedSshTarget, signal: AbortSignal): Promise<void> {
    for (const [index, hop] of resolved.hops.entries()) {
      if (hop.proxied) await this.verifyProxiedHop(backendId, resolved, index, signal)
      const probe = await this.collect(hopProbeArgv(this.config.sshExecutable, resolved, index), signal)
      // A nested probe prints the diagnostics of both hops; the final hop's own key is the last one.
      const nested = resolved.chain === 'nested' && hop.role === 'final'
      const verdict = classifyProbe(probe.exitCode, probe.stderr, nested ? undefined : hop.pin)
      if (verdict.verdict !== 'reachable') {
        throw resolved.hops.length > 1
          ? this.hopFailure(backendId, resolved, index, verdict.verdict, verdict.output)
          : this.probeFailure(backendId, verdict.verdict, verdict.output)
      }
      const offered = nested ? lastFingerprint(probe.stderr) : verdict.fingerprint
      if (hop.pin !== undefined && offered !== hop.pin) {
        throw resolved.hops.length > 1
          ? this.hopFailure(backendId, resolved, index, 'pin-mismatch', undefined)
          : new SecurityBackendError(
            `backend "${backendId}" refused the connection: the host offered ${offered === undefined ? 'no readable key' : 'the key ' + offered}, `
            + 'which is not the pinned fingerprint. Do not retry until the user has verified the host.',
            'SECURITY_BACKEND_HOST_KEY_CHANGED',
          )
      }
    }
  }

  /**
   * Read the effective ssh configuration of a hop OpenSSH reaches with its own
   * `-J` sub-connection, whose options this package cannot set: the hop must
   * forward no agent and must not accept an unrecorded host key.
   * @param backendId - the declared id, named in the failure.
   * @param resolved - the resolved connection and chain.
   * @param index - position of the hop in the chain.
   * @param signal - the run's cancellation and budget.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_HOP_UNTRUSTED` when the configuration cannot be read or refuses either rule.
   */
  private async verifyProxiedHop(
    backendId: string, resolved: ResolvedSshTarget, index: number, signal: AbortSignal,
  ): Promise<void> {
    const hop = resolved.hops[index]
    const answer = await this.collect([this.config.sshExecutable, '-G', hop?.spec ?? ''], signal)
    const lines = answer.stdout.split('\n').map(line => line.trim())
    const value = (key: string): string | undefined =>
      lines.find(line => line.toLowerCase().startsWith(key + ' '))?.slice(key.length + 1).trim()
    const agent = value('forwardagent')
    const strict = value('stricthostkeychecking')
    const where = `backend "${backendId}" refused hop ${String(index + 1)} of ${String(resolved.hops.length)} `
      + `(${hop?.role ?? 'final'} host "${hop?.spec ?? ''}")`
    if (answer.exitCode !== 0 || agent === undefined || strict === undefined) {
      throw new SecurityBackendError(
        `${where}: the effective ssh configuration of that hop could not be read, so its host-key and agent-forwarding `
        + 'settings are unknown. Nothing ran.',
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
    if (agent !== 'no') {
      throw new SecurityBackendError(
        `${where}: its effective ssh configuration forwards the authentication agent (forwardagent ${agent}), which this `
        + 'chain forbids. Turn agent forwarding off for that host in the OpenSSH configuration.',
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
    if (strict === 'no' || strict === 'off') {
      throw new SecurityBackendError(
        `${where}: its effective ssh configuration accepts an unrecorded host key (stricthostkeychecking ${strict}). `
        + 'Record that host key, or set StrictHostKeyChecking to yes or ask for that host.',
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
  }

  /** The failure one hop of a multi-hop chain means, naming the hop and what it lacks. */
  private hopFailure(
    backendId: string, resolved: ResolvedSshTarget, index: number,
    verdict: SshProbeVerdict | 'pin-mismatch', output: string | undefined,
  ): SecurityBackendError {
    const hop = resolved.hops[index]
    const where = `backend "${backendId}" refused hop ${String(index + 1)} of ${String(resolved.hops.length)} `
      + `(${hop?.role ?? 'final'} host "${hop?.destination ?? ''}")`
    const detail = output === undefined || output === '' ? '' : ` ssh reported: ${output}`
    if (verdict === 'pin-mismatch') {
      return new SecurityBackendError(
        `${where}: the host offered a key whose fingerprint is not the pinned one, or offered none that could be read. `
        + 'Nothing ran.',
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
    if (verdict === 'changed-key') {
      return new SecurityBackendError(
        `${where}: the host key differs from the recorded one. Do not retry until the user has verified that host.${detail}`,
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
    if (verdict === 'unknown-key') {
      return new SecurityBackendError(
        `${where}: the host key is not recorded and that hop's policy is strict. Record the host key in known_hosts, `
        + `or declare hostKeyPolicy "accept-new" for a lab host.${detail}`,
        'SECURITY_BACKEND_HOP_UNTRUSTED',
      )
    }
    if (resolved.chain === 'nested' && hop?.role === 'final') {
      return new SecurityBackendError(
        `${where}: the final host did not answer through the jump host's login shell, so this chain cannot tell an `
        + 'unreachable host from a shell that does not parse POSIX quoting. Nothing ran. Use a jump host that supports '
        + `"-J", or check that host and retry.${detail}`,
        'SECURITY_BACKEND_NESTED_UNSUPPORTED',
      )
    }
    return new SecurityBackendError(
      `${where}: the host could not be reached; check that it is reachable and that ssh can authenticate without a `
      + `prompt.${detail}`,
      'SECURITY_BACKEND_HOP_UNREACHABLE',
    )
  }

  /** Move one file under one budget, after the chain has been walked. */
  private async transfer(
    direction: 'put' | 'get', backendId: string, request: FileTransferRequest,
  ): Promise<FileTransferResult> {
    const backend = this.require(backendId)
    const invalid = transferError(request)
    if (invalid !== undefined) {
      throw new SecurityBackendError(`cinlan-security-backend: ${invalid}`, 'SECURITY_BACKEND_INVALID')
    }
    if (backend.kind === 'local' || backend.ssh === undefined) {
      throw new SecurityBackendError(
        `backend "${backendId}" has no file channel: it is this machine, so copy the file here directly.`,
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    const resolved = await this.resolve(backend.ssh)
    if (backend.kind === 'ssh-helper') {
      return this.transferThroughHelper(direction, backend, resolved, request)
    }
    if (resolved.chain === 'nested') {
      throw new SecurityBackendError(
        `backend "${backendId}" has no file channel: its chain logs in to the jump host, and a transfer would have to `
        + 'land the file on that jump host. Use a chain that reaches the host with "-J", or copy the file by hand.',
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    if (direction === 'put') await this.boundedFile(backendId, request.localPath, false)
    const startedAt = Date.now()
    const timeoutMs = Math.min(request.timeoutMs ?? this.config.maxTimeoutMs, this.config.maxTimeoutMs)
    const deadline = AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([request.signal, deadline])
    this.admit(backend, backendId)
    try {
      await this.verifyChain(backendId, resolved, signal)
      const result = await this.collect(
        scpArgv(this.config.scpExecutable, resolved, direction, request.localPath, request.remotePath), signal,
      )
      const cancelled = this.cancellation(backendId, timeoutMs, deadline, request.signal)
      if (cancelled !== undefined) throw cancelled
      if (result.exitCode !== 0) {
        throw new SecurityBackendError(
          `the file transfer on backend "${backendId}" did not complete (scp exited ${String(result.exitCode)}). `
          + result.stderr.trim(),
          'SECURITY_BACKEND_FILE_TRANSFER_FAILED',
        )
      }
      const bytes = await this.boundedFile(backendId, request.localPath, direction === 'get')
      return { bytes, durationMs: Date.now() - startedAt }
    } catch (error) {
      const cancelled = this.cancellation(backendId, timeoutMs, deadline, request.signal, error)
      if (cancelled !== undefined) throw cancelled
      throw error
    } finally {
      this.release(backendId)
    }
  }

  /**
   * Read one local file's size and hold it to the per-transfer bound.
   * @param backendId - the declared id, named in the failure.
   * @param path - the local path.
   * @param removeWhenOver - whether the file is one this call wrote and may be removed when it is above the bound.
   * @returns the file's size in bytes.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when the path is not a readable file and
   * `SECURITY_BACKEND_FILE_TOO_LARGE` when it is above `maxFileBytes`.
   */
  private async boundedFile(backendId: string, path: string, removeWhenOver: boolean): Promise<number> {
    let size: number
    try {
      const info = await stat(path)
      if (!info.isFile()) throw new Error('it is not a regular file')
      size = info.size
    } catch (error) {
      throw new SecurityBackendError(
        `cinlan-security-backend: cannot read the local file ${JSON.stringify(path)}: ${describe(error)}`,
        'SECURITY_BACKEND_INVALID',
        { cause: error },
      )
    }
    if (size > this.config.maxFileBytes) {
      if (removeWhenOver) {
        // The file is one this call wrote; a removal that fails does not change the refusal.
        await unlink(path).catch((error: unknown) => {
          this.ctx.logger.warn(
            'cinlan-security-backend: could not remove the oversized file %s: %s', path, describe(error),
          )
        })
      }
      throw new SecurityBackendError(
        `the file ${JSON.stringify(path)} holds ${String(size)} bytes, above the ${String(this.config.maxFileBytes)} `
        + `bytes one transfer may move on backend "${backendId}". Split it, or raise "maxFileBytes".`,
        'SECURITY_BACKEND_FILE_TOO_LARGE',
      )
    }
    return size
  }

  /**
   * Move one file through the helper channel's remote filesystem.
   *
   * The chain is walked first, the local file is bounded before it is read,
   * and the remote file is bounded before it is transferred.
   * @param direction - whether the file goes to the final host or comes from it.
   * @param backend - the declared backend.
   * @param resolved - the resolved connection and chain.
   * @param request - the local and remote paths, the budget, and caller cancellation.
   * @returns the bytes the local file holds and the duration.
   * @throws {SecurityBackendError} the code of the refused chain, the bound, or the failed transfer.
   */
  private async transferThroughHelper(
    direction: 'put' | 'get', backend: BackendDeclaration, resolved: ResolvedSshTarget, request: FileTransferRequest,
  ): Promise<FileTransferResult> {
    const backendId = backend.id
    // The declaration is refused before the local file is touched and before anything connects.
    this.assertHelperChannel(backend, resolved)
    if (direction === 'put') await this.boundedFile(backendId, request.localPath, false)
    const startedAt = Date.now()
    const timeoutMs = Math.min(request.timeoutMs ?? this.config.maxTimeoutMs, this.config.maxTimeoutMs)
    const deadline = AbortSignal.timeout(timeoutMs)
    const signal = AbortSignal.any([request.signal, deadline])
    this.admit(backend, backendId)
    try {
      this.assertHelperChannel(backend, resolved)
      await this.verifyChain(backendId, resolved, signal)
      const world = await this.helperWorld(backend, resolved, signal)
      let bytes: number
      if (direction === 'put') {
        const data = await readFile(request.localPath)
        await putHelperFile(world, request.remotePath, data, signal)
        bytes = data.byteLength
      } else {
        const data = await getHelperFile(world, request.remotePath, this.config.maxFileBytes, signal)
        await writeFile(request.localPath, data)
        bytes = await this.boundedFile(backendId, request.localPath, true)
      }
      const cancelled = this.cancellation(backendId, timeoutMs, deadline, request.signal)
      if (cancelled !== undefined) throw cancelled
      return { bytes, durationMs: Date.now() - startedAt }
    } catch (error) {
      const cancelled = this.cancellation(backendId, timeoutMs, deadline, request.signal, error)
      if (cancelled !== undefined) throw cancelled
      throw helperError(error, backendId)
    } finally {
      this.release(backendId)
    }
  }

  /**
   * Refuse a declaration the helper channel cannot carry, before anything connects.
   *
   * Every caller states this before it walks the chain, and the world itself
   * states it again in the operation that opens the connection, so no path can
   * reach a helper through a connection other than the declared one.
   * @param backend - the declared backend.
   * @param resolved - the resolved connection and chain.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED` when the channel cannot carry the declaration.
   */
  private assertHelperChannel(backend: BackendDeclaration, resolved: ResolvedSshTarget): void {
    const target = backend.ssh
    const unsupported = target === undefined ? undefined : helperUnsupportedReason(target, resolved)
    if (unsupported !== undefined) {
      throw new SecurityBackendError(
        `backend "${backend.id}" cannot use the helper channel: ${unsupported} Nothing ran.`,
        'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED',
      )
    }
  }

  /**
   * The open helper world of one backend, established on first use.
   *
   * The world is created only here, after the caller has walked the chain, and
   * only for a connection the official channel can carry; a declaration it
   * cannot carry is refused instead of downgraded to the official defaults.
   * @param backend - the declared backend.
   * @param resolved - the resolved connection and chain.
   * @param signal - the caller's cancellation and budget.
   * @returns the open world.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED` when the channel cannot carry the
   * declared connection, and the helper codes when no matching helper answers.
   */
  private helperWorld(backend: BackendDeclaration, resolved: ResolvedSshTarget, signal: AbortSignal): Promise<HelperWorld> {
    const target = backend.ssh
    const declaration = target?.helper
    if (target === undefined || declaration === undefined) {
      throw new SecurityBackendError(
        `backend "${backend.id}" declares no helper facts`, 'SECURITY_BACKEND_INVALID',
      )
    }
    this.assertHelperChannel(backend, resolved)
    const existing = this.worlds.get(backend.id)
    if (existing !== undefined) return existing
    signal.throwIfAborted()
    const pending = createHelperWorld({
      host: resolved.destination,
      declaration,
      requestTimeoutMs: this.config.helperRequestTimeoutMs,
    }).catch((error: unknown) => {
      // A world that never opened must not be reused; the next call tries again.
      if (this.worlds.get(backend.id) === pending) this.worlds.delete(backend.id)
      throw helperError(error, backend.id)
    })
    this.worlds.set(backend.id, pending)
    return pending
  }

  /**
   * Read one backend's helper facts for `describe()`, opening the channel when it is not open yet.
   * @param backend - the declared backend.
   * @param declaration - its declared helper facts.
   * @param resolved - the resolved connection and chain.
   * @returns what the read learned; an unreadable helper is never reported as ready.
   */
  private async helperView(
    backend: BackendDeclaration, declaration: SshHelperDeclaration, resolved: ResolvedSshTarget,
  ): Promise<HelperView> {
    const facts = { launch: declaration.launch.kind, helperHash: declaration.helperHash, capabilities: [] as readonly HelperCapability[] }
    const unsupported = backend.ssh === undefined ? undefined : helperUnsupportedReason(backend.ssh, resolved)
    if (unsupported !== undefined) {
      // The channel cannot carry this declaration, so no connection is opened to learn anything about the helper.
      return { ...facts, state: 'unknown', detail: unsupported }
    }
    try {
      const signal = AbortSignal.timeout(this.config.helperRequestTimeoutMs)
      await this.verifyChain(backend.id, resolved, signal)
      const world = await this.helperWorld(backend, resolved, signal)
      return {
        ...facts,
        state: 'ready',
        capabilities: HELPER_CAPABILITIES,
        detail: `the helper answered on ${world.platform} with Node ${world.nodeVersion} and its digest matched`,
      }
    } catch (error) {
      const failure = helperError(error, backend.id)
      const state = failure.code === 'SECURITY_BACKEND_HELPER_MISMATCH' ? 'mismatch'
        : failure.code === 'SECURITY_BACKEND_HELPER_UNAVAILABLE' ? 'unavailable'
          : 'unknown'
      return { ...facts, state, detail: failure.message }
    }
  }

  /**
   * Close every persistent terminal channel this service owns, or only one backend's channels.
   * @param backendId - the backend whose channels close, or undefined for every channel.
   * @returns after every closed channel's process range is gone.
   */
  private async closeTerminals(backendId?: string): Promise<void> {
    const channels = [...this.terminals].filter(channel => backendId === undefined || channel.backendId === backendId)
    const settled = await Promise.allSettled(channels.map(channel => channel.close('closed')))
    for (const outcome of settled) {
      if (outcome.status === 'rejected') {
        this.ctx.logger.warn('cinlan-security-backend: a persistent terminal did not close cleanly: %s', describe(outcome.reason))
      }
    }
  }

  /**
   * Open one persistent terminal channel on one backend.
   *
   * The channel is a service capability: no tool of this package exposes it to
   * a model. An `ssh-helper` backend opens the official remote terminal of its
   * helper channel; an `ssh-exec` backend starts `ssh -t` through the official
   * subprocess seam, so the terminal is a managed process range and never a
   * bare child process. Both walk the chain first, and a nested chain is
   * refused. The channel counts against the backend's concurrency limit until
   * it is closed, and the service closes every channel it owns when it unloads.
   * @param backendId - the declared id.
   * @param options - dimensions, terminal type, caller cancellation, and an optional lifetime.
   * @returns the managed channel.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` for an unusable request,
   * `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the backend or its chain has no persistent terminal,
   * `SECURITY_BACKEND_BUSY` when the backend admits no more operations, and the run codes for a refused chain.
   */
  async openTerminal(backendId: string, options: OpenTerminalOptions): Promise<SecurityTerminalHandle> {
    const backend = this.require(backendId)
    const invalid = terminalOptionsError(options)
    if (invalid !== undefined) {
      throw new SecurityBackendError(`cinlan-security-backend: ${invalid}`, 'SECURITY_BACKEND_INVALID')
    }
    if (backend.kind === 'local' || backend.ssh === undefined) {
      throw new SecurityBackendError(
        `backend "${backendId}" is this machine, so it needs no security terminal channel: use the terminal service `
        + 'of the host directly.',
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    const resolved = await this.resolve(backend.ssh)
    // A nested chain is refused here, before any connection is opened.
    const argv = terminalArgv(this.config.sshExecutable, resolved)
    const timeoutMs = options.timeoutMs === undefined ? undefined : Math.min(options.timeoutMs, this.config.maxTimeoutMs)
    const signal = timeoutMs === undefined ? options.signal : AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
    this.admit(backend, backendId)
    let terminal: SubprocessTerminalHandle
    try {
      if (backend.kind === 'ssh-helper') this.assertHelperChannel(backend, resolved)
      await this.verifyChain(backend.id, resolved, signal)
      if (backend.kind === 'ssh-helper') {
        const world = await this.helperWorld(backend, resolved, signal)
        const environment = await world.subprocess.terminalEnvironment(signal)
        if (environment.defaultShell === undefined) {
          throw new SecurityBackendError(
            `backend "${backendId}" has no persistent terminal: its host names no default shell for the helper to `
            + 'start. Run single commands on it instead.',
            'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
          )
        }
        terminal = await openHelperTerminal(world, {
          argv: [environment.defaultShell],
          rows: options.rows,
          cols: options.cols,
          terminalType: options.terminalType,
          graceMs: this.config.graceMs,
          signal,
        })
      } else {
        terminal = await this.ctx.subprocess.spawnTerminal({
          argv,
          cwd: process.cwd(),
          rows: options.rows,
          cols: options.cols,
          terminalType: options.terminalType,
          graceMs: this.config.graceMs,
          signal,
        })
      }
    } catch (error) {
      this.release(backendId)
      throw helperError(error, backendId)
    }
    const channel = new TerminalChannel(terminal, {
      id: `security-terminal-${String(++this.nextTerminal)}`,
      backendId,
      signal: options.signal,
      ...timeoutMs === undefined ? {} : { timeoutMs },
      release: () => {
        this.terminals.delete(channel)
        this.release(backendId)
      },
    })
    this.terminals.add(channel)
    this.ctx.logger.info(
      'cinlan-security-backend: opened persistent terminal "%s" on backend "%s" (pid %d)',
      channel.id, backendId, channel.pid,
    )
    return channel
  }

  /**
   * Close every dynamic-forward tunnel this service owns, or only one backend's tunnels.
   * @param backendId - the backend whose tunnels close, or undefined for every tunnel.
   * @returns after every closed tunnel's process range is gone.
   */
  private async closeTunnels(backendId?: string): Promise<void> {
    const channels = [...this.tunnels].filter(channel => backendId === undefined || channel.backendId === backendId)
    const settled = await Promise.allSettled(channels.map(channel => channel.close()))
    for (const outcome of settled) {
      if (outcome.status === 'rejected') {
        this.ctx.logger.warn('cinlan-security-backend: a dynamic-forward tunnel did not close cleanly: %s', describe(outcome.reason))
      }
    }
  }

  /**
   * Open one dynamic-forward tunnel to one backend's final host.
   *
   * The tunnel is a loopback SOCKS endpoint on this machine whose connections
   * leave from that host: a command that runs here reaches the target from
   * there. The chain is walked first, exactly as a run walks it, and nothing is
   * opened unless every hop answers. The local port is one the operating
   * system names as free; the client is started with
   * `ExitOnForwardFailure=yes`, so a client that cannot bind it exits, and the
   * tunnel is ready only once that port accepts a connection while the client
   * is still running. A tunnel that never becomes ready has its whole process
   * range terminated. The tunnel counts against the backend's concurrency
   * limit until `close()` settles, and the service closes every tunnel it owns
   * when it unloads or when the backend's declaration is withdrawn.
   * @param backendId - the declared id of an `ssh-exec` backend whose chain is not nested.
   * @param options - caller cancellation and the readiness budget.
   * @returns the managed tunnel.
   * @throws {SecurityBackendError} `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the backend or its chain has no
   * tunnel, `SECURITY_BACKEND_BUSY` when the backend admits no more operations, `SECURITY_BACKEND_TUNNEL_FAILED`
   * when the tunnel did not become ready, and the run codes for a refused chain.
   */
  async openTunnel(backendId: string, options: OpenTunnelOptions = {}): Promise<SecurityTunnel> {
    const backend = this.require(backendId)
    if (backend.kind === 'local' || backend.ssh === undefined) {
      throw new SecurityBackendError(
        `backend "${backendId}" is this machine, so a tunnel to it would send this machine's traffic back through `
        + 'itself. Name a backend on another host.',
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    if (backend.kind === 'ssh-helper') {
      throw new SecurityBackendError(
        `backend "${backendId}" has no dynamic-forward tunnel: its helper channel builds its own ssh command line, `
        + 'which states no local forward. Use an "ssh-exec" backend that reaches the same host.',
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    const resolved = await this.resolve(backend.ssh)
    // A nested chain is refused here, before any connection is opened.
    if (resolved.chain === 'nested') {
      throw new SecurityBackendError(
        `backend "${backendId}" has no dynamic-forward tunnel: its chain logs in to the jump host, whose login shell `
        + 'would have to run the forwarding client. Use a chain that reaches the host with "-J".',
        'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
      )
    }
    const timeoutMs = Math.min(options.timeoutMs ?? this.config.tunnelTimeoutMs, this.config.tunnelTimeoutMs)
    const caller = options.signal ?? new AbortController().signal
    const deadline = AbortSignal.any([caller, AbortSignal.timeout(timeoutMs)])
    const diagnostics = new BoundedText(this.config.maxOutputBytes)
    this.admit(backend, backendId)
    let handle: SubprocessHandle | undefined
    try {
      await this.verifyChain(backend.id, resolved, deadline)
      const localPort = await freeLoopbackPort()
      handle = await this.startTunnel(tunnelArgv(this.config.sshExecutable, resolved, localPort), caller, diagnostics)
      const exited = new AbortController()
      void handle.done.then(() => { exited.abort() }, () => { exited.abort() })
      const ready = await waitForLoopbackPort(localPort, AbortSignal.any([deadline, exited.signal]))
      if (!ready || exited.signal.aborted) {
        await this.stopTunnel(handle)
        handle = undefined
        const reported = diagnostics.finish().text.trim()
        const why = exited.signal.aborted
          ? 'its ssh client exited before the local port accepted a connection'
          : `the local port did not accept a connection within ${String(timeoutMs)} ms`
        throw new SecurityBackendError(
          `the tunnel to backend "${backendId}" failed: ${why}. Nothing was forwarded.`
          + (reported === '' ? '' : ` ssh reported: ${reported}`),
          'SECURITY_BACKEND_TUNNEL_FAILED',
        )
      }
      const channel = new TunnelChannel(handle, {
        id: `security-tunnel-${String(++this.nextTunnel)}`,
        backendId,
        localPort,
        signal: caller,
        release: () => {
          this.tunnels.delete(channel)
          this.release(backendId)
        },
      })
      this.tunnels.add(channel)
      this.ctx.logger.info(
        'cinlan-security-backend: opened tunnel "%s" to backend "%s" on 127.0.0.1:%d',
        channel.id, backendId, localPort,
      )
      return channel
    } catch (error) {
      if (handle !== undefined) await this.stopTunnel(handle)
      this.release(backendId)
      if (deadline.aborted && !caller.aborted
        && !(error instanceof SecurityBackendError && error.code === 'SECURITY_BACKEND_TUNNEL_FAILED')) {
        throw new SecurityBackendError(
          `the tunnel to backend "${backendId}" was not ready within ${String(timeoutMs)} ms and was terminated. `
          + 'Raise "tunnelTimeoutMs", or check that the host accepts the connection.',
          'SECURITY_BACKEND_TUNNEL_FAILED',
          { cause: error },
        )
      }
      throw error
    }
  }

  /** Start one tunnel's ssh client through the subprocess seam and keep its diagnostics. */
  private async startTunnel(
    argv: readonly string[], signal: AbortSignal, diagnostics: BoundedText,
  ): Promise<SubprocessHandle> {
    const program = argv[0] ?? ''
    let handle: SubprocessHandle
    try {
      const executable = await this.ctx.subprocess.resolveExecutable(program, undefined, signal)
      handle = this.ctx.subprocess.spawn({
        argv: [executable, ...argv.slice(1)],
        cwd: process.cwd(),
        stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
        graceMs: this.config.graceMs,
        signal,
      })
    } catch (error) {
      throw new SecurityBackendError(
        `cannot start ${JSON.stringify(program)}: ${describe(error)}`, 'SECURITY_BACKEND_SPAWN_FAILED', { cause: error },
      )
    }
    for (const stream of [handle.stdout, handle.stderr]) {
      // A pipe failure is reported by the process outcome; the listener keeps the stream from throwing unhandled.
      stream?.on('error', () => { /* the outcome of the client carries the failure */ })
      stream?.on('data', (chunk: Buffer | string) => { diagnostics.append(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)) })
    }
    return handle
  }

  /** Terminate one tunnel's process range and wait until nothing of it remains. */
  private async stopTunnel(handle: SubprocessHandle): Promise<void> {
    handle.terminate()
    try {
      await handle.waitForExit()
    } catch (error) {
      this.ctx.logger.warn(
        'cinlan-security-backend: a tunnel process range could not be observed while it was stopped: %s', describe(error),
      )
    }
  }

  /** Start one command through the subprocess seam and capture its bounded output. */
  private async collect(argv: readonly string[], signal: AbortSignal): Promise<Omit<RunResult, 'durationMs'>> {
    const program = argv[0] ?? ''
    let handle: SubprocessHandle
    try {
      const executable = await this.ctx.subprocess.resolveExecutable(program, undefined, signal)
      handle = this.ctx.subprocess.spawn({
        argv: [executable, ...argv.slice(1)],
        cwd: process.cwd(),
        stdio: { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
        graceMs: this.config.graceMs,
        signal,
      })
    } catch (error) {
      throw new SecurityBackendError(
        `cannot start ${JSON.stringify(program)}: ${describe(error)}`, 'SECURITY_BACKEND_SPAWN_FAILED', { cause: error },
      )
    }
    const stdout = new BoundedText(this.config.maxOutputBytes)
    const stderr = new BoundedText(this.config.maxOutputBytes)
    for (const [stream, sink] of [[handle.stdout, stdout], [handle.stderr, stderr]] as const) {
      // A pipe failure is reported by the process outcome; the listener keeps the stream from throwing unhandled.
      stream?.on('error', () => { /* the outcome of the command carries the failure */ })
      stream?.on('data', (chunk: Buffer | string) => { sink.append(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)) })
    }
    let outcome
    try {
      outcome = await handle.done
    } catch (error) {
      throw new SecurityBackendError(
        `the command ${JSON.stringify(program)} could not be run to completion: ${describe(error)}`,
        'SECURITY_BACKEND_SPAWN_FAILED',
        { cause: error },
      )
    }
    const out = stdout.finish()
    const err = stderr.finish()
    return { exitCode: outcome.exitCode, stdout: out.text, stderr: err.text, truncated: out.truncated || err.truncated }
  }
}

export default CinlanSecurityBackend
