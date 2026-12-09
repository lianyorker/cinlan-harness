/**
 * Session entry of the security execution backends: the `security_exec` tool
 * and its guard declaration.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no `security_exec` tool at all, and the Host service adds no
 * tool and no listener of its own.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-backend/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { securityExecTool } from './tool.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-backend-session'

/**
 * The backend registry, the authorization guard, the tool registry, and the two
 * policy services whose gates the tool body consults. A missing injection
 * keeps this entry inactive, so a composition without the egress or toolchain
 * service offers no `security_exec` tool at all.
 */
export const inject = ['securityBackend', 'securityScope', 'tools', 'securityEgress', 'securityToolkit']

/**
 * Install the tool and its guard declaration in the mounting context.
 * @param ctx - the context whose calls this entry offers `security_exec` to; both registrations are disposed with it.
 */
export function apply(ctx: Context): void {
  // The declaration comes first, so a call can never reach the body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_exec', targetArg: 'target', actionArg: 'action' }),
    'security-backend.guard',
  )
  ctx.effect(() => ctx.tools.register(securityExecTool(ctx)), 'security-backend.security_exec')
}
