/**
 * Types of the security execution backends: the declarations the registry
 * holds, the request and result of one run, the file channel, and the
 * read-only view one backend answers with. Everything here is JSON-serializable
 * by construction.
 * @module @cinlan/clh-cinlan-security-backend/src/types
 */

import type { HarnessError } from '@cinlan/clh-error'
import type { SshHostView } from '@cinlan/clh-cinlan-mcp-ssh'
import type { GrantAction, GrantScope } from '@cinlan/clh-cinlan-security-scope'

/**
 * Where one backend runs a command: this machine, a host reached with the plain
 * ssh client, or a host reached through the official ssh service and its
 * installed helper.
 */
export type BackendKind = 'local' | 'ssh-exec' | 'ssh-helper'

/**
 * How an ssh-exec backend treats a host key it has no record of. `strict`
 * refuses the connection; `accept-new` records the key on first use and
 * refuses a key that later differs from the record.
 */
export type SshHostKeyPolicy = 'strict' | 'accept-new'

/**
 * How one ssh-exec backend reaches its host. `direct` connects to it; `jump`
 * reaches it through one or more jump hosts whose connections OpenSSH opens
 * itself; `nested` logs in to the jump host and starts a second ssh there, so
 * the jump host's shell sees the command and its output.
 */
export type SshChainMode = 'direct' | 'jump' | 'nested'

/**
 * How much of a command a jump host can see. `high` means no jump host's shell
 * parses the command — a jump connection only forwards bytes; `low` means the
 * jump host's login shell runs the nested ssh, so the command and its output
 * pass through it.
 */
export type SshTrust = 'high' | 'low'

/** Connection facts of one jump host that stands in front of the final host. */
export interface SshJumpDeclaration {
  /** An alias of the OpenSSH configuration, or `user@host[:port]` when no alias names the host. */
  readonly target: string
  /** User override; absent lets OpenSSH decide. */
  readonly user?: string
  /** Port override; absent lets OpenSSH decide. */
  readonly port?: number
  /** Identity file; it must be the one the jump alias's own configuration states, because `-J` cannot carry `-i`. */
  readonly identityFile?: string
  /** Host-key policy of the explicit probe of this hop; absent means `strict`. */
  readonly hostKeyPolicy?: SshHostKeyPolicy
  /** SHA256 fingerprint this hop must offer; absent trusts the recorded host key alone. */
  readonly pin?: string
}

/** Connection facts of one ssh-exec backend. */
export interface SshBackendTarget {
  /** An alias of the OpenSSH configuration, or `user@host[:port]` when no alias names the host. */
  readonly target: string
  /** Port override; absent lets OpenSSH decide. */
  readonly port?: number
  /** User override; absent lets OpenSSH decide. */
  readonly user?: string
  /** Identity file passed as `-i`; absent lets OpenSSH decide. */
  readonly identityFile?: string
  /** Host-key policy; absent means `strict`. */
  readonly hostKeyPolicy?: SshHostKeyPolicy
  /** SHA256 fingerprint the final host must offer; absent trusts the recorded host key alone. */
  readonly pin?: string
  /**
   * One jump host in front of the final host. It replaces the alias's own
   * `ProxyJump`: a declaration that states both is refused, so one chain is
   * always the whole chain.
   */
  readonly jump?: SshJumpDeclaration
  /**
   * Reach the final host by logging in to the jump host and starting a second
   * ssh there, for a jump host that refuses `-J`. Requires `jump`.
   */
  readonly nested?: boolean
  /** Installed helper the `ssh-helper` channel launches; required for that kind and refused for `ssh-exec`. */
  readonly helper?: SshHelperDeclaration
}

