/**
 * Security research settings surfaces, browser half: the **Security research**
 * settings page with its six cards, the read-only **Orchestration** settings
 * page, the Session panel's security-research section with its preset-fallback
 * alert, and the Environment row of a security-research Session.
 *
 * The entry mounts the generated `securityAdmin` Remote contribution itself
 * and registers every card behind the Remote access gate of the endpoint that
 * fills it, so a card the current Peer may not read shows its own unavailable
 * state instead of disappearing. The `securityRange` and `agentPresets`
 * namespaces are owned by the packages that mount them: this entry reads them
 * through the mounted namespace service and never mounts a second copy.
 */
import type { Context as ClientContext } from '@cinlan/cordis'
import type { RemoteResult } from '@cinlan/clh-typert-protocol'
// Type-only: the `remote` service and its `$mount` face, the `remoteAccess` merge, and the dictionaries.
import type {} from '@cinlan/clh-api-gateway/client'
import type {} from '@cinlan/clh-api-remotes/client'
import type {} from '@cinlan/clh-api-remote-access/client'
import type {} from '@cinlan/clh-client-locale/client'
// Type-only: the settings slot contract, the renderer, the Session adapter, the Session panel, and Workspace navigation.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type {} from '@cinlan/clh-client-ui-renderer/client'
import type {} from '@cinlan/clh-client-ui-session/client'
import type {} from '@cinlan/clh-client-ui-session-panel/client'
import type {} from '@cinlan/clh-client-ui-workspace/client'
// Type-only: the namespaces this entry mounts or reads, and the card slots its group declares.
import type {} from '@cinlan/clh-cinlan-security-admin/remote'
import type {} from '@cinlan/clh-cinlan-security-range/remote'
import type {} from '@cinlan/clh-agent-preset-registry/remote'
import type {} from './slots.ts'
import type { EngagementSummary, LedgerPage, PocRecord } from '@cinlan/clh-cinlan-security-range/types'
import type { AgentPresetDocument, AgentPresetRoster } from '@cinlan/clh-agent-preset-registry/types'
import securityAdminRemote from '@cinlan/clh-cinlan-security-admin/remote'
import { BackendsCard } from './BackendsCard.tsx'
import { createGrantDialogRequest } from './grantDialogRequest.ts'
import { GrantsCard } from './GrantsCard.tsx'
import { KnowledgeCard } from './KnowledgeCard.tsx'
import { PreflightCard } from './PreflightCard.tsx'
import { OrchestrationPanel } from './OrchestrationPanel.tsx'
import { ScoreCard } from './ScoreCard.tsx'
import { SecurityEnvironmentRow } from './SecurityEnvironmentRow.tsx'
import { SecurityOrchestrationSection } from './SecurityOrchestrationSection.tsx'
import { SecuritySection } from './SecuritySection.tsx'
import { SecuritySettingsSection } from './SecuritySettingsSection.tsx'
import { ToolkitCard } from './ToolkitCard.tsx'
import {
  SECURITY_PRESET, type BackendsCardInjected, type GrantsCardInjected, type KnowledgeCardInjected,
  type OrchestrationPanelInjected, type PreflightCardInjected, type ScoreCardInjected, type SecurityRowInjected,
  type SecuritySectionInjected, type ToolkitCardInjected,
} from './definition.ts'
import { en, ja, es, fr, de, ru, pt, zh, NS, type CinlanSecurityAdminKey } from './locales.ts'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Security research settings copy. */
    'cinlanSecurityAdmin': CinlanSecurityAdminKey
  }
}

export type { CinlanSecurityAdminKey } from './locales.ts'
export type { SecuritySectionProps } from './SecuritySection.tsx'
export type { SecurityEnvironmentRowProps } from './SecurityEnvironmentRow.tsx'

/** The namespace services this entry reads without mounting them. */
type SecurityRangeNamespace = ClientContext['remote']['securityRange']
type AgentPresetsNamespace = ClientContext['remote']['agentPresets']

/**
 * Unwrap one Remote result into its value, throwing a failure that names the
 * operation, the code, the message, and the owning service's own detail.
 * @param call - the Remote call to await.
 * @param operation - the endpoint name the failure names.
 * @returns the value the call answered.
 */
