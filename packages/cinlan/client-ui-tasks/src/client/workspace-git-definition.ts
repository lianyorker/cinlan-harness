/**
 * What the `workspace-git` tab type IS: a right-Sidebar page listing the
 * uncommitted git changes of the workspace the viewed Session lives in —
 * Codex's and orca's live working-tree view. Each row opens that file's
 * unified diff inline.
 */
import type { SidebarRightTabDefinition } from '@cinlan/clh-client-ui-sidebar-right/client'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import type { NS } from './locales.ts'

/** The tab kind this package owns. */
export const WORKSPACE_GIT_KIND = 'workspace-git'

/** This implementation's identity in the tab system, and the key its body registers under. */
export const WORKSPACE_GIT_ID = '@cinlan/clh-client-ui-tasks/git'

/**
 * The workspace-git page's registry definition.
 * @param t - namespace-bound translate, read fresh on every title call.
 * @returns the definition to register.
 */
export function workspaceGitDefinition(t: TranslateNS<typeof NS>): SidebarRightTabDefinition {
  return {
    id: WORKSPACE_GIT_ID,
    kind: WORKSPACE_GIT_KIND,
    priority: 'builtin',
    // A visited body stays mounted while hidden, so switching tabs keeps the loaded snapshot and diff.
    keepMounted: true,
    title: () => t('gitTab.title'),
    guide: [{
      id: 'git-changes',
      order: 25,
      title: () => t('gitTab.title'),
      description: () => t('gitTab.guideDescription'),
    }],
  }
}
