/**
 * Slot declarations of the security research settings surfaces: the six cards of
 * the Security research settings page and the composition view of the
 * Orchestration page. Each slot is registered by the Remote access gate of the
 * endpoint that fills it, so a page renders a slot the current Peer may not
 * read as its own unavailable state instead of dropping it.
 */

import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list the pages register into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type {
  BackendsCardInjected, GrantsCardInjected, KnowledgeCardInjected, OrchestrationPanelInjected, PreflightCardInjected,
  ScoreCardInjected, ToolkitCardInjected,
} from './definition.ts'
import type { NS } from './locales.ts'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface SlotMap {
    /** Authorization-scope card of the Security research page. */
    'settings.securityResearch.grants': { kind: 'single'; scope: 'root' }
    /** Execution-host and egress card of the Security research page. */
    'settings.securityResearch.backends': { kind: 'single'; scope: 'root' }
    /** Environment-check card of the Security research page. */
    'settings.securityResearch.preflight': { kind: 'single'; scope: 'root' }
    /** Toolkit card of the Security research page. */
    'settings.securityResearch.toolkit': { kind: 'single'; scope: 'root' }
    /** Score card of the Security research page. */
    'settings.securityResearch.score': { kind: 'single'; scope: 'root' }
    /** Knowledge-base card of the Security research page. */
    'settings.securityResearch.knowledge': { kind: 'single'; scope: 'root' }
    /** Composition view of the Orchestration page. */
    'settings.securityOrchestration.list': { kind: 'single'; scope: 'root' }
  }
}

/** The six card slots the Security research page renders, in display order. */
export const SECURITY_CARD_SLOTS = [
  'settings.securityResearch.grants',
  'settings.securityResearch.backends',
  'settings.securityResearch.preflight',
  'settings.securityResearch.toolkit',
  'settings.securityResearch.score',
  'settings.securityResearch.knowledge',
] as const

/** One card slot of the Security research page. */
export type SecurityCardSlot = typeof SECURITY_CARD_SLOTS[number]

/** Full props of the Security research page body. */
export type SecuritySettingsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsRenderSlots<SecurityCardSlot>
  & PropsLocale<typeof NS>

/** Full props of the Orchestration page body. */
export type SecurityOrchestrationSectionProps =
  PropsRuntime<'settings.section'>
  & PropsRenderSlots<'settings.securityOrchestration.list'>
  & PropsLocale<typeof NS>

/** Full props of the authorization-scope card. */
export type GrantsCardProps = PropsRuntime<'settings.securityResearch.grants'>
& InjectFace<GrantsCardInjected>
& PropsLocale<typeof NS>

/** Full props of the execution-host and egress card. */
export type BackendsCardProps = PropsRuntime<'settings.securityResearch.backends'>
& InjectFace<BackendsCardInjected>
& PropsLocale<typeof NS>

/** Full props of the environment-check card. */
export type PreflightCardProps = PropsRuntime<'settings.securityResearch.preflight'>
& InjectFace<PreflightCardInjected>
& PropsLocale<typeof NS>

/** Full props of the toolkit card. */
export type ToolkitCardProps = PropsRuntime<'settings.securityResearch.toolkit'>
& InjectFace<ToolkitCardInjected>
& PropsLocale<typeof NS>

/** Full props of the score card. */
export type ScoreCardProps = PropsRuntime<'settings.securityResearch.score'>
& InjectFace<ScoreCardInjected>
& PropsLocale<typeof NS>

/** Full props of the knowledge-base card. */
export type KnowledgeCardProps = PropsRuntime<'settings.securityResearch.knowledge'>
& InjectFace<KnowledgeCardInjected>
& PropsLocale<typeof NS>

/** Full props of the composition view. */
export type OrchestrationPanelProps = PropsRuntime<'settings.securityOrchestration.list'>
& InjectFace<OrchestrationPanelInjected>
& PropsLocale<typeof NS>
