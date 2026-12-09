/**
 * Argument and configuration rules of the score tools and of the score
 * service. One implementation serves both: the tool body checks before it asks
 * the authorization guard, and the service checks again in the operation that
 * writes, so neither a caller without the tool nor a listener-less session can
 * record a hit the rules refuse.
 * @module @cinlan/clh-cinlan-security-score/src/validate
 */

import { parseHost } from '@cinlan/clh-cinlan-security-scope'
import { SecurityScoreError } from './errors.ts'
import { tierLabel } from './points.ts'
import type {
  HumanScoreWrite, HumanStageWeight, OpsecDeductionRule, ScoreDedupScope, ScoreHitWrite, ScorePointOverride, ScoreRule,
} from './types.ts'

/** The dedup scopes a score point may declare. */
export const SCORE_DEDUP_SCOPES: readonly ScoreDedupScope[] = ['service', 'system', 'target', 'none']

/** The data scales a hit may declare; `large` is the only one the rules recognize. */
export const SCORE_DATA_SCALES: readonly string[] = ['large']

/** The bare-host rule every target argument of this package must satisfy. */
const BARE_HOST = 'must be a bare host — an IP address or a domain name — not a URL, a host:port pair, or a CIDR block. Call it again with the host alone.'

/**
 * Why one score hit cannot be recorded on its arguments alone, or undefined
 * when the arguments are usable. The rule, the tier, and the acceptance
 * wording are checked against the score point itself.
 * @param input - the hit the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function scoreHitArgsError(input: ScoreHitWrite): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_score_record" cannot record the hit: "engagementId" must name the engagement the hit belongs to. Call it again with the engagement id.'
  }
  if (parseHost(input.target) === undefined) {
    return `Tool "security_score_record" cannot record the hit: "target" ${BARE_HOST}`
  }
  if (input.ruleCode.trim().length === 0) {
    return 'Tool "security_score_record" cannot record the hit: "ruleCode" must name the score point this result was scored against. Call it again with a rule code.'
  }
  if (!Number.isInteger(input.points) || input.points < 1) {
    return `Tool "security_score_record" cannot record the hit: "points" must be a positive whole number; "${String(input.points)}" is not one. Call it again with the tier this result reached.`
  }
  const quantity = input.quantity ?? 1
  if (!Number.isInteger(quantity) || quantity < 1) {
    return `Tool "security_score_record" cannot record the hit: "quantity" must be a positive whole number of units; "${String(input.quantity)}" is not one. Call it again with how many units this hit covers.`
  }
  if (input.evIds.length === 0) {
    return 'Tool "security_score_record" cannot record the hit: a hit without evidence scores nothing. Record the evidence of this result and pass its id in "evIds".'
  }
  if (input.evIds.some(id => id.length === 0)) {
    return 'Tool "security_score_record" cannot record the hit: every "evIds" entry must be a non-empty evidence id. Call it again without the empty entry.'
  }
  if (input.dataScale !== undefined && !SCORE_DATA_SCALES.includes(input.dataScale)) {
    return `Tool "security_score_record" cannot record the hit: "dataScale" must be one of ${SCORE_DATA_SCALES.join(', ')}, or omitted. Call it again without it, or with "${SCORE_DATA_SCALES.join('", "')}" when the system holds more than 100 million rows or 10 TB of important data or is a knowledge base.`
  }
  return undefined
}

/**
 * The failure one rule code means for a recording, or undefined when the hit
 * may be recorded against it.
 * @param rule - the score point the code names, when the ledger holds one.
 * @param ruleCode - the code the call carried.
 * @returns the failure to throw, or undefined.
 */
export function ruleError(rule: ScoreRule | undefined, ruleCode: string): SecurityScoreError | undefined {
  if (rule === undefined) {
    return new SecurityScoreError(
      `Tool "security_score_record" cannot record the hit: rule code "${ruleCode}" is not a score point of this ledger. `
      + 'Call it again with one of the rule codes this tool lists.',
      'SECURITY_SCORE_RULE_UNKNOWN',
    )
  }
  if (!rule.enabled) {
    return new SecurityScoreError(
      `Tool "security_score_record" cannot record the hit: score point "${ruleCode}" is disabled in this deployment, so nothing can be recorded against it. `
      + 'Record the result against another score point.',
      'SECURITY_SCORE_RULE_DISABLED',
    )
  }
  return undefined
}

/**
 * Why the points are not a tier of the score point, or undefined when they are.
 * @param rule - the score point the hit was recorded against.
 * @param points - the tier value the call carried.
 * @returns one sentence the model can act on, or undefined.
 */
export function tierError(rule: ScoreRule, points: number): string | undefined {
  if (rule.tiers.includes(points)) return undefined
  return `Tool "security_score_record" cannot record the hit: "${String(points)}" is not a tier of score point "${rule.ruleCode}"; its tiers are ${tierLabel(rule.tiers)}. `
    + 'Call it again with the tier this result actually reached.'
}

/**
 * The failure the acceptance wording of one score point means for a hit, or
 * undefined when the hit answers every field the point requires. The `need`
 * answer travels in `notes`, which is the hit's own statement of how it meets
 * the point's criterion.
 * @param rule - the score point the hit was recorded against.
 * @param missing - the acceptance fields the hit still owes.
 * @returns the failure to throw, or undefined.
 */