async function unwrap<Value>(call: Promise<RemoteResult<Value>>, operation: string): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  const { code, message, details } = result.error
  const detail = typeof details === 'object' && 'detail' in details && typeof details.detail === 'string'
    ? details.detail
    : undefined
  throw new Error(detail === undefined
    ? `${operation} failed: ${code}: ${message}`
    : `${operation} failed: ${code}: ${message}: ${detail}`)
}

/**
 * Unwrap one Remote write into its value, throwing the owning service's own
 * detail when the namespace refused the request as unusable, so a surface that
 * saves at once shows the reason the service gave and nothing else.
 * @param call - the Remote call to await.
 * @param operation - the endpoint name the failure names when it carries no detail.
 * @returns the value the call answered.
 */
async function unwrapDetail<Value>(call: Promise<RemoteResult<Value>>, operation: string): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  const { code, message, details } = result.error
  const detail = typeof details === 'object' && 'detail' in details && typeof details.detail === 'string'
    ? details.detail
    : undefined
  throw new Error(detail === undefined ? `${operation} failed: ${code}: ${message}` : detail)
}

/** Required client service: the Remote mount face this entry mounts its namespace through. */
export const inject = ['remote']

/**
 * Mount the `securityAdmin` namespace and register the settings page, the Session panel section, and the Environment row.
 * @param ctx - the browser plugin context.
 * @returns disposer that withdraws the registrations and then the namespace.
 */
export async function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  const unmount = await ctx.remote.$mount(securityAdminRemote)
  const ui = ctx.inject(
    ['remote.securityAdmin', 'slots', 'locale', 'remoteAccess', 'uiWorkspace', 'uiSession'],
    registerSurfaces,
  )
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmount()
    throw error
  }
  return async () => { await ui.dispose(); await unmount() }
}

/**
 * Register the dictionaries, the Security research page and its six cards, the Orchestration page,
 * the Session panel section, and the Environment row.
 * @param ctx - the browser context carrying the mounted namespace, the slots, the dictionaries, access answers, and Workspace navigation.
 */
