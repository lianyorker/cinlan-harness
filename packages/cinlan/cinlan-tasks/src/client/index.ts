/**
 * Browser half of the tasks feature: mounts the generated `cinlanTasks`
 * Remote contribution so `ctx.remote.cinlanTasks` exists for the panel UI.
 * The namespace carries request/response calls only — no streams — so the
 * whole client plugin is the mount itself.
 * @module @cinlan/clh-cinlan-tasks/client
 */

import type { Context } from '@cinlan/cordis'
// Type-only: the `remote` service and its `$mount` face on the client Context.
import type {} from '@cinlan/clh-api-gateway/client'
import cinlanTasksRemote from '@cinlan/clh-cinlan-tasks/remote'

/** Required client service: the Remote mount face. */
export const inject = ['remote']

/**
 * Mount the generated `cinlanTasks` namespace for this plugin's lifetime.
 * @param ctx - client root context carrying the Remote face.
 * @returns disposer that withdraws the namespace.
 */
export function apply(ctx: Context): Promise<() => Promise<void>> {
  return ctx.remote.$mount(cinlanTasksRemote)
}
