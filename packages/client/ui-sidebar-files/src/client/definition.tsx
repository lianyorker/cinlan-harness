/**
 * Stage one of this package's registration: what the `files` tab type IS.
 *
 * The type is a page, not a viewer: it claims no address. The guide page offers
 * it as an entry box, and the tree opens files through `tabActions.openResource`
 * for the `clh-resource://file` viewers to claim.
 */
import type { ShortcutCommandId } from '@cinlan/clh-client-shortcuts/client'
import type { SidebarRightTabDefinition } from '@cinlan/clh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import type {} from './locales.ts'
import { GuideArtworkFiles } from '@cinlan/clh-client-ui-primitives/client'

/** The tab kind this package owns. */
export const FILES_KIND = 'files'

/** This implementation's identity in the tab system, and the key its body registers under. */
export const FILES_ID = '@cinlan/clh-client-ui-sidebar-files'

/**
 * The files type's registry definition.
 * @param t - namespace-bound translate, read fresh on every label call.
 * @returns the definition to register.
 */
export function filesDefinition(t: TranslateNS<'sidebarFiles'>): SidebarRightTabDefinition {
  return {
    id: FILES_ID,
    kind: FILES_KIND,
    priority: 'builtin',
    title: () => t('type.label'),
    guide: [{
      id: 'workspace',
      commandId: 'workspace.files' as ShortcutCommandId,
      order: 10,
      title: () => t('guide.title'),
      description: () => t('guide.description'),
      icon: GuideArtworkFiles,
    }],
  }
}