/** How the installed helper of an `ssh-helper` backend is started on its host. */
export type SshHelperLaunch =
  | {
    /** Run the installed script with a separately installed Node executable. */
    readonly kind: 'node-script'
    /** Absolute remote Node executable. */
    readonly node: string
    /** Absolute remote PTC bootstrap; requires `bootstrapHash`. */
    readonly bootstrapPath?: string
    /** Lowercase SHA-256 of `bootstrapPath`; requires that path. */
    readonly bootstrapHash?: string
  }
  | {
    /** Run the helper executable with its embedded Node. */
    readonly kind: 'executable'
  }

/** The installed helper one `ssh-helper` backend runs its commands, files, and terminals through. */
export interface SshHelperDeclaration {
  /** Absolute path of the installed helper entry on the final host. */
  readonly path: string
  /** Lowercase SHA-256 of that entry; the connection refuses a helper whose digest differs. */
  readonly helperHash: string
  /** How the installed helper is started. */
  readonly launch: SshHelperLaunch
  /** Absolute remote directory commands run in and the file channel resolves relative paths against. */
  readonly workspace: string
  /** Confinement the remote sandbox applies to a command; absent runs the command unconfined. */
  readonly sandbox?: SshHelperSandbox
}

/** The confinement one `ssh-helper` backend asks the remote sandbox for. */
export interface SshHelperSandbox {
  /** File-effect mode the remote sandbox applies: no write at all, or writes under the declared workspace. */
  readonly mode: 'read-only' | 'workspace-write'
}

/** What one read of an `ssh-helper` backend's helper learned. */
export type HelperState =
  /** The helper answered, its digest matched, and its channel is open. */
  | 'ready'
  /** The helper answered with a digest, a launch kind, or a bootstrap digest that differs from the declaration. */
  | 'mismatch'
  /** No helper answered: it is not installed, the host refused the connection, or the client cannot run the channel. */
  | 'unavailable'
  /** The helper was not contacted, or its answer could not be classified. */
  | 'unknown'

/** One capability the helper channel of a ready backend offers. */
export type HelperCapability = 'process' | 'terminal' | 'fs' | 'sandbox'

/** The helper facts of one `ssh-helper` backend, as `describe()` reports them. */
export interface HelperView {
  /** Whether the helper is installed, matches the declaration, and answered. */
  readonly state: HelperState
  /** Declared launch kind. */
  readonly launch: SshHelperLaunch['kind']
  /** Declared digest of the installed helper entry. */
  readonly helperHash: string
  /** Capabilities the open channel offers; empty unless the state is `ready`. */
  readonly capabilities: readonly HelperCapability[]
  /** One sentence naming the evidence, without an address or a credential. */
  readonly detail: string
}

/** One SOCKS endpoint a backend offers for the commands that must leave through a proxy. */
export interface ProxyEntry {
  /** Identity of the entry inside its pool; unique, non-empty, and a word of letters, digits, dots, underscores, and hyphens. */
  readonly id: string
  /** The endpoint as the backend itself offers it: a loopback address and a port, such as `127.0.0.1:1080`. */
  readonly endpoint: string
  /** Display name. */
  readonly label?: string
}

/**
 * The program that makes a command use one pool entry. The literal word
 * `{entry}` inside an argument is replaced by the selected entry's endpoint;
 * every other word is passed as it stands, and no shell reads the result.
 */
export interface ProxyWrapper {
  /** Program name or path, resolved on the backend. */
  readonly program: string
  /** Arguments that precede the command; `{entry}` names the selected entry's endpoint. */
  readonly args: readonly string[]
}

/** The proxy pool one backend declares: the entries it offers, the wrapper that reaches them, and the stage defaults. */
export interface ProxyPool {
  /** Every entry the backend offers; at least one, each with its own id. */
  readonly entries: readonly ProxyEntry[]
  /** The wrapper that makes a command leave through the selected entry. */
  readonly wrapper: ProxyWrapper
  /**
   * Path template of the wrapper configuration that already exists on the
   * backend, in which the literal words `{entry}` and `{entryId}` name the
   * selected entry's endpoint and id. The literal word `{conf}` in a wrapper
   * argument expands to this path; declaring `{conf}` without it is refused.
   */
  readonly confPath?: string
  /**
   * Default entry of each action class. An action this mapping does not name
   * runs without a proxy, and two actions never name the same entry.
   */
  readonly stageEntries?: Partial<Record<GrantAction, string>>
}

