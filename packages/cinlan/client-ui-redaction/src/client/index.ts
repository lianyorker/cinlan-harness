/**
 * Redaction browser surfaces: the **Redaction** entry of the Settings page and
 * the **Redaction** tab of the right Sidebar. The entry mounts the generated
 * `redaction` Remote contribution itself and registers the settings section
 * while the current Peer may read the settings, so a session that may not
 * write them sees the page read-only instead of without it. The tab type is
 * registered for every Session; its body follows the Remote access of the
 * record listing, and a tab the session may not read shows that instead.
 */

import type { Context as ClientContext } from '@cinlan/cordis'
import type { RemoteResult } from '@cinlan/clh-typert-protocol'
// Type-only: the `remote` service and its `$mount` face, the forwarded session notifications, the access gate, and the dictionaries.
import type {} from '@cinlan/clh-api-gateway/client'
import type {} from '@cinlan/clh-api-remotes/client'
import type {} from '@cinlan/clh-api-remote-access/client'
import type {} from '@cinlan/clh-client-locale/client'
// Type-only: the slot service, the settings slot contract, and the right column.
import type {} from '@cinlan/clh-client-ui-renderer/client'
import type {} from '@cinlan/clh-client-ui-settings/client'
import type {} from '@cinlan/clh-client-ui-sidebar-right/client'
import type {} from '@cinlan/clh-client-ui-slots/client'
// Type-only: the namespace this entry mounts.
import type {} from '@cinlan/clh-cinlan-redaction/remote'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import redactionRemote from '@cinlan/clh-cinlan-redaction/remote'
import { DeniedTab } from './DeniedTab.tsx'
import {
  RedactionCallError, SETTINGS_SECTION_ID, TAB_ID, type RedactionFailure, type RedactionSettingsInjected, type RedactionTabInjected,
} from './definition.ts'
import { en, ja, es, fr, de, ru, pt, zh, NS, type CinlanRedactionKey } from './locales.ts'
import { RedactionSettingsSection } from './RedactionSettingsSection.tsx'
import { RedactionTab } from './RedactionTab.tsx'
import { redactionTabDefinition } from './tab-definition.ts'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Redaction settings and tab copy. */
    'cinlanRedaction': CinlanRedactionKey
  }
}

export type { CinlanRedactionKey } from './locales.ts'

/** Remote calls and the access answers they depend on. */
type Remote = ClientContext['remote']['redaction']
type Access = ClientContext['remoteAccess']

/** Required client service: the Remote mount face this entry mounts its namespace through. */
export const inject = ['remote']

/**
 * Unwrap one Remote result into its value, throwing the owning service's own reason otherwise.
 * @param operation - the endpoint name the failure names when it carries no detail.
 * @param call - the Remote call to await.
 * @returns the value the call answered.
 * @throws {RedactionCallError} with the kind of refusal and the service's own detail.
 */
async function unwrap<Value>(operation: string, call: Promise<RemoteResult<Value>>): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  const { code, message, details } = result.error
  const detail = typeof details === 'object' && 'detail' in details && typeof details.detail === 'string'
    ? details.detail
    : undefined
  const failure: RedactionFailure = code === 'redaction/invalid-request'
    ? 'invalid'
    : code === 'redaction/revision-conflict'
      ? 'conflict'
      : code === 'redaction/service-unavailable' ? 'unavailable' : 'failed'
  throw new RedactionCallError(failure, detail === undefined ? `${operation} failed: ${code}: ${message}` : detail)
}

/**
 * Mount the `redaction` namespace and register the settings section and the right-column tab.
 * @param ctx - the browser plugin context.
 * @returns disposer that withdraws the registrations and then the namespace.
 */
export async function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  const unmount = await ctx.remote.$mount(redactionRemote)
  const ui = ctx.inject(['remote.redaction', 'slots', 'locale', 'remoteAccess', 'sidebarRightTabs'], registerSurfaces)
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
 * Register the dictionaries, the settings section, the tab type, and the tab body.
 * @param ctx - the browser context carrying the mounted namespace, the slots, the dictionaries, the access gate, and the tab registry.
 */
function registerSurfaces(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'client-ui-redaction: dictionaries')
  const t = ctx.locale.bind(NS)
  const remote: Remote = ctx.remote.redaction
  const access: Access = ctx.remoteAccess
  const describe = async () => { return await unwrap('redaction.describe', remote.describe()) }
  const settingsFace = (): RedactionSettingsInjected => ({
    describe,
    update: async (changes, revision) => { return await unwrap('redaction.update', remote.update(changes, revision)) },
    preview: async (text) => { return await unwrap('redaction.preview', remote.preview(text)) },
  })
  // One counter for the session notifications the tab reads again on: a Session that started or finished a turn,
  // and a Session that received a user message.
  const activity = createSnapshotStore(0)
  const bump = (): void => { activity.set(activity.getSnapshot() + 1) }
  ctx.effect(() => {
    const stopStatus = ctx.remote.$on('api-session/status', bump)
    const stopActivity = ctx.remote.$on('api-session/activity', bump)
    return () => {
      stopActivity()
      stopStatus()
    }
  }, 'client-ui-redaction: session activity')
  const tabFace = (): RedactionTabInjected => ({
    hooks: { activity },
    describe,
    listRequests: async (sessionId, limit) => { return await unwrap('redaction.listRequests', remote.listRequests(sessionId, limit)) },
    getRequest: async (sessionId, requestId) => { return await unwrap('redaction.getRequest', remote.getRequest(sessionId, requestId)) },
    formatTime: (iso) => { return new Date(iso).toLocaleString(ctx.locale.getLocale().active) },
  })

  ctx.effect(() => access.whenAccess('redaction/describe', () =>
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section',
      id: SETTINGS_SECTION_ID,
      // After the security pages (5 and 6), before Models (10).
      order: 7,
      label: () => t('settings.title'),
      locale: NS,
      inject: settingsFace,
    }, RedactionSettingsSection))), 'client-ui-redaction: settings section')

  ctx.effect(() => ctx.sidebarRightTabs.register(redactionTabDefinition(t)), 'client-ui-redaction: tab type')

  // The tab body follows the access answer of the listing: the reading body while the session may list the
  // records, the denied notice otherwise, and back again when the answer moves.
  ctx.effect(() => {
    let disposeBody: (() => void) | undefined
    let allowed = false
    const settle = (): void => {
      disposeBody?.()
      disposeBody = ctx.slots.inject('sidebar.right.pane.tab', () => allowed
        ? ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS, inject: tabFace }, RedactionTab)
        : ctx.slots.register({ name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS }, DeniedTab))
    }
    const stop = access.whenAccess('redaction/listRequests', () => {
      allowed = true
      settle()
      return () => {
        allowed = false
        settle()
      }
    })
    settle()
    return () => {
      stop()
      disposeBody?.()
    }
  }, 'client-ui-redaction: tab body')
}
