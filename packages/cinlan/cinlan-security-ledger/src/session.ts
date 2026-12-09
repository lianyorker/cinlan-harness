/**
 * Session entry of the security ledger: the four ledger tools and the guard
 * declaration of the one tool that writes an asset.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no ledger tool at all, and the Host service adds no tool and
 * no listener of its own.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-ledger/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { assetRecordTool, engagementOpenTool, ledgerQueryTool, reportExportTool } from './tools.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-ledger-session'

/**
 * The ledger service, the authorization guard, and the tool registry. A missing
 * injection keeps this entry inactive, so a composition without the ledger
 * service offers no ledger tool at all.
 */
export const inject = ['securityLedger', 'securityScope', 'tools']

/**
 * Install the tools and the guard declaration in the mounting context.
 * @param ctx - the context whose calls this entry offers the ledger tools to; every registration is disposed with it.
 */
export function apply(ctx: Context): void {
  // The declaration comes first, so a call can never reach the body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_asset_record', actionArg: 'action', targetArg: 'target' }),
    'security-ledger.guard',
  )
  ctx.effect(() => ctx.tools.register(engagementOpenTool(ctx)), 'security-ledger.security_engagement_open')
  ctx.effect(() => ctx.tools.register(assetRecordTool(ctx)), 'security-ledger.security_asset_record')
  ctx.effect(() => ctx.tools.register(ledgerQueryTool(ctx)), 'security-ledger.security_ledger_query')
  ctx.effect(() => ctx.tools.register(reportExportTool(ctx)), 'security-ledger.security_report_export')
}
