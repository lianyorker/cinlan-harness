/**
 * Session entry of the security evidence ledger: the five evidence tools and
 * the guard declarations of the two tools that record against a target.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no evidence tool at all, and the Host service adds no tool and
 * no listener of its own.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-evidence/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { evidenceQueryTool, evidenceRecordTool, evidenceVerifyTool, residualRecordTool, residualUpdateTool } from './tools.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-evidence-session'

/**
 * The evidence service, the authorization guard, and the tool registry. A
 * missing injection keeps this entry inactive, so a composition without the
 * evidence service offers no evidence tool at all.
 */
export const inject = ['securityEvidence', 'securityScope', 'tools']

/**
 * Install the tools and the guard declarations in the mounting context.
 * @param ctx - the context whose calls this entry offers the evidence tools to; every registration is disposed with it.
 */
export function apply(ctx: Context): void {
  // The declarations come first, so a call can never reach a body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_evidence_record', actionArg: 'action', targetArg: 'target' }),
    'security-evidence.guard.record',
  )
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_evidence_verify', actionArg: 'action', targetArg: 'target' }),
    'security-evidence.guard.verify',
  )
  ctx.effect(() => ctx.tools.register(evidenceRecordTool(ctx)), 'security-evidence.security_evidence_record')
  ctx.effect(() => ctx.tools.register(evidenceVerifyTool(ctx)), 'security-evidence.security_evidence_verify')
  ctx.effect(() => ctx.tools.register(residualRecordTool(ctx)), 'security-evidence.security_residual_record')
  ctx.effect(() => ctx.tools.register(residualUpdateTool(ctx)), 'security-evidence.security_residual_update')
  ctx.effect(() => ctx.tools.register(evidenceQueryTool(ctx)), 'security-evidence.security_evidence_query')
}
