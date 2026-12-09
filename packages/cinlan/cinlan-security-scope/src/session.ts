/**
 * Session entry of the authorization-scope guard: the `tools/pre-execute`
 * listener that denies a guarded tool call no grant authorizes.
 *
 * Mount it in the context whose calls it should govern — an Agent's setup
 * context or a preset row — and nowhere else. `tools/pre-execute` dispatch is
 * scope-filtered, so a listener mounted in one Agent's scope never sees another
 * Agent's calls, and a composition without this entry runs every tool
 * unchanged.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-scope/session
 */

import type { Context } from '@cinlan/cordis'
import type { PreToolDecision } from '@cinlan/clh-tools'
import { assertNever } from '@cinlan/clh-util-values'
import type {} from './index.ts'
import type { EvaluationDecision } from './types.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-scope-session'

/** The grant store and registry this entry evaluates against. */
export const inject = ['securityScope']

/** Structured error identity every denial of this entry records beside its model-facing reason. */
const DENIAL_ERROR_NAME = 'SecurityScopeDeniedError'

/**
 * The model-facing reason of one denial: what is missing and what to do next.
 * It names only task concepts — the tool, the target, the action, and the
 * authorization — because it becomes the failed call's result content. Every
 * enforcement point of this guard reports the same text, so a caller cannot
 * tell from the reason which point refused the call.
 * @param tool - the tool the model called.
 * @param decision - the denial the service returned.
 * @returns one short paragraph the model can act on.
 */
export function denialReason(tool: string, decision: Extract<EvaluationDecision, { kind: 'deny' }>): string {
  const target = decision.target === undefined ? '' : ` "${decision.target}"`
  const action = decision.action ?? 'unknown'
  switch (decision.code) {
    case 'SECURITY_SCOPE_TARGET_MISSING':
      return `Tool "${tool}" cannot run without a target: its "${decision.targetArg}" argument is missing or empty. `
        + `Call it again with "${decision.targetArg}" set to the exact host you intend to act on (an IP address or a domain name), `
        + 'or ask the user to authorize this work first.'
    case 'SECURITY_SCOPE_ACTION_MISSING':
      return `Tool "${tool}" cannot run without an action class: its "${decision.actionArg ?? 'action'}" argument must be one of `
        + `recon, scan, exploit, lateral. Call it again with "${decision.actionArg ?? 'action'}" set to the class of work you intend `
        + 'to perform on the target, or ask the user to authorize this work first.'
    case 'SECURITY_SCOPE_NO_GRANT':
      return `Tool "${tool}" is not authorized to act on${target}: no authorization grant is available. `
        + 'Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.'
    case 'SECURITY_SCOPE_GRANTS_UNREADABLE':
      return `Tool "${tool}" cannot run against${target} because the authorization grants could not be read. `
        + 'Do not retry; tell the user the authorization records need to be checked.'
    case 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED':
      return `Tool "${tool}" is not authorized to act on${target}: no grant covers this target. `
        + 'Ask the user to extend a grant to it, or stop and report that it is out of scope.'
    case 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED':
      return `Tool "${tool}" is not authorized for the "${action}" action on${target}: no grant permits that action. `
        + 'Ask the user for a grant that covers it, or stop and report that it is not authorized.'
    case 'SECURITY_SCOPE_WINDOW_CLOSED':
      return `Tool "${tool}" is not authorized to act on${target} at this time: no grant covering it is valid now. `
        + 'Ask the user to renew or extend the authorization, or stop and report that the authorization is not in force.'
    default:
      return assertNever(decision.code, 'security-scope denial code')
  }
}

/**
 * Install the guard in the mounting context.
 * @param ctx - the context whose tool calls this entry governs; the listener is disposed with it.
 */
export function apply(ctx: Context): void {
  // Delegate every call this package has no opinion about; deny without
  // delegating only a guarded call no grant authorizes, because a waterfall
  // listener that returns without next() short-circuits the chain.
  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    const decision = await ctx.securityScope.evaluate({ tool: exec.name, args: exec.arguments })
    // The store read is asynchronous, so the caller's cancellation is rechecked once it settles.
    if (exec.signal.aborted) return { kind: 'cancel' }
    if (decision.kind !== 'deny') return next()
    return {
      kind: 'deny',
      reason: denialReason(exec.name, decision),
      info: { name: DENIAL_ERROR_NAME, code: decision.code },
    }
  })
}