export function confirmError(rule: ScoreRule, missing: readonly string[]): SecurityScoreError | undefined {
  if (missing.length === 0) return undefined
  const where: Record<string, string> = { need: 'notes', proof: 'proof', replay: 'replay', script: 'script' }
  const list = missing.map(field => `"${field}" (pass it in "${where[field] ?? field}")`).join(', ')
  return new SecurityScoreError(
    `Tool "security_score_record" cannot record the hit: score point "${rule.ruleCode}" requires its acceptance wording and the hit owes ${list}. `
    + `The point requires: ${rule.confirm === undefined ? 'nothing' : rule.confirm.need}`,
    'SECURITY_SCORE_CONFIRM_MISSING',
  )
}

/**
 * Why one board request cannot be answered, or undefined when it can.
 * @param engagementId - the engagement the call names.
 * @returns one sentence the model can act on, or undefined.
 */
export function boardArgsError(engagementId: string): string | undefined {
  if (engagementId.length === 0) {
    return 'Tool "security_score_board" cannot answer: "engagementId" must name the engagement to read. Call it again with the engagement id.'
  }
  return undefined
}

/**
 * Why one human score cannot be recorded, or undefined when it can.
 * @param input - the stage scores and deduction codes the call carries.
 * @param weights - the most each stage can earn.
 * @param deductions - the violations the deployment recognizes.
 * @returns one sentence the operator can act on, or undefined.
 */
export function humanScoreError(
  input: HumanScoreWrite,
  weights: readonly HumanStageWeight[],
  deductions: readonly OpsecDeductionRule[],
): string | undefined {
  for (const weight of weights) {
    const value = input[weight.stage]
    if (!Number.isInteger(value) || value < 0 || value > weight.max) {
      return `The human score stage "${weight.stage}" must be a whole number between 0 and ${String(weight.max)}; "${String(value)}" is not one.`
    }
  }
  const unknown = input.opsecDeductions.find(code => !deductions.some(candidate => candidate.code === code))
  if (unknown !== undefined) {
    return `The OPSEC deduction "${unknown}" is not a violation this deployment recognizes; it knows ${deductions.map(rule => rule.code).join(', ')}.`
  }
  return undefined
}

/**
 * Resolve the score points a deployment runs with: the base points overlaid by
 * the deployment's own entries. An entry that names a code the base does not
 * carry adds a point; an entry that names a base code replaces the fields it
 * carries and leaves the others alone. Every entry is validated here, so a
 * deployment with an unusable entry fails at load
 * (`docs/LLM越狱/dsh-purge/03-得分标准.md:7`).
 * @param base - the score points to start from.
 * @param overrides - the deployment's entries.
 * @returns the resolved points, base order first and the added points after them.
 * @throws {SecurityScoreError} `SECURITY_SCORE_CONFIG_INVALID` when an entry is unusable.
 */
export function resolveScorePoints(base: readonly ScoreRule[], overrides: readonly ScorePointOverride[]): readonly ScoreRule[] {
  const seen = new Set<string>()
  for (const override of overrides) {
    const fail = (reason: string): never => {
      throw new SecurityScoreError(`Score point entry "${override.ruleCode}" is not usable: ${reason}`, 'SECURITY_SCORE_CONFIG_INVALID')
    }
    if (override.ruleCode.trim().length === 0) fail('the rule code must not be empty')
    if (seen.has(override.ruleCode)) fail('another entry already names this rule code')
    seen.add(override.ruleCode)
    if (override.tiers !== undefined && (override.tiers.length === 0 || override.tiers.some(tier => !Number.isInteger(tier) || tier < 1))) {
      fail('the tiers must hold at least one positive whole number')
    }
    if (override.cap !== undefined && (!Number.isInteger(override.cap) || override.cap < 0)) {
      fail('the cap must be a whole number that is not negative')
    }
    if (override.dedupScope !== undefined && !SCORE_DEDUP_SCOPES.includes(override.dedupScope)) {
      fail(`the dedup scope must be one of ${SCORE_DEDUP_SCOPES.join(', ')}`)
    }
    if (override.confirm !== undefined) {
      for (const field of ['need', 'proof', 'replay', 'script'] as const) {
        if (typeof override.confirm[field] !== 'string') fail(`the acceptance wording has no text "${field}"`)
      }
    }
    if (!base.some(rule => rule.ruleCode === override.ruleCode)) {
      if (override.name === undefined || override.tiers === undefined || override.cap === undefined || override.dedupScope === undefined) {
        fail('a new score point must declare its name, tiers, cap, and dedup scope')
      }
    }
  }
  const resolved: ScoreRule[] = base.map(rule => ({ ...rule, tiers: [...rule.tiers] }))
  for (const override of overrides) {
    const index = resolved.findIndex(rule => rule.ruleCode === override.ruleCode)
    const current = index === -1 ? undefined : resolved[index]
    const confirm = override.confirm ?? current?.confirm
    const groupName = override.groupName ?? current?.groupName
    const next: ScoreRule = {
      ruleCode: override.ruleCode,
      name: override.name ?? current?.name ?? '',
      tiers: [...(override.tiers ?? current?.tiers ?? [])],
      cap: override.cap ?? current?.cap ?? 0,
      dedupScope: override.dedupScope ?? current?.dedupScope ?? 'none',
      enabled: override.enabled ?? current?.enabled ?? true,
      builtin: current?.builtin ?? false,
      ...confirm === undefined ? {} : { confirm },
      ...groupName === undefined ? {} : { groupName },
    }
    if (index === -1) resolved.push(next)
    else resolved[index] = next
  }
  return resolved
}