/** One declared backend. */
export interface BackendDeclaration {
  /** Identity the registry and the grants name; unique and non-empty. */
  readonly id: string
  /** Where the backend runs a command. */
  readonly kind: BackendKind
  /** Display name. */
  readonly label: string
  /** Connection facts; required for `ssh-exec` and refused for `local`. */
  readonly ssh?: SshBackendTarget
  /** Commands admitted at once; absent uses the service's per-backend limit. */
  readonly concurrency?: number
  /** The proxy pool the backend offers; absent leaves every command unwrapped. */
  readonly proxy?: ProxyPool
}

/** One host on the way to a backend, as `describe()` shows it. */
export interface Hop {
  /** Whether the host stands in front of the final host or is the final host. */
  readonly role: 'jump' | 'final'
  /** The word ssh connects to for this hop. */
  readonly destination: string
  /** Host-key policy the explicit probe of this hop applies. */
  readonly hostKeyPolicy: SshHostKeyPolicy
  /** SHA256 fingerprint this hop must offer, when the declaration pins one. */
  readonly pin?: string
  /** Whether the hop comes from the OpenSSH configuration or from the declaration. */
  readonly source: 'config' | 'manual'
}

/** One backend as a caller reads it, with the ssh connection facts resolved from the OpenSSH configuration. */
export interface BackendView {
  readonly id: string
  readonly kind: BackendKind
  readonly label: string
  /** Resolved connection facts of an ssh-exec backend; absent for a local backend. */
  readonly ssh?: SshHostView
  /** Every host on the way to the backend, outermost first; empty for a local backend. */
  readonly hops: readonly Hop[]
  /** How the backend reaches its host. */
  readonly chain: SshChainMode
  /** How much of a command a jump host can see. */
  readonly trust: SshTrust
  /**
   * Commands this backend admits at once, as its own declaration states it; null when the declaration states
   * none, which leaves the package-level `maxConcurrentPerBackend` in force.
   */
  readonly concurrency: number | null
  /** Helper facts of an `ssh-helper` backend; absent for the other kinds. */
  readonly helper?: HelperView
  /** The proxy pool the backend declares, with its entries and stage defaults; absent when it declares none. */
  readonly proxy?: ProxyPool
}

/** Options of one persistent terminal channel. */
export interface OpenTerminalOptions {
  /** Initial terminal row count. */
  readonly rows: number
  /** Initial terminal column count. */
  readonly cols: number
  /** Terminal emulation advertised to the remote program through `TERM`. */
  readonly terminalType: string
  /** Caller cancellation; aborting closes the channel and its whole process range. */
  readonly signal: AbortSignal
  /** Wall-clock lifetime in milliseconds; absent keeps the channel open until it is closed. */
  readonly timeoutMs?: number
}

/** Why one persistent terminal channel ended. */
export type TerminalCloseReason = 'exited' | 'closed' | 'timeout' | 'cancelled'

/** The end of one persistent terminal channel. */
export interface TerminalOutcome {
  /** Exit code of the terminal's top-level process, or null when a signal ended it. */
  readonly exitCode: number | null
  /** Signal that ended the top-level process, when one did. */
  readonly signal: NodeJS.Signals | null
  /** What ended the channel. */
  readonly reason: TerminalCloseReason
}

