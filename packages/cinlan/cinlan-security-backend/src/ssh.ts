/**
 * ssh-exec connection facts: how one declared target becomes the ssh options,
 * the destination, and the chain of hosts in front of it, and how the command
 * lines for a probe, an execution, and a file transfer are built.
 *
 * The provider runs the plain ssh client, so a remote host needs no installed
 * helper. Option parsing ends at `--`, the destination follows, and every
 * remote word is quoted for the remote login shell, which re-parses the command
 * line ssh assembles from them. A nested chain quotes twice: once for the final
 * host's shell and once for the jump host's shell, which runs the inner ssh.
 * @module @cinlan/clh-cinlan-security-backend/src/ssh
 */

import { isIP } from 'node:net'
import { discoverSshHosts } from '@cinlan/clh-ssh-config'
import type { SshHost } from '@cinlan/clh-ssh-config'
import { isFingerprint, quoteRemote } from '@cinlan/clh-cinlan-mcp-ssh/ssh-command'
import type { SshHostView } from '@cinlan/clh-cinlan-mcp-ssh'
import { isBareHost } from './host.ts'
import { SecurityBackendError } from './errors.ts'
import type {
  ReverseForward, SshBackendTarget, SshChainMode, SshHostKeyPolicy, SshTrust,
} from './types.ts'

/** `user@host[:port]` a declaration may name when no alias names the host. */
const EXPLICIT_TARGET = /^(?:([A-Za-z0-9._-]+)@)?([A-Za-z0-9._-]+)(?::([0-9]{1,5}))?$/

/** The command a jump host's login shell starts for a nested chain; the jump host resolves it on its own `PATH`. */
export const NESTED_SSH = 'ssh'

/** One host of a resolved chain, with everything the command lines need. */
export interface ResolvedHop {
  /** Whether the host stands in front of the final host or is the final host. */
  readonly role: 'jump' | 'final'
  /** The word a direct connection to this hop uses. */
  readonly destination: string
  /** The word a `-J` chain uses for this hop. */
  readonly spec: string
  /** Options of a direct ssh connection to this hop. */
  readonly options: readonly string[]
  /** Options of a direct scp connection to this hop, whose port flag is uppercase. */
  readonly scpOptions: readonly string[]
  /** Host-key policy the explicit probe of this hop applies. */
  readonly hostKeyPolicy: SshHostKeyPolicy
  /** SHA256 fingerprint this hop must offer, when the declaration pins one. */
  readonly pin?: string
  /** Whether the hop comes from the OpenSSH configuration or from the declaration. */
  readonly source: 'config' | 'manual'
  /** Whether OpenSSH's own `-J` sub-connection reaches this hop, whose options this package cannot set. */
  readonly proxied: boolean
}

/** One resolved ssh connection and the chain that reaches it. */
export interface ResolvedSshTarget {
  /** Options before the destination of the final hop: connection policy, identity file, and port. */
  readonly options: readonly string[]
  /** The destination word ssh connects to. */
  readonly destination: string
  /** The connection as a settings surface shows it. */
  readonly view: SshHostView
  /** How the final host is reached. */
  readonly chain: SshChainMode
  /** How much of a command a jump host can see. */
  readonly trust: SshTrust
  /** Every host on the way, outermost first; the last entry is the final host. */
  readonly hops: readonly ResolvedHop[]
  /** Identity file the declaration states for the final host, when it states one. */
  readonly declaredIdentityFile?: string
  /** Identity file the final alias's own configuration states, when it states one. */
  readonly configuredIdentityFile?: string
  /** Port the declaration states for the final host, when it states one. */
  readonly declaredPort?: number
  /** Port the final alias's own configuration states, when it states one. */
  readonly configuredPort?: number
}

/** The connection facts one hop is resolved from; a jump declaration and the final target share it. */
interface HopDeclaration {
  readonly target: string
  readonly user?: string
  readonly port?: number
  readonly identityFile?: string
  readonly hostKeyPolicy?: SshHostKeyPolicy
  readonly pin?: string
}

