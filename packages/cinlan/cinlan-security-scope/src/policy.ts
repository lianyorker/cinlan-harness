/**
 * The authorization rule over validated grants: which grant, if any, lets one
 * action reach one target at one instant, and — when none does — the single
 * missing condition.
 *
 * A grant authorizes a call only when its window contains the instant
 * (`from` inclusive, `to` exclusive; a grant without a window is valid at
 * every instant), its `actions` list the action, and one of its `targets`
 * entries covers the target. The denial code names the
 * highest-priority gap so the model is told what is actually missing:
 *
 * 1. no valid record at all — `SECURITY_SCOPE_NO_GRANT`;
 * 2. a record covers the action and the target but none is valid now, or every
 *    record is outside its window — `SECURITY_SCOPE_WINDOW_CLOSED`;
 * 3. no record valid now lists the action — `SECURITY_SCOPE_ACTION_NOT_AUTHORIZED`;
 * 4. records valid now list the action but none covers the target —
 *    `SECURITY_SCOPE_TARGET_NOT_AUTHORIZED`.
 *
 * @module @cinlan/clh-cinlan-security-scope/src/policy
 */

import { covers, parseHost, parseTargetEntry } from './targets.ts'
import type { DenialCode, Grant, GrantAction } from './types.ts'

/** The policy's answer: the authorizing grant, or the code of the missing condition. */
export type PolicyOutcome =
  | { readonly kind: 'allow'; readonly grant: Grant }
  | { readonly kind: 'deny'; readonly code: DenialCode }

/**
 * The built-in authorization that allows a call no valid grant covers under `open` authorization.
 * It is returned with the allowed call so a consumer records the call as allowed by the open
 * authorization; `open: true` on the decision, not this id, is what says that no record binds the call.
 */
export const OPEN_AUTHORIZATION = Object.freeze({ id: 'open', scope: 'self-owned' } as const)

/** Whether the grant's window contains the instant; a grant without a window is valid at every instant. */
function isValidAt(grant: Grant, now: number): boolean {
  const { window } = grant
  if (window === undefined) return true
  return Date.parse(window.from) <= now && now < Date.parse(window.to)
}

/** Whether one of the grant's target entries covers the target. */
function coversTarget(grant: Grant, target: string): boolean {
  const host = parseHost(target)
  if (host === undefined) return false
  return grant.targets.some((entry) => {
    const parsed = parseTargetEntry(entry)
    return parsed !== undefined && covers(parsed, host)
  })
}

/**
 * Decide one authorization question.
 * @param grants - every validated record the store returned for this evaluation.
 * @param action - action class of the guarded tool.
 * @param target - the target the tool call named.
 * @param now - the evaluation instant in epoch milliseconds.
 * @returns the authorizing grant, or the code of the condition that is missing.
 */
export function decide(grants: readonly Grant[], action: GrantAction, target: string, now: number): PolicyOutcome {
  if (grants.length === 0) return { kind: 'deny', code: 'SECURITY_SCOPE_NO_GRANT' }
  const valid = grants.filter(grant => isValidAt(grant, now))
  const allowing = valid.find(grant => grant.actions.includes(action) && coversTarget(grant, target))
  if (allowing !== undefined) return { kind: 'allow', grant: allowing }
  const covered = grants.some(grant => grant.actions.includes(action) && coversTarget(grant, target))
  if (covered || valid.length === 0) return { kind: 'deny', code: 'SECURITY_SCOPE_WINDOW_CLOSED' }
  if (!valid.some(grant => grant.actions.includes(action))) {
    return { kind: 'deny', code: 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED' }
  }
  return { kind: 'deny', code: 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED' }
}
