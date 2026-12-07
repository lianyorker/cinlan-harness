/**
 * Host service behind the `cinlanMcpSsh` Remote namespace: the SSH host list a settings section shows, the host
 * probe that classifies reachability and host-key state, the pinned host-key file SSH connections consult, and the
 * SSH-transport MCP servers this package registers with the MCP manager. The service runs `ssh` through the
 * subprocess seam and never through a shell.
 *
 * Service package (default-exports the service class). The browser half in `src/client/` ships in the same package.
 *
 * @module @cinlan/clh-cinlan-mcp-ssh
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { Service, type Context, type Volatile } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import { clhPath } from '@cinlan/clh-home-paths'
import { discoverSshHosts } from '@cinlan/clh-ssh-config'
import type { SubprocessHandle, SubprocessOutputReader } from '@cinlan/clh-subprocess'
import type { McpServerRegistration } from '@cinlan/clh-mcp-manager'
// Side-effect type imports: the manager this package registers SSH servers with, and the Loader's volatile events.
import type {} from '@cinlan/clh-mcp-manager'
import type {} from '@cinlan/cordis-plugin-loader'
import { classifyProbe, isFingerprint, remoteCommand, sshOptionError } from './ssh-command.ts'
import type { SshHostView, SshManualHost, SshMcpServer, SshProbeResult } from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the `cinlanMcpSsh` Remote namespace and of the SSH-transport MCP servers. */
    cinlanMcpSsh: CinlanMcpSsh
  }
}

/** Settings this package exposes while the Host runs; the Settings page edits them through the shared configuration form. */
export interface Config {
  /** ssh executable name or path, resolved by the active subprocess provider; the MCP manager starts the same executable. */
  readonly sshExecutable: string
  /** OpenSSH client configuration the host list reads. */
  readonly sshConfigFile: string
  /** Maximum captured stdout or stderr bytes for one ssh run. */
  readonly maxOutputBytes: number
  /** Milliseconds allowed for graceful ssh termination. */
  readonly graceMs: number
  /** Wall-clock bound of one ssh run; a stalled host counts as unreachable. */
  readonly probeTimeoutMs: number
  /** Seconds ssh waits for a TCP connection before it fails. */
  readonly connectTimeoutSec: Volatile<number>
  /** Seconds between keepalive messages; 0 sends none. */
  readonly keepaliveSec: Volatile<number>
  /** Host an SSH-transport MCP server form selects by default; blank selects none. */
  readonly defaultHost: Volatile<string>
  /** Extra `-o` options for every connection, one per row, as `Keyword=value`. */
  readonly extraSshOptions: Volatile<readonly string[]>
  /**
   * `confirm` connects to an unpinned host only when its key is already recorded by the user;
   * `pin` records an unknown key on first use.
   */
  readonly unknownKeyPolicy: Volatile<'confirm' | 'pin'>
  /** A host whose key differs from the recorded or pinned one is refused; no other policy exists. */
  readonly changedKeyPolicy: Volatile<'reject'>
  /** Pinned host-key fingerprints by alias, as OpenSSH prints them: `SHA256:…`. */
  readonly hostKeyPins: Volatile<Readonly<Record<string, string>>>
  /** Hosts added by hand beside the OpenSSH configuration. */
  readonly manualHosts: Volatile<readonly SshManualHost[]>
  /** SSH-transport MCP servers by server name; an enabled server is registered with the MCP manager. */
  readonly sshServers: Volatile<Readonly<Record<string, SshMcpServer>>>
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  sshExecutable?: string
  sshConfigFile?: string
  maxOutputBytes?: number
  graceMs?: number
  probeTimeoutMs?: number
  connectTimeoutSec?: number
  keepaliveSec?: number
  defaultHost?: string
  extraSshOptions?: readonly string[]
  unknownKeyPolicy?: 'confirm' | 'pin'
  changedKeyPolicy?: 'reject'
  hostKeyPins?: Record<string, string>
  manualHosts?: readonly SshManualHost[]
  sshServers?: Record<string, SshMcpServer>
}

/** An alias a connection may name: letters, digits, dots, underscores, and hyphens, never a leading hyphen. */
const ALIAS = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

