/**
 * Wire types of the `cinlanMcpSsh` Remote namespace and the SSH-transport MCP server entries this package owns.
 * Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-mcp-ssh/src/types
 */

import type {} from '@cinlan/clh-typert-protocol'

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The ssh executable could not be resolved on the Host. */
    'cinlan-mcp-ssh/ssh-missing': { readonly executable: string }
    /** ssh ran but the probe failed for a reason other than the connection itself, such as an invalid alias. */
    'cinlan-mcp-ssh/command-failed': { readonly operation: string; readonly detail: string }
  }
}

/** How one host probe ended. */
export type SshProbeVerdict = 'reachable' | 'unknown-key' | 'changed-key' | 'unreachable'

/** The outcome of one `ssh … true` probe of a host. */
export interface SshProbeResult {
  /**
   * `reachable`: the command ran. `unknown-key`: no recorded key matched and none was accepted.
   * `changed-key`: the offered key differs from the recorded or pinned one. `unreachable`: no key exchange completed.
   */
  readonly verdict: SshProbeVerdict
  /** SHA256 fingerprint of the key the host offered, when a key exchange completed. */
  readonly fingerprint?: string
  /** ssh's own output, trimmed, for the `unreachable` verdict. */
  readonly output?: string
  /** Wall-clock duration of the probe in milliseconds. */
  readonly durationMs: number
}

/** Where a listed host comes from. */
export type SshHostSource = 'config' | 'manual'

/** One host the SSH settings section lists. */
export interface SshHostView {
  /** The alias a connection names; for a manual host, the alias its entry declares. */
  readonly alias: string
  /** `user@host:port` with every part OpenSSH would use; a part it derives is left out. */
  readonly target: string
  /** `ProxyJump` of the alias, when its configuration declares one. */
  readonly proxyJump?: string
  /** The identity file the connection uses, when one is configured. */
  readonly identityFile?: string
  /** A display label; set only for manual hosts. */
  readonly label?: string
  /** Whether the alias comes from the OpenSSH configuration or from the manual list. */
  readonly source: SshHostSource
}

/** A host added by hand: an alias plus the `user@host:port` OpenSSH connects to, with optional connection settings. */
export interface SshManualHost {
  /** Alias the connection names; it must not start with a hyphen. */
  readonly alias: string
  /** `user@host:port`; the user and port are optional. */
  readonly target: string
  /** Display label; absent shows the alias alone. */
  readonly label?: string
  /** Identity file passed as `-i`; absent uses the user's default identities. */
  readonly identityFile?: string
  /** Jump host passed as `ProxyJump`; absent connects directly. */
  readonly proxyJump?: string
}

/** One MCP server that runs on a remote host over SSH; this package registers it with the MCP manager. */
export interface SshMcpServer {
  /** Remote alias the server runs on; a host the SSH settings section lists. */
  readonly host: string
  /** Command started on the host, through its login shell. */
  readonly command: string
  /** Arguments passed to the command. */
  readonly args: readonly string[]
  /** Environment variables set on the host before the command; values may use `${credential:REF}` templates. */
  readonly env: Readonly<Record<string, string>>
  /** Whether the server is registered with the MCP manager and its tools are offered. */
  readonly enabled: boolean
  /** Per-attempt startup budget in milliseconds, including the SSH connection. */
  readonly startupTimeoutMs: number
  /** `on-demand` keeps the server's tools out of every tool list until an agent loads them. */
  readonly toolLoading: 'eager' | 'on-demand'
}