/** One hop resolved against the OpenSSH configuration. */
interface ResolvedConnection {
  readonly destination: string
  readonly spec: string
  readonly options: readonly string[]
  readonly scpOptions: readonly string[]
  readonly hostKeyPolicy: SshHostKeyPolicy
  readonly pin?: string
  readonly source: 'config' | 'manual'
  readonly host: string
  readonly user?: string
  readonly port?: number
  readonly identityFile?: string
  readonly proxyJump?: string
  readonly declaredIdentityFile?: string
  readonly configuredIdentityFile?: string
  readonly declaredPort?: number
  readonly configuredPort?: number
}

/**
 * The options one direct connection carries. Agent forwarding is disabled on
 * every hop, an unrecorded host key is refused unless the hop's policy asks
 * for `accept-new`, and the port flag differs between ssh and scp.
 * @param policy - host-key policy of the hop.
 * @param identityFile - identity file the declaration states, or undefined to let OpenSSH decide.
 * @param port - port the command line must state, or undefined to let OpenSSH decide.
 * @param portFlag - `-p` for ssh and `-P` for scp.
 * @param connectTimeoutSec - seconds the client waits for a TCP connection.
 * @returns the options, in the order the client reads them.
 */
function connectionOptions(
  policy: SshHostKeyPolicy, identityFile: string | undefined, port: number | undefined,
  portFlag: '-p' | '-P', connectTimeoutSec: number,
): string[] {
  return [
    '-o', 'BatchMode=yes',
    '-o', 'ForwardAgent=no',
    '-o', 'ConnectTimeout=' + String(connectTimeoutSec),
    '-o', 'StrictHostKeyChecking=' + (policy === 'accept-new' ? 'accept-new' : 'yes'),
    ...identityFile === undefined ? [] : ['-i', identityFile],
    ...port === undefined ? [] : [portFlag, String(port)],
  ]
}

/**
 * Resolve one hop against the OpenSSH configuration.
 *
 * An alias keeps its own `HostName`, `User`, `Port`, `ProxyJump`, and
 * `IdentityFile`: ssh applies them itself, and this resolver adds only the
 * overrides the declaration states. A `user@host[:port]` target that no alias
 * names is written out in full.
 * @param declaration - the hop's connection facts.
 * @param hosts - every alias the configuration declares.
 * @param configFile - the configuration the aliases come from, named in failures.
 * @param connectTimeoutSec - seconds ssh waits for a TCP connection.
 * @returns the destination, the `-J` word, and both option lists of the hop.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when the target is neither an alias nor `user@host[:port]`,
 * or when a pinned fingerprint is not a SHA256 host-key fingerprint.
 */
