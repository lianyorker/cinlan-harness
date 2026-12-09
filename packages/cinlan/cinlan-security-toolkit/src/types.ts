/**
 * Types of the security toolchain: the declarative tool manifest a deployment
 * configures, what one probe found on one backend, and the preflight report
 * that folds those findings together. Everything here is JSON-serializable by
 * construction.
 * @module @cinlan/clh-cinlan-security-toolkit/src/types
 */

import type { GrantAction } from '@cinlan/clh-cinlan-security-scope'

/**
 * What one probe learned about one tool on one backend. `present` means the
 * declared probe command ran and exited zero, and — when a version command is
 * declared — that the version could be read; `missing` means every probe
 * command ran and exited non-zero; `unknown` means a probe could not be read,
 * which is never treated as present.
 */
export type ToolState = 'present' | 'missing' | 'unknown'

/** One tool a deployment declares as runnable through the security execution tool. */
export interface ToolDeclaration {
  /** Tool name; the first `argv` entry of a command must equal it. */
  readonly name: string
  /**
   * Command that proves the tool is usable on a backend: exit zero means present, any other exit means missing.
   * The literal word `{locator}` is replaced by `where.exe` on Windows and `which` on POSIX.
   */
  readonly probeArgv: readonly string[]
  /** Command that prints the tool's version; when declared, a version that cannot be read makes the tool `unknown`. */
  readonly versionArgv?: readonly string[]
  /** Action classes the tool serves; used to name an equivalent tool when this one is unavailable. */
  readonly requiredFor: readonly GrantAction[]
  /**
   * Words appended to a command that runs on this machine while its traffic
   * leaves through a dynamic-forward tunnel; the literal word `{socks}` in a
   * word is replaced by the tunnel's SOCKS endpoint, and every other word is
   * passed as it stands. Declaring these words asserts that the tool sends its
   * traffic through the proxy they name; nothing can enforce that, so a
   * declaration that is wrong is a best-effort risk of the tunnel call.
   */
  readonly proxyArgs?: readonly string[]
}

/** One tool's finding on one backend. */
export interface ToolFinding {
  /** The declared tool name. */
  readonly name: string
  /** What the probe learned. */
  readonly state: ToolState
  /** First non-empty line of the version command's output; absent unless the state is `present` and a version was read. */
  readonly version?: string
}

/** Every declared tool's finding on one backend. */
export interface BackendToolchain {
  /** Id of the backend that was probed. */
  readonly backendId: string
  /** Epoch milliseconds of the probe. */
  readonly checkedAt: number
  /** Epoch milliseconds after which the findings are probed again. */
  readonly expiresAt: number
  /** One finding per declared tool, in declaration order. */
  readonly tools: readonly ToolFinding[]
  /** Stable code of the backend failure that made a probe unreadable, when one did. */
  readonly failure?: string
}

/**
 * One item of a preflight report: connectivity, the final host key, the chain
 * of jump hosts, the trust of every hop, egress identity, the proxy pool a
 * backend declares, toolchain, resources, and the helper an `ssh-helper`
 * backend runs through.
 */
export type PreflightCheckName =
  | 'connectivity' | 'host-key' | 'jump-chain' | 'hop-trust' | 'egress' | 'proxy-pool' | 'toolchain' | 'resources'
  | 'helper'

/** What one preflight item concluded. `unknown` is never reported as `ok`. */
export type PreflightStatus = 'ok' | 'need-config' | 'blocked' | 'unknown'

/** One preflight item with the sentence that explains it. */
export interface PreflightCheck {
  /** Which item this is. */
  readonly check: PreflightCheckName
  /** What the item concluded. */
  readonly status: PreflightStatus
  /** One short sentence naming the evidence; it never contains an address or a credential. */
  readonly detail: string
}

/** One backend's preflight: the overall status and the item that produced it. */
export interface PreflightReport {
  /** Id of the backend that was checked. */
  readonly backendId: string
  /** The worst status among the items: `blocked`, then `need-config`, then `unknown`, then `ok`. */
  readonly status: PreflightStatus
  /** Every item, in a fixed order. */
  readonly checks: readonly PreflightCheck[]
  /** Epoch milliseconds of the report. */
  readonly checkedAt: number
}

/** Options of one probe or preflight. */
export interface ProbeOptions {
  /** Probe again although fresh findings are cached. */
  readonly force?: boolean
  /** Caller cancellation; probing stops when it fires. */
  readonly signal?: AbortSignal
}
