/**
 * Session entry of the security score: the two score tools and the guard
 * declaration of the one tool that records against a target.
 *
 * Mount it in the context whose calls it should offer — an Agent's setup
 * context or a preset row — and nowhere else. A session that does not mount
 * this entry has no score tool at all, and the Host service adds no tool and
 * no listener of its own.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-score/session
 */

import type { Context } from '@cinlan/cordis'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { scoreBoardTool, scoreRecordTool } from './tools.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-score-session'

/**
 * The score service, the authorization guard, and the tool registry. A missing
 * injection keeps this entry inactive, so a composition without the score
 * service offers no score tool at all.
 */
export const inject = ['securityScore', 'securityScope', 'tools']

/**
 * Install the tools and the guard declaration in the mounting context.
 * @param ctx - the context whose calls this entry offers the score tools to; every registration is disposed with it.
 */
export function apply(ctx: Context): void {
  // The declaration comes first, so a call can never reach a body before the guard knows the tool.
  ctx.effect(
    () => ctx.securityScope.registerTool({ name: 'security_score_record', actionArg: 'action', targetArg: 'target' }),
    'security-score.guard',
  )
  ctx.effect(() => ctx.tools.register(scoreRecordTool(ctx)), 'security-score.security_score_record')
  ctx.effect(() => ctx.tools.register(scoreBoardTool(ctx)), 'security-score.security_score_board')
}