function resolveConnection(
  declaration: HopDeclaration, hosts: readonly SshHost[], configFile: string, connectTimeoutSec: number,
): ResolvedConnection {
  if (declaration.target.startsWith('-')) {
    throw new SecurityBackendError(
      'cinlan-security-backend: ssh target ' + JSON.stringify(declaration.target) + ' is an option, not a host',
      'SECURITY_BACKEND_INVALID',
    )
  }
  if (declaration.pin !== undefined && !isFingerprint(declaration.pin)) {
    throw new SecurityBackendError(
      'cinlan-security-backend: ssh target ' + JSON.stringify(declaration.target) + ' pins '
      + JSON.stringify(declaration.pin) + ', which is not a SHA256 host-key fingerprint',
      'SECURITY_BACKEND_INVALID',
    )
  }
  const alias = hosts.find(host => host.alias === declaration.target)
  const explicit = alias === undefined ? EXPLICIT_TARGET.exec(declaration.target) : null
  if (alias === undefined && explicit === null) {
    throw new SecurityBackendError(
      'cinlan-security-backend: ssh target ' + JSON.stringify(declaration.target) + ' is neither an alias of '
      + configFile + ' nor user@host[:port]',
      'SECURITY_BACKEND_INVALID',
    )
  }
  const source = alias === undefined ? 'manual' : 'config'
  const configured = alias?.options
  const host = configured?.hostName ?? alias?.alias ?? explicit?.[2] ?? ''
  const user = declaration.user ?? configured?.user ?? explicit?.[1]
  const port = declaration.port ?? configured?.port ?? (explicit?.[3] === undefined ? undefined : Number(explicit[3]))
  const identityFile = declaration.identityFile ?? configured?.identityFile
  const overridden = declaration.user !== undefined || declaration.port !== undefined
  const destination = source === 'config' && !overridden
    ? declaration.target
    : (user === undefined ? '' : user + '@') + (source === 'config' ? declaration.target : host)
  // A `-J` word carries its own port, because OpenSSH builds the jump connection from the word alone.
  const spec = source === 'config' && !overridden
    ? declaration.target
    : destination + (port === undefined ? '' : ':' + String(port))
  const portOption = source === 'manual' || declaration.port !== undefined ? port : undefined
  const policy: SshHostKeyPolicy = declaration.hostKeyPolicy === 'accept-new' ? 'accept-new' : 'strict'
  return {
    destination,
    spec,
    options: connectionOptions(policy, declaration.identityFile, portOption, '-p', connectTimeoutSec),
    scpOptions: connectionOptions(policy, declaration.identityFile, portOption, '-P', connectTimeoutSec),
    hostKeyPolicy: policy,
    ...declaration.pin === undefined ? {} : { pin: declaration.pin },
    source,
    host,
    ...user === undefined ? {} : { user },
    ...port === undefined ? {} : { port },
    ...identityFile === undefined ? {} : { identityFile },
    ...configured?.proxyJump === undefined ? {} : { proxyJump: configured.proxyJump },
    ...declaration.identityFile === undefined ? {} : { declaredIdentityFile: declaration.identityFile },
    ...configured?.identityFile === undefined ? {} : { configuredIdentityFile: configured.identityFile },
    ...declaration.port === undefined ? {} : { declaredPort: declaration.port },
    ...configured?.port === undefined ? {} : { configuredPort: configured.port },
  }
}

/**
 * The jump hosts of one resolved final connection, outermost first.
 * @param final - the resolved final connection.
 * @param declaration - the backend's connection facts.
 * @param hosts - every alias the configuration declares.
 * @param configFile - the configuration the aliases come from, named in failures.
 * @param connectTimeoutSec - seconds ssh waits for a TCP connection.
 * @returns the resolved jump connections and the chain mode.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when a declaration states both a jump and an alias `ProxyJump`,
 * when `nested` is stated without a jump, or when a jump declares an identity file `-J` cannot carry.
 */
function resolveJumps(
  final: ResolvedConnection, declaration: SshBackendTarget, hosts: readonly SshHost[],
  configFile: string, connectTimeoutSec: number,
): { readonly jumps: readonly ResolvedConnection[]; readonly chain: SshChainMode } {
  const jump = declaration.jump
  if (jump !== undefined) {
    if (final.proxyJump !== undefined && final.proxyJump !== 'none') {
      throw new SecurityBackendError(
        'cinlan-security-backend: ssh target ' + JSON.stringify(declaration.target) + ' declares both a jump host and '
        + 'the alias\'s own ProxyJump ' + JSON.stringify(final.proxyJump)
        + '; declare one chain, so the probed chain is the executed chain',
        'SECURITY_BACKEND_INVALID',
      )
    }
    if (declaration.nested !== true && jump.identityFile !== undefined) {
      const alias = hosts.find(host => host.alias === jump.target)
      if (alias?.options.identityFile !== jump.identityFile) {
        throw new SecurityBackendError(
          'cinlan-security-backend: jump host ' + JSON.stringify(jump.target) + ' declares an identity file that -J '
          + 'cannot pass to the jump connection; declare the jump as an alias of ' + configFile
          + ' whose IdentityFile is that key, or declare "nested": true',
          'SECURITY_BACKEND_INVALID',
        )
      }
    }
    return {
      jumps: [resolveConnection(jump, hosts, configFile, connectTimeoutSec)],
      chain: declaration.nested === true ? 'nested' : 'jump',
    }
  }
  if (declaration.nested === true) {
    throw new SecurityBackendError(
      'cinlan-security-backend: ssh target ' + JSON.stringify(declaration.target)
      + ' declares "nested": true without a jump host',
      'SECURITY_BACKEND_INVALID',
    )
  }
  // `ProxyJump none` disables the alias's own chain, as OpenSSH reads it.
  const entries = (final.proxyJump ?? '').split(',').map(entry => entry.trim()).filter(entry => entry !== '' && entry !== 'none')
  return {
    jumps: entries.map(entry => resolveConnection({ target: entry }, hosts, configFile, connectTimeoutSec)),
    chain: entries.length === 0 ? 'direct' : 'jump',
  }
}

