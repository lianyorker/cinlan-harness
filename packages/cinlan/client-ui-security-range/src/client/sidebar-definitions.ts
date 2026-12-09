/**
 * What the two right-column pages of the security research panel ARE: the tab
 * type definitions the registry holds while the on-screen Session runs the
 * security-research preset. Both pages are read-only views of the engagement
 * the main panel selected.
 */

import type { SidebarRightTabDefinition } from '@cinlan/clh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import type { NS } from './locales.ts'

/** Implementation identity of the target-detail page, and the key its body registers under. */
export const TARGET_DETAIL_ID = '@cinlan/clh-client-ui-security-range/target-detail'

/** Tab kind the target-detail page opens as. */
export const TARGET_DETAIL_KIND = 'security-range-target-detail'

/** Implementation identity of the score-detail page, and the key its body registers under. */
export const SCORE_DETAIL_ID = '@cinlan/clh-client-ui-security-range/score-detail'

/** Tab kind the score-detail page opens as. */
export const SCORE_DETAIL_KIND = 'security-range-score-detail'

/**
 * The target-detail page's registry definition.
 * @param t - namespace-bound translate, read fresh on every title call.
 * @returns the definition to register.
 */
export function targetDetailDefinition(t: TranslateNS<typeof NS>): SidebarRightTabDefinition {
  return {
    id: TARGET_DETAIL_ID,
    kind: TARGET_DETAIL_KIND,
    priority: 'builtin',
    // A visited body stays mounted while hidden, so switching tabs keeps the listings it read.
    keepMounted: true,
    title: () => t('sidebar.targets.title'),
    // The guide page is where an operator opens the page; without an entry the type is unreachable.
    guide: [{
      id: 'security-range-target-detail',
      order: 40,
      title: () => t('sidebar.targets.title'),
      description: () => t('sidebar.targets.guide'),
    }],
  }
}

/**
 * The score-detail page's registry definition.
 * @param t - namespace-bound translate, read fresh on every title call.
 * @returns the definition to register.
 */
export function scoreDetailDefinition(t: TranslateNS<typeof NS>): SidebarRightTabDefinition {
  return {
    id: SCORE_DETAIL_ID,
    kind: SCORE_DETAIL_KIND,
    priority: 'builtin',
    keepMounted: true,
    title: () => t('sidebar.score.title'),
    guide: [{
      id: 'security-range-score-detail',
      order: 41,
      title: () => t('sidebar.score.title'),
      description: () => t('sidebar.score.guide'),
    }],
  }
}
