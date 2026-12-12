/**
 * The Redaction right-column tab's registry definition: what the tab type is.
 * The type is offered on the guide page for every Session; its body is the
 * keyed `sidebar.right.pane.tab` registration the plugin entry makes under
 * the same id.
 */

import type { SidebarRightTabDefinition } from '@cinlan/clh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import { TAB_ID, TAB_KIND } from './definition.ts'
import type { NS } from './locales.ts'

/**
 * The Redaction tab's registry definition.
 * @param t - namespace-bound translate, read fresh on every title call.
 * @returns the definition to register.
 */
export function redactionTabDefinition(t: TranslateNS<typeof NS>): SidebarRightTabDefinition {
  return {
    id: TAB_ID,
    kind: TAB_KIND,
    priority: 'builtin',
    title: () => t('settings.title'),
    // The guide page is where a person opens the tab; without an entry the type is unreachable.
    guide: [{
      id: 'cinlan-redaction',
      // After the security-research pages (40 and 41).
      order: 42,
      title: () => t('settings.title'),
      description: () => t('tab.guide'),
    }],
  }
}
