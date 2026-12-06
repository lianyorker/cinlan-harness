/**
 * Node half of the workspace-git plugin. The Node half of a client package
 * receives the same fixed values while keeping its runtime process.env; this
 * entry exists so the package appears as an ordinary Loader row when mounted
 * as a Cordis plugin.
 * @module @cinlan/clh-api-workspace-git
 */
import { Context } from '@cinlan/cordis'
import { WorkspaceGit } from './index.ts'

/** Loader-visible plugin body: the Host service on the Host, a no-op elsewhere. */
export function apply(ctx: Context): void {
  ctx.plugin(WorkspaceGit)
}