/** `user@host:port` of a manual host; the user and the port are optional. */
const TARGET = /^(?:[A-Za-z0-9._-]+@)?[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/

/** The MCP manager's server-name rule, so a refusal names the key before the manager would. */
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/

/** One bounded ssh run. */
interface SshRun {
  readonly exitCode: number | null
  readonly stderr: string
}

/** Read a collected stream's text. */
function textOf(reader: SubprocessOutputReader | undefined): string {
  return reader === undefined ? '' : reader.readFrom(0).text
}

/**
 * The SSH settings and MCP-over-SSH service. Probes run independently of each other; registrations serialize on one
 * tail so two reconciles cannot interleave one server's unregister and register.
 */
export class CinlanMcpSsh extends TypertRemoteService {
  static inject = ['subprocess', 'mcpManager']

  /** Schema for {@link Config}; Settings exposes the volatile fields. */
  static Config = z.object({
    sshExecutable: z.string().default('ssh'),
    sshConfigFile: z.string().default(join(homedir(), '.ssh', 'config')),
    maxOutputBytes: z.number().step(1).min(1).default(64 * 1024),
    graceMs: z.number().step(1).min(1).default(2000),
    probeTimeoutMs: z.number().step(1).min(1000).max(120000).default(30000),
    connectTimeoutSec: z.number().step(1).min(1).max(600).default(10).volatile(),
    keepaliveSec: z.number().step(1).min(0).max(3600).default(30).volatile(),
    defaultHost: z.string().default('').volatile(),
    extraSshOptions: z.array(z.string()).default([]).volatile(),
    unknownKeyPolicy: z.union(['confirm', 'pin']).default('confirm').volatile(),
    changedKeyPolicy: z.union(['reject']).default('reject').volatile(),
    hostKeyPins: z.dict(z.string()).default({}).volatile(),
    manualHosts: z.array(z.object({
      alias: z.string().required(),
      target: z.string().required(),
      label: z.string(),
      identityFile: z.string(),
      proxyJump: z.string(),
    })).default([]).volatile(),
    sshServers: z.dict(z.object({
      host: z.string().required(),
      command: z.string().required(),
      args: z.array(z.string()).default([]),
      env: z.dict(z.string()).default({}),
      enabled: z.boolean().default(true),
      startupTimeoutMs: z.number().step(1).min(1).max(2_147_483_647).default(60_000),
      toolLoading: z.union(['eager', 'on-demand']).default('eager'),
    })).default({}).volatile(),
  }) as z<ConfigInput, Config>

  /** Disposers of the servers registered with the MCP manager, by server name. */
  private readonly registered = new Map<string, () => void>()
  /** The derived entry each registered server was registered with, as JSON, for change detection. */
  private readonly registeredEntries = new Map<string, string>()
  /** Serializes reconciles so one server is never unregistered and registered by two runs at once. */
  private tail: Promise<unknown> = Promise.resolve()
  private readonly pinsFile = clhPath('state', 'cinlan-mcp-ssh', 'known_hosts')

  /**
   * @param ctx - Host context carrying the subprocess seam and the MCP manager.
   * @param config - deployment executable names, limits, and the live settings.
   */
  constructor(ctx: Context, public config: Config) {
    super(ctx, 'cinlanMcpSsh')
    // The first reconcile follows construction; the service's teardown unregisters every server it registered.
    queueMicrotask(() => { void this.reconcile() })
  }

  /** Validate the settings at every write and reconcile the registered servers until the service is disposed. */
  /** Watch the settings for changes; teardown unregisters every server the service registered. */
  *[Service.init](): Generator<() => Promise<void> | void, void, void> {
    yield () => {
      for (const dispose of [...this.registered.values()]) dispose()
      this.registered.clear()
      this.registeredEntries.clear()
    }
    const owner = this.ctx.fiber
    this.ctx.on('internal/config', (fiber, next) => {
      const raw: unknown = next()
      if (fiber === owner) CinlanMcpSsh.validateConfig(CinlanMcpSsh.Config(raw as ConfigInput))
      return raw
    })
    this.ctx.on('loader/volatile-update', () => { void this.reconcile() })
  }

  /**
   * List the hosts the SSH settings section shows: every concrete alias of the OpenSSH configuration with its
   * resolved `user@host:port` and `ProxyJump`, then the manual hosts. The configuration is read on every call, so
   * a change to the file or its Include files is visible at the next call.
   * @param signal - caller cancellation.
   * @returns the hosts in configuration order, then manual order.
   */
  @Remote
  async listHosts(signal: AbortSignal): Promise<SshHostView[]> {
    signal.throwIfAborted()
    const hosts = await discoverSshHosts(this.config.sshConfigFile, { optional: true, directories: new Set<string>() })
    const config = hosts.map((host): SshHostView => {
      const { alias, options } = host
      const target = (options.user === undefined ? '' : options.user + '@') + (options.hostName ?? alias) + (options.port === undefined ? '' : ':' + String(options.port))
      const optional = {
        ...options.proxyJump === undefined ? {} : { proxyJump: options.proxyJump },
        ...options.identityFile === undefined ? {} : { identityFile: options.identityFile },
      }
      return { alias, target, ...optional, source: 'config' }
    })
    const manual = this.config.manualHosts.get().filter(host => !hosts.some(entry => entry.alias === host.alias))
    return [...config, ...manual.map((host): SshHostView => ({
      alias: host.alias, target: host.target, source: 'manual',
      ...host.label === undefined ? {} : { label: host.label },
      ...host.identityFile === undefined ? {} : { identityFile: host.identityFile },
      ...host.proxyJump === undefined ? {} : { proxyJump: host.proxyJump },
    }))]
  }

  /**
   * Probe one host by running `true` over SSH in batch mode.
   * @param alias - an alias the host list shows.
   * @param signal - caller cancellation.
   * @returns `reachable`, `unknown-key` with the offered fingerprint, `changed-key`, or `unreachable` with ssh's output.
   * @throws when the alias is unknown, ssh cannot be resolved, or the run fails outside the connection itself.
   */
  @Remote
  async probeHost(alias: string, signal: AbortSignal): Promise<SshProbeResult> {
    const startedAt = Date.now()
    const destination = this.destinationOf(alias)
    const pinned = this.pinOf(alias)
    const probe = await this.run(destination, [...this.connectionOptions(alias, pinned !== undefined), '-v'], ['true'], signal)
    return { ...classifyProbe(probe.exitCode, probe.stderr, pinned), durationMs: Date.now() - startedAt }
  }

  /**
   * Refuse settings the service could not act on, naming the field a settings write would show: a reserved extra
   * option, a malformed alias, target, or fingerprint, a duplicate manual alias, an invalid server name, an SSH server
   * without a command, or a server naming no valid host alias.
   * @param config - resolved settings.
   * @throws when one of those settings is not a value the service can act on.
   */
  static validateConfig(config: Config): void {
    for (const line of config.extraSshOptions.get()) {
      const error = sshOptionError(line)
      if (error !== undefined) throw new Error('extraSshOptions: ' + error + ': ' + line)
    }
    for (const [alias, pin] of Object.entries(config.hostKeyPins.get())) {
      if (!ALIAS.test(alias)) throw new Error('hostKeyPins: invalid alias "' + alias + '"')
      if (!isFingerprint(pin)) throw new Error('hostKeyPins.' + alias + ': a pin is a SHA256 fingerprint')
    }
    const seen = new Set<string>()
    for (const host of config.manualHosts.get()) {
      if (!ALIAS.test(host.alias)) throw new Error('manualHosts: invalid alias "' + host.alias + '"')
      if (!TARGET.test(host.target)) throw new Error('manualHosts.' + host.alias + ': the target is user@host:port')
      if (host.label !== undefined && host.label.trim() === '') throw new Error('manualHosts.' + host.alias + ': the label is empty')
      if (host.identityFile !== undefined && (host.identityFile.trim() === '' || host.identityFile.startsWith('-'))) {
        throw new Error('manualHosts.' + host.alias + '.identityFile: a file path is required')
      }
      if (host.proxyJump !== undefined && !ALIAS.test(host.proxyJump)) throw new Error('manualHosts.' + host.alias + '.proxyJump: a host alias is required')
      if (seen.has(host.alias)) throw new Error('manualHosts.' + host.alias + ': the alias is listed twice')
      seen.add(host.alias)
    }
    for (const [name, server] of Object.entries(config.sshServers.get())) {
      const path = 'sshServers.' + name
      if (!SERVER_NAME.test(name)) throw new Error(path + ': server name must match ' + String(SERVER_NAME))
      if (server.command.trim() === '') throw new Error(path + '.command: an SSH server requires a command')
      if (!ALIAS.test(server.host)) throw new Error(path + '.host: invalid host alias')
    }
    const defaultHost = config.defaultHost.get()
    if (defaultHost !== '' && !ALIAS.test(defaultHost)) throw new Error('defaultHost: invalid host alias')
  }

  /**
   * Bring the registered servers in line with the settings: a removed, disabled, or changed server is unregistered,
   * and a new or changed enabled server is registered after its host's pin is recorded. A pin the host's key does not
   * match leaves the pin file untouched, so the connection itself refuses the host.
   */
  private reconcile(): Promise<void> {
    const run = this.tail.then(() => this.reconcileOnce())
    this.tail = run.then(() => undefined, () => undefined)
    return run
  }

  /** One serialized reconcile pass. */
  private async reconcileOnce(): Promise<void> {
    const servers = this.config.sshServers.get()
    const pins = this.config.hostKeyPins.get()
    await this.syncPinsFile(pins)
    const desired = new Map<string, { spec: SshMcpServer; entry: string }>()
    for (const [name, spec] of Object.entries(servers)) {
      if (!spec.enabled) continue
      desired.set(name, { spec, entry: JSON.stringify(this.registration(spec)) })
    }
    for (const name of [...this.registered.keys()]) {
      if (desired.get(name)?.entry === this.registeredEntries.get(name)) continue
      this.registered.get(name)?.()
      this.registered.delete(name)
      this.registeredEntries.delete(name)
    }
    for (const [name, { spec, entry }] of desired) {
      if (this.registered.has(name)) continue
      const pin = pins[spec.host]
      if (pin !== undefined) await this.recordPin(spec.host, pin)
      try {
        this.registered.set(name, this.ctx.mcpManager.register(name, this.registration(spec)))
        this.registeredEntries.set(name, entry)
      } catch (error) {
        this.ctx.logger.warn('cinlan-mcp-ssh: cannot register MCP server "%s": %s', name, error)
      }
    }
  }

  /** Remove pin-file lines of aliases no longer pinned. */
  private async syncPinsFile(pins: Readonly<Record<string, string>>): Promise<void> {
    let lines: string[]
    try {
      lines = (await readFile(this.pinsFile, 'utf8')).split('\n')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    const kept = lines.filter(line => line.trim() === '' || Object.hasOwn(pins, line.split(' ')[0] ?? ''))
    if (kept.join('\n') === lines.join('\n')) return
    await writeFile(this.pinsFile, kept.join('\n'))
  }

  /**
   * Record a pinned host's key in the pin file: probe it, and when the offered fingerprint equals the pin and no
   * key is recorded yet, connect once more accepting the new key. A mismatch records nothing.
   */
  private async recordPin(alias: string, pin: string): Promise<void> {
    const recorded = await this.pinnedAliases()
    if (recorded.has(alias)) return
    const lifetime = new AbortController()
    const options = this.connectionOptions(alias, true)
    const probe = await this.run(this.destinationOf(alias), [...options, '-v'], ['true'], lifetime.signal)
    if (classifyProbe(probe.exitCode, probe.stderr, pin).verdict !== 'unknown-key') return
    await mkdir(dirname(this.pinsFile), { recursive: true })
    const accept = options.map(option => option === 'StrictHostKeyChecking=yes' ? 'StrictHostKeyChecking=accept-new' : option)
    await this.run(this.destinationOf(alias), accept, ['true'], lifetime.signal)
  }

  /** Aliases with a recorded key in the pin file. */
  private async pinnedAliases(): Promise<Set<string>> {
    try {
      return new Set((await readFile(this.pinsFile, 'utf8')).split('\n').map(line => line.split(' ')[0] ?? '').filter(alias => alias !== ''))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Set()
      throw error
    }
  }

  /** The MCP manager entry of one SSH-transport server: ssh with the connection options, then the remote command. */
  private registration(spec: SshMcpServer): McpServerRegistration {
    const pinned = this.pinOf(spec.host) !== undefined
    const manual = this.config.manualHosts.get().find(host => host.alias === spec.host)
    const destination = manualDestination(manual?.target ?? spec.host) ?? [spec.host]
    return {
      transport: 'stdio',
      command: this.config.sshExecutable,
      args: [...this.connectionOptions(spec.host, pinned), ...manualOptions(manual), ...destination, '--', ...remoteCommand(spec)],
      env: {},
      cwd: '',
      startupTimeoutMs: spec.startupTimeoutMs,
      toolLoading: spec.toolLoading,
    }
  }

  /** The pin of one alias, when the settings hold one. */
  private pinOf(alias: string): string | undefined {
    return this.config.hostKeyPins.get()[alias]
  }

  /** The destination ssh connects to: an alias, or a manual host's `user@host` with its port option. */
  /** The destination ssh connects to: an alias, or a manual host's `user@host` with its port option. */
  private destinationOf(alias: string): string[] {
    const manual = this.config.manualHosts.get().find(host => host.alias === alias)
    if (manual === undefined) return [alias]
    const destination = manualDestination(manual.target)
    if (destination === undefined) {
      throw new RemoteError('cinlan-mcp-ssh/command-failed', 'invalid manual host ' + alias, { operation: 'probe', detail: manual.target })
    }
    return [...manualOptions(manual), ...destination]
  }

  /** Every `-o` option a connection to one alias uses; a pinned alias consults only the pin file. */
  private connectionOptions(alias: string, pinned: boolean): string[] {
    const options: string[] = []
    const add = (option: string): void => { options.push('-o', option) }
    add('BatchMode=yes')
    add('ConnectTimeout=' + String(this.config.connectTimeoutSec.get()))
    const keepalive = this.config.keepaliveSec.get()
    if (keepalive > 0) add('ServerAliveInterval=' + String(keepalive))
    add('StrictHostKeyChecking=' + (pinned || this.config.unknownKeyPolicy.get() === 'confirm' ? 'yes' : 'accept-new'))
    for (const line of this.config.extraSshOptions.get()) add(line)
    if (pinned) {
      add('UserKnownHostsFile=' + this.pinsFile)
      add('HostKeyAlias=' + alias)
    }
    return options
  }

  /** Run ssh once through the subprocess seam and collect its exit code and stderr. */
  private async run(
    destination: readonly string[], options: readonly string[], command: readonly string[], signal: AbortSignal,
  ): Promise<SshRun> {
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(this.config.probeTimeoutMs)])
    const executable = await this.ctx.subprocess.resolveExecutable(this.config.sshExecutable, undefined, bounded)
    const handle: SubprocessHandle = this.ctx.subprocess.spawn({
      argv: [executable, ...options, ...destination, ...command],
      cwd: process.cwd(),
      stdio: { stdin: 'ignore', stdout: { maxBytes: this.config.maxOutputBytes }, stderr: { maxBytes: this.config.maxOutputBytes } },
      graceMs: this.config.graceMs,
      signal: bounded,
    })
    const outcome = await handle.done
    return { exitCode: outcome.exitCode, stderr: textOf(handle.collected.stderr) }
  }
}

export default CinlanMcpSsh

/**
 * The ssh arguments a manual host's optional settings add: its identity file as `-i` and its jump host as `ProxyJump`.
 * @param manual - the manual host, or undefined for a configuration alias.
 * @returns the arguments that precede the destination.
 */
function manualOptions(manual: SshManualHost | undefined): string[] {
  if (manual === undefined) return []
  return [
    ...manual.identityFile === undefined ? [] : ['-i', manual.identityFile],
    ...manual.proxyJump === undefined ? [] : ['-o', 'ProxyJump=' + manual.proxyJump],
  ]
}

/**
 * The ssh destination of one manual host: `-p port` and `user@host`.
 * @param target - the host's `user@host:port`.
 * @returns the destination arguments, or undefined when the target is malformed.
 */
function manualDestination(target: string): string[] | undefined {
  const match = /^(?:([^@]+)@)?([^:]+)(?::(\d+))?$/.exec(target)
  if (match === null) return undefined
  const user = match[1] === undefined ? '' : match[1] + '@'
  const port = match[3] === undefined ? [] : ['-p', match[3]]
  return [...port, user + (match[2] ?? '')]
}