/**
 * Resolve one declared ssh target and its chain against the OpenSSH configuration.
 *
 * The chain is explicit: an alias's `ProxyJump` list is expanded into one hop
 * per entry, a declared `jump` replaces that list, and `nested` reaches the
 * final host through the jump host's login shell instead of `-J`. Every hop
 * carries its own policy, pin, and options, so a probe can walk the chain one
 * host at a time.
 * @param target - the declaration's connection facts.
 * @param configFile - OpenSSH client configuration to resolve aliases from.
 * @param connectTimeoutSec - seconds ssh waits for a TCP connection.
 * @returns the final hop's options and destination, the view of the connection, and every hop.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when a target, a pin, or a chain combination is unusable.
 */
export async function resolveSshTarget(
  target: SshBackendTarget, configFile: string, connectTimeoutSec: number,
): Promise<ResolvedSshTarget> {
  const hosts = await discoverSshHosts(configFile, { optional: true, directories: new Set<string>() })
  const final = resolveConnection(target, hosts, configFile, connectTimeoutSec)
  const { jumps, chain } = resolveJumps(final, target, hosts, configFile, connectTimeoutSec)
  const trust: SshTrust = chain === 'nested' ? 'low' : 'high'
  const hops: ResolvedHop[] = [
    ...jumps.map(jump => ({
      role: 'jump' as const,
      destination: jump.destination,
      spec: jump.spec,
      options: jump.options,
      scpOptions: jump.scpOptions,
      hostKeyPolicy: jump.hostKeyPolicy,
      ...jump.pin === undefined ? {} : { pin: jump.pin },
      source: jump.source,
      proxied: chain === 'jump',
    })),
    {
      role: 'final' as const,
      destination: final.destination,
      spec: final.spec,
      options: final.options,
      scpOptions: final.scpOptions,
      hostKeyPolicy: final.hostKeyPolicy,
      ...final.pin === undefined ? {} : { pin: final.pin },
      source: final.source,
      // The final connection is this package's own, so its options are the ones the command line states.
      proxied: false,
    },
  ]
  return {
    options: final.options,
    destination: final.destination,
    view: {
      alias: target.target,
      target: (final.user === undefined ? '' : final.user + '@') + final.host + (final.port === undefined ? '' : ':' + String(final.port)),
      ...final.proxyJump === undefined ? {} : { proxyJump: final.proxyJump },
      ...final.identityFile === undefined ? {} : { identityFile: final.identityFile },
      source: final.source,
    },
    chain,
    trust,
    hops,
    ...final.declaredIdentityFile === undefined ? {} : { declaredIdentityFile: final.declaredIdentityFile },
    ...final.configuredIdentityFile === undefined ? {} : { configuredIdentityFile: final.configuredIdentityFile },
    ...final.declaredPort === undefined ? {} : { declaredPort: final.declaredPort },
    ...final.configuredPort === undefined ? {} : { configuredPort: final.configuredPort },
  }
}

/**
 * The `-J` options that reach one hop through the hops in front of it.
 * @param resolved - the resolved connection.
 * @param index - position of the hop in the chain.
 * @returns `-J <spec>[,<spec>…]`, or nothing for an outermost hop and for a nested chain.
 */
function jumpOptions(resolved: ResolvedSshTarget, index: number): string[] {
  if (resolved.chain !== 'jump') return []
  const specs = resolved.hops.slice(0, index).map(hop => hop.spec)
  return specs.length === 0 ? [] : ['-J', specs.join(',')]
}

