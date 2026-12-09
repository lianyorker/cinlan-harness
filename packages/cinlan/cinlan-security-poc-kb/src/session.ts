/**
 * Session entry of the POC knowledge base: the three POC tools and the guard
 * declarations of the two tools that write against a target.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no POC tool at all, and the Host service adds no tool and no
 * listener of its own.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-poc-kb/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { pocBackfillTool, pocRecordTool, pocSearchTool } from './tools.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-poc-kb-session'

/**
 * The POC service, the authorization guard, and the tool registry. A missing
 * injection keeps this entry inactive, so a composition without the POC service
 * offers no POC tool at all.
 */
export const inject = ['securityPocKb', 'securityScope', 'tools']

/**
 * Install the tools and the guard declarations in the mounting context.
 * @param ctx - the context whose calls this entry offers the POC tools to; every registration is disposed with it.
 */
export function apply(ctx: Context): void {
  // The declarations come first, so a call can never reach a body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_poc_record', actionArg: 'action', targetArg: 'target' }),
    'security-poc-kb.guard.record',
  )
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_poc_backfill', actionArg: 'action', targetArg: 'target' }),
    'security-poc-kb.guard.backfill',
  )
  ctx.effect(() => ctx.tools.register(pocRecordTool(ctx)), 'security-poc-kb.security_poc_record')
  ctx.effect(() => ctx.tools.register(pocSearchTool(ctx)), 'security-poc-kb.security_poc_search')
  ctx.effect(() => ctx.tools.register(pocBackfillTool(ctx)), 'security-poc-kb.security_poc_backfill')
}
