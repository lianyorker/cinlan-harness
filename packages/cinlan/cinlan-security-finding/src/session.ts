/**
 * Session entry of the security finding domain: the `security_finding_record`
 * tool and its guard declaration.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no finding tool at all, and the Host service adds no tool and
 * no listener of its own. Findings are read back through the ledger query, so
 * this entry registers no listing tool.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-finding/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { findingRecordTool } from './tool.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-finding-session'

/**
 * The finding service, the authorization guard, and the tool registry. A
 * missing injection keeps this entry inactive, so a composition without the
 * finding service offers no finding tool at all.
 */
export const inject = ['securityFinding', 'securityScope', 'tools']

/**
 * Install the tool and its guard declaration in the mounting context.
 * @param ctx - the context whose calls this entry offers `security_finding_record` to; both registrations are disposed with it.
 */
export function apply(ctx: Context): void {
  // The declaration comes first, so a call can never reach the body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_finding_record', actionArg: 'action', targetArg: 'target' }),
    'security-finding.guard',
  )
  ctx.effect(() => ctx.tools.register(findingRecordTool(ctx)), 'security-finding.security_finding_record')
}