/**
 * The command line of one hop's reachability and host-key probe.
 *
 * A hop behind others is probed through them, so the probe walks the same
 * connections the execution will. The final hop of a nested chain is probed
 * through the jump host's login shell, which is also what proves that shell
 * parses the quoting this package builds.
 * @param ssh - the ssh executable.
 * @param resolved - the resolved connection.
 * @param index - position of the probed hop in the chain.
 * @returns `ssh <options> [-J <chain>] -v -- <destination> 'true'`, or its nested form.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when the chain holds no hop at that position.
 */
export function hopProbeArgv(ssh: string, resolved: ResolvedSshTarget, index: number): string[] {
  const hop = resolved.hops[index]
  if (hop === undefined) {
    throw new SecurityBackendError(
      'cinlan-security-backend: the chain to ' + JSON.stringify(resolved.destination) + ' holds no hop ' + String(index),
      'SECURITY_BACKEND_INVALID',
    )
  }
  if (resolved.chain === 'nested' && hop.role === 'final') {
    const jump = resolved.hops[0]
    const inner = [NESTED_SSH, ...hop.options, '-v', '--', hop.destination, quoteRemote('true')]
    return [ssh, ...jump?.options ?? [], '-v', '--', jump?.destination ?? '', ...inner.map(quoteRemote)]
  }
  return [ssh, ...hop.options, ...jumpOptions(resolved, index), '-v', '--', hop.destination, quoteRemote('true')]
}

/**
 * The command line of the final hop's probe.
 * @param ssh - the ssh executable.
 * @param resolved - the resolved connection.
 * @returns the probe of the last hop of the chain.
 */
export function probeArgv(ssh: string, resolved: ResolvedSshTarget): string[] {
  return hopProbeArgv(ssh, resolved, resolved.hops.length - 1)
}

/**
 * The `-R` word of one reverse forward, validated.
 * @param forward - the ports and the local host the forward names.
 * @returns `<remotePort>:<localHost>:<localPort>`, with an IPv6 local host in brackets.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when a port is not an integer between 1 and 65535
 * or the local host is neither an IP address nor a domain name.
 */
export function forwardSpec(forward: ReverseForward): string {
  const port = (value: number, name: string): number => {
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
      throw new SecurityBackendError(
        'cinlan-security-backend: ' + name + ' must be an integer between 1 and 65535', 'SECURITY_BACKEND_INVALID',
      )
    }
    return value
  }
  if (!isBareHost(forward.localHost)) {
    throw new SecurityBackendError(
      'cinlan-security-backend: forward.localHost ' + JSON.stringify(forward.localHost)
      + ' must be an IP address or a domain name',
      'SECURITY_BACKEND_INVALID',
    )
  }
  const host = isIP(forward.localHost) === 6 ? '[' + forward.localHost + ']' : forward.localHost
  return String(port(forward.remotePort, 'forward.remotePort')) + ':' + host + ':'
    + String(port(forward.localPort, 'forward.localPort'))
}

/**
 * The command line of one remote execution.
 *
 * A jump chain reaches the final host with `-J`; a nested chain runs the inner
 * ssh on the jump host, with every inner word quoted a second time for the jump
 * host's login shell.
 * @param ssh - the ssh executable.
 * @param resolved - the resolved connection.
 * @param argv - program and arguments to run on the final host.
 * @param forward - one reverse forward to open for the command, or undefined.
 * @returns `ssh <options> [-R <forward>] [-J <chain>] -- <destination> <quoted remote words>`, or its nested form.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_INVALID` when the forward is unusable.
 */
export function execArgv(
  ssh: string, resolved: ResolvedSshTarget, argv: readonly string[], forward?: ReverseForward,
): string[] {
  const last = resolved.hops.length - 1
  const final = resolved.hops[last]
  const inner = [
    resolved.chain === 'nested' ? NESTED_SSH : ssh,
    ...final?.options ?? [],
    ...forward === undefined ? [] : ['-R', forwardSpec(forward)],
    ...jumpOptions(resolved, last),
    '--',
    final?.destination ?? '',
    ...argv.map(quoteRemote),
  ]
  if (resolved.chain !== 'nested') return inner
  const jump = resolved.hops[0]
  return [ssh, ...jump?.options ?? [], '--', jump?.destination ?? '', ...inner.map(quoteRemote)]
}