/** One managed persistent terminal channel on one backend. */
export interface SecurityTerminalHandle {
  /** Identity of this channel, unique within the service. */
  readonly id: string
  /** Id of the backend the channel runs on. */
  readonly backendId: string
  /** Top-level terminal process id. */
  readonly pid: number
  /** Settles when the channel ends; rejects when the provider loses the terminal. */
  readonly done: Promise<TerminalOutcome>
  /**
   * Write text to the terminal input.
   * @param data - text to deliver without implicit newline conversion.
   * @returns after the provider accepted the bytes.
   */
  write(data: string): Promise<void>
  /**
   * Subscribe to terminal output.
   * @param listener - receives every output chunk as UTF-8 text, in delivery order.
   * @returns the unsubscribe function.
   */
  onData(listener: (chunk: string) => void): () => void
  /**
   * Change the terminal dimensions.
   * @param cols - positive terminal column count.
   * @param rows - positive terminal row count.
   * @returns after the provider accepted the dimensions.
   */
  resize(cols: number, rows: number): Promise<void>
  /**
   * Close the channel and await the quiescence of its whole process range; idempotent.
   * @returns after no process of the channel's range remains.
   */
  close(): Promise<void>
}

/** Options of one dynamic-forward tunnel. */
export interface OpenTunnelOptions {
  /** Caller cancellation; aborting closes the tunnel and its whole process range. */
  readonly signal?: AbortSignal
  /** Milliseconds the tunnel may take to accept connections on its local port; absent uses `tunnelTimeoutMs`. */
  readonly timeoutMs?: number
}

/** Why one dynamic-forward tunnel ended. */
export type TunnelCloseReason = 'exited' | 'closed'

/** The end of one dynamic-forward tunnel. */
export interface TunnelOutcome {
  /** Exit code of the tunnel's ssh client, or null when a signal ended it. */
  readonly exitCode: number | null
  /** Signal that ended the ssh client, when one did. */
  readonly signal: NodeJS.Signals | null
  /** What ended the tunnel. */
  readonly reason: TunnelCloseReason
}

/**
 * One managed dynamic-forward tunnel: a loopback SOCKS port on this machine
 * whose connections leave from the final host of one backend. The tunnel is
 * opened for one caller and is not shared: closing it removes its whole
 * process range.
 */
export interface SecurityTunnel {
  /** Identity of this tunnel, unique within the service. */
  readonly id: string
  /** Id of the backend whose final host the tunnel reaches. */
  readonly backendId: string
  /** Loopback port the SOCKS endpoint listens on; the caller addresses it as `socks5h://127.0.0.1:<localPort>`. */
  readonly localPort: number
  /** Settles when the tunnel's ssh client ends; rejects when the provider loses the process. */
  readonly done: Promise<TunnelOutcome>
  /**
   * Close the tunnel and await the quiescence of its whole process range; idempotent.
   * @returns after no process of the tunnel's range remains.
   */
  close(): Promise<void>
}

/** One reverse port forward: a port on the final host that reaches a port on this machine. */
export interface ReverseForward {
  /** Port the final host listens on. */
  readonly remotePort: number
  /** Host on this machine the forward reaches. */
  readonly localHost: string
  /** Port on that host the forward reaches. */
  readonly localPort: number
}

/** One command to run on one backend. */
export interface RunRequest {
  /** Program and arguments; `argv[0]` is the program and no word is shell-interpreted on this host. */
  readonly argv: readonly string[]
  /** Wall-clock budget in milliseconds; the service caps it at its own maximum. */
  readonly timeoutMs: number
  /** Caller cancellation; aborting terminates the command's process range. */
  readonly signal: AbortSignal
  /** One reverse forward to open for the duration of the command; absent opens none. */
  readonly forward?: ReverseForward
  /** Id of the proxy pool entry the command must leave through; absent runs the command unwrapped. */
  readonly proxyEntryId?: string
}

/** One file to move between this machine and one backend. */
export interface FileTransferRequest {
  /** Path on this machine; it must not start with a hyphen. */
  readonly localPath: string
  /** Path on the final host, quoted for its login shell. */
  readonly remotePath: string
  /** Caller cancellation; aborting terminates the transfer's process range. */
  readonly signal: AbortSignal
  /** Wall-clock budget in milliseconds; absent uses the service's maximum. */
  readonly timeoutMs?: number
}

