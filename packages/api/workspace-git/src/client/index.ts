/**
 * Browser half: mounts the generated `workspaceGit` Remote contribution so
 * the namespace exists in the page. The consuming UI reads it through
 * `ctx.remote.workspaceGit`.
 * @module @cinlan/clh-api-workspace-git/client
 */

import type { Context as ClientContext } from '@cinlan/cordis'
// Type-only: the ctx.remote Context merge.
import type {} from '@cinlan/clh-api-gateway/client'
import workspaceGitRemote from '@cinlan/clh-api-workspace-git/remote'

/** Required Client services: the Remote mount face. */
export const inject = ['remote']

/**
 * Mount the workspaceGit namespace.
 * @param ctx - Client root context.
 * @returns disposer that withdraws the namespace.
 */
export function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  return ctx.remote.$mount(workspaceGitRemote)
}
