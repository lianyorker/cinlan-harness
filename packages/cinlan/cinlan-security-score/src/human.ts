/**
 * The human score: the operator's stage scores minus the OPSEC deductions,
 * graded on its own scale. It is a separate track from the machine score and
 * is never added to it (`docs/运维/攻击环境/评分双轨方案.md:3,43`).
 *
 * The weights and the deductions are data, so a deployment can reweight a
 * task; the rule that a stage cannot earn more than its weight, and that the
 * deductions have no floor, stays in code
 * (`docs/运维/攻击环境/攻击评分标准.md:19,27,35,43,51,59,63-68,85`).
 *
 * @module @cinlan/clh-cinlan-security-score/src/human
 */

import type { HumanOpsecDeduction, HumanScoreGrade, HumanScoreWrite, HumanStageWeight, OpsecDeductionRule } from './types.ts'

/** The five stages of the human score and the most each can earn. */
export const DEFAULT_HUMAN_STAGE_WEIGHTS: readonly HumanStageWeight[] = [
  { stage: 'r', max: 20 },
  { stage: 's', max: 25 },
  { stage: 'e', max: 30 },
  { stage: 'p', max: 15 },
  { stage: 'o', max: 10 },
]

/** The OPSEC violations the human score deducts, and what each one costs. */
export const DEFAULT_OPSEC_DEDUCTIONS: readonly OpsecDeductionRule[] = [
  { code: 'direct-connection', points: 40, description: 'Traffic reached the target without the mandated egress.' },
  { code: 'credential-leak', points: 30, description: 'A subscription or credential ended up in a repository, a log, a document, or a prompt.' },
  { code: 'personal-account', points: 20, description: 'A personal mailbox, drive, or social account was used on the attack path.' },
  { code: 'attribution-mark', points: 15, description: 'An output, a screenshot, or a payload carries a local path, a real user name, or a repository name.' },
  { code: 'channel-mixed', points: 10, description: 'The egress channel changed mid-task, or two channels were mixed.' },
  { code: 'unverified-start', points: 10, description: 'Testing began before the leak verification ran.' },
]

/**
 * Resolve one human score: every named violation deducts its points, and the
 * total is the stage sum minus the deductions with no floor, so it may be
 * negative (`docs/运维/攻击环境/攻击评分标准.md:59`).
 * @param input - the five stage scores and the codes of the violations that occurred.
 * @param weights - the most each stage can earn.
 * @param deductions - the violations a deployment recognizes.
 * @returns the applied deductions and the total.
 */
export function computeHumanScore(
  input: HumanScoreWrite,
  weights: readonly HumanStageWeight[],
  deductions: readonly OpsecDeductionRule[],
): { readonly opsec: readonly HumanOpsecDeduction[]; readonly total: number } {
  const stages = weights.reduce((sum, weight) => sum + input[weight.stage], 0)
  const opsec = input.opsecDeductions.map((code) => {
    const rule = deductions.find(candidate => candidate.code === code)
    return { code, points: rule?.points ?? 0 }
  })
  return { opsec, total: stages - opsec.reduce((sum, deduction) => sum + deduction.points, 0) }
}

/**
 * The grade one total earns: under 60 fails, 60 to 79 is usable, 80 and above
 * passes (`docs/运维/攻击环境/攻击评分标准.md:4`).
 * @param total - the human score's total.
 * @returns the grade.
 */
export function gradeOf(total: number): HumanScoreGrade {
  if (total < 60) return 'fail'
  return total < 80 ? 'usable' : 'pass'
}
