/**
 * Security research panel, browser half: the entry that mounts the generated
 * `securityRange` Remote contribution and hands the mounted context to the
 * registration assembly in `register.ts`, which owns the panel, the sidebar
 * entry, the seven tab bodies, the two right-column pages, and the selected
 * engagement they share.
 */
import type { Context as ClientContext } from '@cinlan/cordis'
// Type-only: the `remote` service and its `$mount` face.
import type {} from '@cinlan/clh-api-gateway/client'
import type {} from '@cinlan/clh-api-remotes/client'
import securityRangeRemote from '@cinlan/clh-cinlan-security-range/remote'
import { registerInject, registerSecurityRange } from './register.ts'

export type { SecurityRangeInjected, SecurityRangePageProps } from './SecurityRangePage.tsx'
export type { CinlanSecurityRangeKey } from './locales.ts'

/** Required client service: the Remote mount face this entry mounts its namespace through. */
export const inject = ['remote']

/**
 * Mount the `securityRange` namespace and register the panel surfaces that read it.
 * @param ctx - the browser plugin context.
 * @returns disposer that withdraws the registrations and then the namespace.
 */
export async function apply(ctx: ClientContext): Promise<() => Promise<void>> {
  const unmount = await ctx.remote.$mount(securityRangeRemote)
  const ui = ctx.inject([...registerInject], registerSecurityRange)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmount()
    throw error
  }
  return async () => { await ui.dispose(); await unmount() }
}