/** The outcome of one finished file transfer. */
export interface FileTransferResult {
  /** Bytes the local file holds after the transfer. */
  readonly bytes: number
  /** Wall-clock duration of the transfer in milliseconds. */
  readonly durationMs: number
}

/**
 * One command the `security_exec` tool is about to run, as a gate reads it: the
 * authorized call's facts plus the command itself. Every field is already
 * decided by the time a gate is asked — a grant or the open authorization
 * allowed the action and the target, and the tool resolved the backend.
 */
export interface SecurityExecGateRequest {
  /** Id of the backend the command will run on. */
  readonly backendId: string
  /**
   * Id of the backend whose final host the command's traffic leaves from
   * through a dynamic-forward tunnel, or absent when the command's traffic
   * leaves from `backendId` itself. The command still runs on `backendId`.
   */
  readonly tunnelBackendId?: string
  /**
   * Id of the proxy pool entry the command's traffic leaves through on
   * `backendId`, or absent when the command runs unwrapped.
   */
  readonly proxyEntryId?: string
  /** Where that backend runs a command. */
  readonly backendKind: BackendKind
  /** Action class the grant authorized. */
  readonly action: GrantAction
  /** Target host the call named. */
  readonly target: string
  /** Scope of the authorizing grant, or of the built-in open authorization. */
  readonly scope: GrantScope
  /** Id of the authorizing grant, or `open` under the built-in open authorization. */
  readonly grantId: string
  /**
   * Present when authorization is `open`: no grant record binds this call, so a gate enforces no
   * grant rule on it. Absent under `strict` authorization.
   */
  readonly open?: true
  /** Program the command starts, which is `argv[0]`. */
  readonly program: string
  /** The complete command line. */
  readonly argv: readonly string[]
  /** Caller cancellation; a gate stops probing when it fires. */
  readonly signal: AbortSignal
}

/** One gate's answer: let the command run, or refuse it with a ready-made structured failure. */
export type SecurityExecGateDecision =
  /** The gate has no objection. */
  | { readonly kind: 'allow' }
  /** The gate refuses; `error` is the failure the tool body throws, carrying its own stable code and model-facing reason. */
  | { readonly kind: 'deny'; readonly error: HarnessError }

/**
 * A policy a Host registers on `ctx.securityBackend` and the `security_exec`
 * tool body consults before it runs anything. A gate owns its own rule, its own
 * stable code, and its own model-facing reason; the tool body only asks and
 * throws what a refusing gate hands back.
 */
export interface SecurityExecGate {
  /** Stable identity of the gate, used in logs. */
  readonly name: string
  /**
   * Decide whether one authorized command may run.
   * @param request - the authorized call and the command about to run.
   * @returns `allow`, or `deny` with the structured failure to throw.
   */
  authorize(request: SecurityExecGateRequest): Promise<SecurityExecGateDecision>
}

/**
 * A policy a Host registers on `ctx.securityBackend` to state which declared
 * tools accept proxy arguments and what those arguments are. The `security_exec`
 * tool body asks it before it opens a tunnel, so the declaration of a tool's
 * proxy arguments is read in the operation that executes.
 */
export interface SecurityExecProxyPolicy {
  /** Stable identity of the policy, used in logs. */
  readonly name: string
  /**
   * The proxy argument template one program declares.
   * @param program - the command's first `argv` entry.
   * @returns the declared words, or undefined when the program declares none.
   */
  proxyArgs(program: string): readonly string[] | undefined
}

/** The outcome of one finished command. */
export interface RunResult {
  /** Exit code, or null when a signal ended the command. */
  readonly exitCode: number | null
  /** Captured standard output, cut at the service's per-stream byte limit. */
  readonly stdout: string
  /** Captured standard error, cut at the service's per-stream byte limit. */
  readonly stderr: string
  /** Whether either stream was cut. */
  readonly truncated: boolean
  /** Wall-clock duration of the run in milliseconds. */
  readonly durationMs: number
}
