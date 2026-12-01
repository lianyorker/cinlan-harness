/** Static Browser tab type and guide declaration. */
import type { ShortcutCommandId } from '@cinlan/clh-client-shortcuts/client'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import { GuideArtworkBrowser } from '@cinlan/clh-client-ui-primitives/client'
import type { SidebarRightTabDefinition } from '@cinlan/clh-client-ui-sidebar-right/client'
import type {} from './locales.ts'

/** Browser tab kind. */
export const BROWSER_KIND = 'browser'

/** Browser implementation identity and keyed Slot dispatch key. */
export const BROWSER_ID = '@cinlan/clh-client-ui-sidebar-browser'

/** Build the Browser type with locale-live copy. */
export function browserDefinition(t: TranslateNS<'sidebarBrowser'>): SidebarRightTabDefinition {
  return {
    id: BROWSER_ID,
    kind: BROWSER_KIND,
    multiple: true,
    priority: 'builtin',
    title: () => t('type.label'),
    guide: [{
      id: 'new', commandId: 'browser.new' as ShortcutCommandId, order: 30, title: () => t('guide.title'),
      description: () => t('guide.description'), icon: GuideArtworkBrowser,
    }],
  }
}