function registerSurfaces(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'client-ui-security-admin: dictionaries')
  const t = ctx.locale.bind(NS)
  const admin = ctx.remote.securityAdmin
  // The checkup card and the authorization-scope card are separate registrations, so the request that opens the
  // authorization dialog is owned here: the checkup card writes it, the authorization-scope card reads the source.
  const grantDialog = createGrantDialogRequest()

  const grantsFace = (): GrantsCardInjected => ({
    hooks: { grantDialogRequest: grantDialog.source },
    listGrants: async () => unwrap(admin.listGrants(), 'securityAdmin.listGrants'),
    listBackends: async () => unwrap(admin.listBackends(), 'securityAdmin.listBackends'),
    // A refused record shows the owning service's own detail under a localized prefix, without the transport's wording.
    saveGrant: async (grant) => { await unwrapDetail(admin.saveGrant(grant), 'securityAdmin.saveGrant') },
    removeGrant: async (id) => { await unwrap(admin.removeGrant(id), 'securityAdmin.removeGrant') },
  })
  const backendsFace = (): BackendsCardInjected => ({
    listBackends: async () => unwrap(admin.listBackends(), 'securityAdmin.listBackends'),
    describeEgress: async () => unwrap(admin.describeEgress(), 'securityAdmin.describeEgress'),
    // The generated face checks arity, so an omitted optional argument is passed explicitly.
    verifyEgress: async () => unwrap(admin.verifyEgress(undefined), 'securityAdmin.verifyEgress'),
  })
  const preflightFace = (): PreflightCardInjected => ({
    // The generated face checks arity, so an omitted optional argument is passed explicitly.
    preflight: async force => unwrap(admin.preflight(undefined, force === true ? { force: true } : undefined), 'securityAdmin.preflight'),
    listBackends: async () => unwrap(admin.listBackends(), 'securityAdmin.listBackends'),
    listGrants: async () => unwrap(admin.listGrants(), 'securityAdmin.listGrants'),
    describeEgress: async () => unwrap(admin.describeEgress(), 'securityAdmin.describeEgress'),
    describeToolkitConfig: async () => unwrap(admin.describeToolkitConfig(), 'securityAdmin.describeToolkitConfig'),
    describeEgressConfig: async () => unwrap(admin.describeEgressConfig(), 'securityAdmin.describeEgressConfig'),
    describeBackendConfig: async () => unwrap(admin.describeBackendConfig(), 'securityAdmin.describeBackendConfig'),
    invalidateEgress: async () => { await unwrap(admin.invalidateEgress(undefined), 'securityAdmin.invalidateEgress') },
    verifyEgress: async () => unwrap(admin.verifyEgress(undefined), 'securityAdmin.verifyEgress'),
    requestGrantDialog: grantDialog.request,
  })
  const toolkitFace = (): ToolkitCardInjected => ({
    describeToolkit: async () => unwrap(admin.describeToolkit(), 'securityAdmin.describeToolkit'),
  })
  // The main panel owns the securityRange namespace; its engagement list and POC library are read through the mounted service.
  // `ctx.get` types only top-level service names, so the namespace service is read through one assertion.
  const range = ctx.get('remote.securityRange') as SecurityRangeNamespace | undefined
  const scoreFace = (): ScoreCardInjected => ({
    listScorePoints: async () => unwrap(admin.listScorePoints(), 'securityAdmin.listScorePoints'),
    saveScorePoint: async point => unwrapDetail(admin.saveScorePoint(point), 'securityAdmin.saveScorePoint'),
    getHumanScore: async engagementId => unwrap(admin.getHumanScore(engagementId), 'securityAdmin.getHumanScore'),
    recordHumanScore: async (engagementId, input) => unwrap(admin.recordHumanScore(engagementId, input), 'securityAdmin.recordHumanScore'),
    listEngagements: range === undefined
      ? undefined
      : async (): Promise<readonly EngagementSummary[]> => unwrap(range.listEngagements(), 'securityRange.listEngagements'),
  })
  const knowledgeFace = (): KnowledgeCardInjected => ({
    listPocs: range === undefined
      ? undefined
      : async (): Promise<LedgerPage<PocRecord>> => unwrap(range.listPocs({}), 'securityRange.listPocs'),
  })
  // The preset surfaces own the agentPresets namespace; the roster and one composition are read through the mounted service.
  const presets = ctx.get('remote.agentPresets') as AgentPresetsNamespace | undefined
  const orchestrationFace = (): OrchestrationPanelInjected => ({
    listPresets: presets === undefined
      ? undefined
      : async (): Promise<AgentPresetRoster> => unwrap(presets.list(), 'agentPresets.list'),
    readPreset: presets === undefined
      ? undefined
      : async (id): Promise<AgentPresetDocument> => unwrap(presets.read(id), 'agentPresets.read'),
    // A preset may declare its name and description in several languages, so the list resolves them per render.
    resolveText: text => ctx.locale.resolveText(text),
  })
  const sectionFace = (): SecuritySectionInjected => ({
    describeSessionPreset: async sessionId => unwrap(admin.describeSessionPreset(sessionId), 'securityAdmin.describeSessionPreset'),
    // Workspace navigation reuses a blank Session or creates one, which is the only Session a locked preset can start on.
    startSecuritySession: (prompt) => {
      ctx.uiWorkspace.startSession(undefined, { agentPreset: SECURITY_PRESET, prompt, whenDraftExists: 'replace' })
    },
  })
  const rowFace = (): SecurityRowInjected => ({
    listBackends: async () => unwrap(admin.listBackends(), 'securityAdmin.listBackends'),
    describeEgress: async () => unwrap(admin.describeEgress(), 'securityAdmin.describeEgress'),
    listGrants: async () => unwrap(admin.listGrants(), 'securityAdmin.listGrants'),
    describeToolkit: async () => unwrap(admin.describeToolkit(), 'securityAdmin.describeToolkit'),
  })

  // The page itself is always registered, so a card the session may not read leaves its own unavailable state in place.
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'security-research',
    // After General settings (0), before Models (10).
    order: 5,
    label: () => t('settings.title'),
    locale: NS,
    children: {
      'settings.securityResearch.grants': { kind: 'single', scope: 'root' },
      'settings.securityResearch.backends': { kind: 'single', scope: 'root' },
      'settings.securityResearch.preflight': { kind: 'single', scope: 'root' },
      'settings.securityResearch.toolkit': { kind: 'single', scope: 'root' },
      'settings.securityResearch.score': { kind: 'single', scope: 'root' },
      'settings.securityResearch.knowledge': { kind: 'single', scope: 'root' },
    },
  }, SecuritySettingsSection))

  // The Orchestration page is always registered too, so the view the session may not read leaves its own unavailable state in place.
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'security-orchestration',
    // Right after Security research (5), before Models (10).
    order: 6,
    label: () => t('orchestration.page.title'),
    locale: NS,
    children: {
      'settings.securityOrchestration.list': { kind: 'single', scope: 'root' },
    },
  }, SecurityOrchestrationSection))

  ctx.effect(() => ctx.remoteAccess.whenAccess('securityAdmin/listGrants', function* () {
    yield ctx.slots.inject('settings.securityResearch.grants', () => ctx.slots.register({
      name: 'settings.securityResearch.grants',
      locale: NS,
      inject: grantsFace,
    }, GrantsCard))
  }), 'client-ui-security-admin: grants card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityAdmin/listBackends', function* () {
    yield ctx.slots.inject('settings.securityResearch.backends', () => ctx.slots.register({
      name: 'settings.securityResearch.backends',
      locale: NS,
      inject: backendsFace,
    }, BackendsCard))
  }), 'client-ui-security-admin: backends card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityAdmin/preflight', function* () {
    yield ctx.slots.inject('settings.securityResearch.preflight', () => ctx.slots.register({
      name: 'settings.securityResearch.preflight',
      locale: NS,
      inject: preflightFace,
    }, PreflightCard))
  }), 'client-ui-security-admin: preflight card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityAdmin/describeToolkit', function* () {
    yield ctx.slots.inject('settings.securityResearch.toolkit', () => ctx.slots.register({
      name: 'settings.securityResearch.toolkit',
      locale: NS,
      inject: toolkitFace,
    }, ToolkitCard))
  }), 'client-ui-security-admin: toolkit card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityAdmin/listScorePoints', function* () {
    yield ctx.slots.inject('settings.securityResearch.score', () => ctx.slots.register({
      name: 'settings.securityResearch.score',
      locale: NS,
      inject: scoreFace,
    }, ScoreCard))
  }), 'client-ui-security-admin: score card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('securityRange/listPocs', function* () {
    yield ctx.slots.inject('settings.securityResearch.knowledge', () => ctx.slots.register({
      name: 'settings.securityResearch.knowledge',
      locale: NS,
      inject: knowledgeFace,
    }, KnowledgeCard))
  }), 'client-ui-security-admin: knowledge card')
  ctx.effect(() => ctx.remoteAccess.whenAccess('agentPresets/list', function* () {
    yield ctx.slots.inject('settings.securityOrchestration.list', () => ctx.slots.register({
      name: 'settings.securityOrchestration.list',
      locale: NS,
      inject: orchestrationFace,
    }, OrchestrationPanel))
  }), 'client-ui-security-admin: composition view')

  ctx.slots.inject('conversation.session.panel.section', () => ctx.slots.register({
    name: 'conversation.session.panel.section',
    id: 'security-research',
    // After subagents (200), before shared tasks (250).
    order: 210,
    label: () => t('section.title'),
    locale: NS,
    inject: sectionFace,
  }, SecuritySection))

  // The Environment row exists only while the main view's Session runs the security-research preset.
  ctx.effect(() => {
    let disposeRow: (() => void) | undefined
    let stopPreset = (): void => {}
    const reconcile = (): void => {
      const preset = ctx.uiSession.adapter.current.getSnapshot().keyedHooks.projection?.('agentPreset')?.getSnapshot()
      const wanted = preset === SECURITY_PRESET
      if (wanted === (disposeRow !== undefined)) return
      if (!wanted) {
        disposeRow?.()
        disposeRow = undefined
        return
      }
      disposeRow = ctx.slots.inject('conversation.session.panel.environment.row', () => ctx.slots.register({
        name: 'conversation.session.panel.environment.row',
        id: 'security-research',
        order: 50,
        locale: NS,
        inject: rowFace,
      }, SecurityEnvironmentRow))
    }
    const rebind = (): void => {
      stopPreset()
      const face = ctx.uiSession.adapter.current.getSnapshot().keyedHooks.projection?.('agentPreset')
      stopPreset = face === undefined ? () => {} : face.subscribe(reconcile)
      reconcile()
    }
    rebind()
    const stopCurrent = ctx.uiSession.adapter.current.subscribe(rebind)
    return () => {
      stopCurrent()
      stopPreset()
      disposeRow?.()
    }
  }, 'client-ui-security-admin: environment row')
}
