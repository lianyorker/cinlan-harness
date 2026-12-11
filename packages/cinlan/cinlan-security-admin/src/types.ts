/**
 * Wire types of the `securityAdmin` Remote namespace: the grant store, the
 * execution backends, the egress records, the toolchain findings, the declared
 * tool, egress, and backend limits, the score points, and the human score as
 * the settings page reads and writes them.
 * The record types come from the services that own them; everything here is
 * JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-admin/src/types
 */

import type {} from '@cinlan/clh-typert-protocol'
import type { BackendToolchain } from '@cinlan/clh-cinlan-security-toolkit/types'
import type { AuthorizationMode, GrantAction, GrantListing } from '@cinlan/clh-cinlan-security-scope/types'

export type { AuthorizationMode, Grant, GrantAction, GrantListing, GrantSkip } from '@cinlan/clh-cinlan-security-scope/types'
export type { BackendView } from '@cinlan/clh-cinlan-security-backend/types'
export type { EgressVerification } from '@cinlan/clh-cinlan-security-egress/types'
export type { BackendToolchain, PreflightReport } from '@cinlan/clh-cinlan-security-toolkit/types'
export type { HumanScoreView, HumanScoreWrite, ScorePointSave, ScoreRule } from '@cinlan/clh-cinlan-security-score/types'

/**
 * The grant store as the settings page reads it: the records, every file that carries none, and the
 * authorization mode in force. Under `open` the records only mark a range of targets and never stop a
 * call; under `strict` a call no valid record covers is denied.
 */
export type GrantListingView = GrantListing & {
  /** How the guard treats a call no valid grant covers. */
  readonly authorization: AuthorizationMode
}

/** One recorded preset selection of one session. */
export interface PresetSelection {
  /** The preset id the selection named. */
  readonly preset: string
  /** The session-log sequence number of the `agent-preset/selected` event. */
  readonly seq: number
}

/** What one session's stored log records about the preset it runs. */
export interface SessionPresetView {
  /**
   * The preset of the last selection, or the creation header's preset when the session never selected one;
   * the empty text when the log names none at all.
   */
  readonly current: string
  /** The preset the session's creation header records; it never changes with a later selection. */
  readonly header: string
  /** The most recent selections, oldest first, at most `maxPresetSelections` of them. */
  readonly selections: readonly PresetSelection[]
}

/** One backend's toolchain findings as the settings page reads them, without probing. */
export interface ToolkitView {
  /** Id of the backend the findings describe. */
  readonly backendId: string
  /** The cached findings, or null when the backend was never probed. */
  readonly toolchain: BackendToolchain | null
}

/** One declared tool as the settings page reads the manifest, without the commands that prove it. */
export interface ToolkitToolDeclaration {
  /** Tool name the first `argv` entry of a command must equal. */
  readonly name: string
  /** Action classes the tool serves; a refusal names an equivalent tool that covers the same class. */
  readonly requiredFor: readonly GrantAction[]
  /** Whether the declaration states a version command, so a version that cannot be read makes the tool `unknown`. */
  readonly versionDeclared: boolean
  /** Whether the declaration states the arguments that send the tool's traffic through a tunnel's proxy. */
  readonly proxyDeclared: boolean
}

/** The tool manifest and the probe limits the toolchain service runs with. */
export interface ToolkitConfigView {
  /** One entry per declared tool, in declaration order; empty when the deployment declares none. */
  readonly tools: readonly ToolkitToolDeclaration[]
  /** Milliseconds a probe's findings stay fresh. */
  readonly probeTtlMs: number
  /** Milliseconds one probe command may take. */
  readonly probeTimeoutMs: number
}

/** The DNS probe the egress policy runs to prove that one pool entry resolves names through the proxy. */
export interface EgressDnsProbeView {
  /** The deployment's own canary name the probe resolves; it is never a target. */
  readonly name: string
  /** Program and arguments, in which the literal word `{name}` stands for `name`. */
  readonly argv: readonly string[]
}

/** The probe endpoints, probe program, and verification lifetime the egress policy runs with. */
export interface EgressConfigView {
  /** Endpoints that answer with the address the asking machine leaves from; empty means no backend can be verified. */
  readonly egressProbeUrls: readonly string[]
  /** Program that reads one machine's egress address, with the endpoint appended as its last argument. */
  readonly probeProgram: string
  /** The DNS probe, or null when the deployment declares none, which leaves every pool entry unproved. */
  readonly dnsProbe: EgressDnsProbeView | null
  /** Milliseconds a verification stays fresh. */
  readonly verifyTtlMs: number
}

/** The limits the backend registry applies to every run, whatever a backend declares for itself. */
export interface BackendConfigView {
  /** Commands one backend admits at once, unless its own declaration states a limit. */
  readonly maxConcurrentPerBackend: number
  /** Longest wall-clock budget one run may ask for, in milliseconds. */
  readonly maxTimeoutMs: number
  /** Bytes retained per output stream of one run. */
  readonly maxOutputBytes: number
  /** Milliseconds a dynamic-forward tunnel may take to accept connections on its local port. */
  readonly tunnelTimeoutMs: number
}

/** Options of one `preflight()` call. */
export interface PreflightOptions {
  /** Probe the toolchain and verify egress again although fresh findings and a fresh record are cached. */
  readonly force?: boolean
}

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The composition mounts no service the method needs; `service` names it. */
    'security-admin/service-unavailable': { readonly service: string }
    /** The request is not usable; `detail` carries the reason the owning service gave. */
    'security-admin/invalid-request': { readonly detail: string }
    /** The grant store holds no record of the id the call named. */
    'security-admin/grant-missing': { readonly grantId: string }
    /** No registered backend has the id the call named. */
    'security-admin/unknown-backend': { readonly backendId: string }
    /** No stored session has the id the call named. */
    'security-admin/unknown-session': { readonly sessionId: string }
    /** The owning service could not complete the call; `detail` carries its reason. */
    'security-admin/failed': { readonly detail: string }
  }
}
