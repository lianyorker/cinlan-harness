/**
 * Shared identity and injected faces of the security research settings
 * surfaces: the preset ids every surface keys on, and the Remote calls each
 * card, the composition view, the Session panel section, and the Environment
 * row read or write.
 */

import type {
  BackendConfigView, BackendView, EgressConfigView, EgressVerification, Grant, GrantListingView, HumanScoreView, HumanScoreWrite,
  PreflightReport, ScorePointSave, ScoreRule, SessionPresetView, ToolkitConfigView, ToolkitView,
} from '@cinlan/clh-cinlan-security-admin/types'
import type { EngagementSummary, LedgerPage, PocRecord } from '@cinlan/clh-cinlan-security-range/types'
import type { AgentPresetDocument, AgentPresetRoster } from '@cinlan/clh-agent-preset-registry/types'
import type { LocalizedText } from '@cinlan/clh-package-manifest'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import type { GrantDialogRequest } from './grantDialogRequest.ts'

/** The Agent preset a security-research Session runs. */
export const SECURITY_PRESET = 'security-research'

/** The security-research presets whose composition the Orchestration page shows, in the order an engagement runs them. */
export const SECURITY_PRESET_IDS = [
  'security-research',
  'security-recon',
  'security-assess',
  'security-vuln',
  'security-exploit',
  'security-internal',
] as const

/** The Remote calls the authorization-scope card reads and writes. */
export interface GrantsCardInjected {
  hooks: {
    /** The requests the checkup card raises; a new sequence opens the dialog. */
    grantDialogRequest: ObservableSnapshot<GrantDialogRequest>
  }
  /**
   * Read the grant records, every file that carries none, and the authorization mode in force.
   */
  readonly listGrants: () => Promise<GrantListingView>
  /** Read every declared execution backend, whose ids a grant may name. */
  readonly listBackends: () => Promise<readonly BackendView[]>
  /** Save one grant record, replacing the record of the same id. */
  readonly saveGrant: (grant: Grant) => Promise<void>
  /** Remove one grant record. */
  readonly removeGrant: (id: string) => Promise<void>
}

/** The Remote calls the execution-host and egress card reads. */
export interface BackendsCardInjected {
  /** Read every declared execution backend. */
  readonly listBackends: () => Promise<readonly BackendView[]>
  /** Read the egress record of every backend without probing. */
  readonly describeEgress: () => Promise<readonly EgressVerification[]>
  /** Verify the egress of every declared backend and answer the records. */
  readonly verifyEgress: () => Promise<readonly EgressVerification[]>
}

/** The Remote calls the configuration-checkup card reads and triggers. */
export interface PreflightCardInjected {
  /** Report the readiness of every declared backend; `force` probes the toolchain and verifies egress again. */
  readonly preflight: (force?: boolean) => Promise<readonly PreflightReport[]>
  /** Read every declared execution backend. */
  readonly listBackends: () => Promise<readonly BackendView[]>
  /** Read the grant records and every file that carries none. */
  readonly listGrants: () => Promise<GrantListingView>
  /** Read the egress record of every backend without probing. */
  readonly describeEgress: () => Promise<readonly EgressVerification[]>
  /** Read the declared tools and the probe limits, without the commands that prove a tool. */
  readonly describeToolkitConfig: () => Promise<ToolkitConfigView>
  /** Read the declared egress probe endpoints and the verification lifetime. */
  readonly describeEgressConfig: () => Promise<EgressConfigView>
  /** Read the limits the backend registry applies to every run. */
  readonly describeBackendConfig: () => Promise<BackendConfigView>
  /** Drop the cached egress verification of every declared backend, so the next verification probes again. */
  readonly invalidateEgress: () => Promise<void>
  /** Verify the egress of every declared backend and answer the records. */
  readonly verifyEgress: () => Promise<readonly EgressVerification[]>
  /** Ask the authorization-scope card to open its dialog; the request reaches the card through the owner's source. */
  readonly requestGrantDialog: () => void
}

/** The Remote call the toolkit card reads. */
export interface ToolkitCardInjected {
  /** Read the cached toolchain findings of every declared backend. */
  readonly describeToolkit: () => Promise<readonly ToolkitView[]>
}

/** The Remote calls the score card reads and writes. */
export interface ScoreCardInjected {
  /** List the score points this deployment runs with. */
  readonly listScorePoints: () => Promise<readonly ScoreRule[]>
  /** Save one score-point definition. */
  readonly saveScorePoint: (point: ScorePointSave) => Promise<ScoreRule>
  /** Read the operator's human score of one engagement. */
  readonly getHumanScore: (engagementId: string) => Promise<HumanScoreView | null>
  /** Record the operator's human score of one engagement. */
  readonly recordHumanScore: (engagementId: string, input: HumanScoreWrite) => Promise<HumanScoreView>
  /** The engagements to choose from, or undefined while no panel mounts the securityRange namespace. */
  readonly listEngagements: (() => Promise<readonly EngagementSummary[]>) | undefined
}

/** The Remote call the knowledge-base card reads. */
export interface KnowledgeCardInjected {
  /** Read one bounded page of the POC knowledge base, or undefined while no panel mounts the securityRange namespace. */
  readonly listPocs: (() => Promise<LedgerPage<PocRecord>>) | undefined
}

/** The Remote calls the composition view reads. */
export interface OrchestrationPanelInjected {
  /** Read the declared Agent presets, or undefined while nothing mounts the agentPresets namespace. */
  readonly listPresets: (() => Promise<AgentPresetRoster>) | undefined
  /** Read one preset's declared composition, or undefined while nothing mounts the agentPresets namespace. */
  readonly readPreset: ((id: string) => Promise<AgentPresetDocument>) | undefined
  /** Resolve a declared name or description, which may carry translations, into the active locale's text. */
  readonly resolveText: (text: LocalizedText) => string
}

/** The Remote call and the navigation the Session panel section uses. */
export interface SecuritySectionInjected {
  /** Read what one session's stored log records about the preset it runs. */
  readonly describeSessionPreset: (sessionId: string) => Promise<SessionPresetView>
  /** Start a blank or new Session under the security-research preset with this opening prompt. */
  readonly startSecuritySession: (prompt: string) => void
}

/** The Remote calls the Environment row reads. */
export interface SecurityRowInjected {
  /** Read every declared execution backend. */
  readonly listBackends: () => Promise<readonly BackendView[]>
  /** Read the egress record of every backend without probing. */
  readonly describeEgress: () => Promise<readonly EgressVerification[]>
  /** Read the grant records and every file that carries none. */
  readonly listGrants: () => Promise<GrantListingView>
  /** Read the cached toolchain findings of every declared backend. */
  readonly describeToolkit: () => Promise<readonly ToolkitView[]>
}