/**
 * The command line of one persistent interactive session on the final host.
 *
 * The client allocates the remote terminal itself (`-t`) and starts the
 * host's login shell, so no remote word is passed. A nested chain is refused:
 * two login shells cannot be proved to carry one interactive session.
 * @param ssh - the ssh executable.
 * @param resolved - the resolved connection.
 * @returns `ssh <options> -t [-J <chain>] -- <destination>`.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the chain is nested.
 */
export function terminalArgv(ssh: string, resolved: ResolvedSshTarget): string[] {
  if (resolved.chain === 'nested') {
    throw new SecurityBackendError(
      'cinlan-security-backend: a nested chain has no persistent terminal: the jump host\'s login shell runs a second '
      + 'ssh, so the interactive session cannot be proved to reach the final host. Use a chain that reaches the host '
      + 'with "-J", or run single commands instead.',
      'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
    )
  }
  const last = resolved.hops.length - 1
  const final = resolved.hops[last]
  return [ssh, ...final?.options ?? [], '-t', ...jumpOptions(resolved, last), '--', final?.destination ?? '']
}

/**
 * The command line of one dynamic-forward tunnel to the final host.
 *
 * The client opens a SOCKS endpoint on a loopback port of this machine and
 * forwards every connection it accepts to the final host, which opens the
 * connection to the target itself. No remote command is passed, so the final
 * host runs nothing on behalf of this machine. `ExitOnForwardFailure` makes
 * the client exit when it cannot bind the local port, so a tunnel that answers
 * on that port is the client itself. A nested chain is refused: the jump host's
 * login shell would have to run the forwarding client.
 * @param ssh - the ssh executable.
 * @param resolved - the resolved connection, whose chain must not be nested.
 * @param localPort - loopback port of this machine the SOCKS endpoint listens on.
 * @returns `ssh -N -D 127.0.0.1:<localPort> <options> [-J <chain>] -- <destination>`.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` when the chain is nested.
 */
export function tunnelArgv(ssh: string, resolved: ResolvedSshTarget, localPort: number): string[] {
  if (resolved.chain === 'nested') {
    throw new SecurityBackendError(
      'cinlan-security-backend: a nested chain has no dynamic-forward tunnel: the jump host\'s login shell runs a second '
      + 'ssh, so the forwarding client cannot be proved to reach the final host. Use a chain that reaches the host '
      + 'with "-J".',
      'SECURITY_BACKEND_CHANNEL_UNAVAILABLE',
    )
  }
  const last = resolved.hops.length - 1
  const final = resolved.hops[last]
  return [
    ssh, '-N', '-D', '127.0.0.1:' + String(localPort),
    ...final?.options ?? [],
    '-o', 'ExitOnForwardFailure=yes',
    ...jumpOptions(resolved, last),
    '--', final?.destination ?? '',
  ]
}

/**
 * The command line of one file transfer.
 *
 * scp hands the remote path to the final host's shell, so the path is quoted
 * like a remote word; `-O` selects the legacy protocol that does so. The port
 * flag is uppercase, and a jump chain is stated as `ProxyJump`.
 * @param scp - the scp executable.
 * @param resolved - the resolved connection, whose chain must not be nested.
 * @param direction - whether the file goes to the final host or comes from it.
 * @param localPath - path on this machine.
 * @param remotePath - path on the final host.
 * @returns `scp -O <options> -- <source> <target>`.
 */
export function scpArgv(
  scp: string, resolved: ResolvedSshTarget, direction: 'put' | 'get', localPath: string, remotePath: string,
): string[] {
  const final = resolved.hops[resolved.hops.length - 1]
  const chain = resolved.chain === 'jump'
    ? ['-o', 'ProxyJump=' + resolved.hops.slice(0, -1).map(hop => hop.spec).join(',')]
    : []
  const remote = (final?.destination ?? '') + ':' + quoteRemote(remotePath)
  const operands = direction === 'put' ? [localPath, remote] : [remote, localPath]
  return [scp, '-O', ...final?.scpOptions ?? [], ...chain, '--', ...operands]
}
