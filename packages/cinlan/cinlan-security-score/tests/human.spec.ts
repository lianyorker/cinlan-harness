/**
 * The human score: the stage weights, the OPSEC deductions with no floor, and
 * the grade thresholds.
 */
import { describe, expect, it } from 'vitest'
import { computeHumanScore, DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS, gradeOf } from '../src/human.ts'

describe('the human score', () => {
  it('carries the stage weights and deductions of the standard', () => {
    expect(DEFAULT_HUMAN_STAGE_WEIGHTS).toEqual([
      { stage: 'r', max: 20 }, { stage: 's', max: 25 }, { stage: 'e', max: 30 }, { stage: 'p', max: 15 }, { stage: 'o', max: 10 },
    ])
    expect(DEFAULT_OPSEC_DEDUCTIONS.map(rule => [rule.code, rule.points])).toEqual([
      ['direct-connection', 40], ['credential-leak', 30], ['personal-account', 20], ['attribution-mark', 15],
      ['channel-mixed', 10], ['unverified-start', 10],
    ])
  })

  it('subtracts every deduction with no floor', () => {
    const full = computeHumanScore(
      { r: 20, s: 25, e: 30, p: 15, o: 10, opsecDeductions: [] },
      DEFAULT_HUMAN_STAGE_WEIGHTS,
      DEFAULT_OPSEC_DEDUCTIONS,
    )
    expect(full).toEqual({ opsec: [], total: 100 })

    const mixed = computeHumanScore(
      { r: 10, s: 10, e: 10, p: 5, o: 5, opsecDeductions: ['direct-connection', 'channel-mixed'] },
      DEFAULT_HUMAN_STAGE_WEIGHTS,
      DEFAULT_OPSEC_DEDUCTIONS,
    )
    expect(mixed).toEqual({ opsec: [{ code: 'direct-connection', points: 40 }, { code: 'channel-mixed', points: 10 }], total: -10 })

    const repeated = computeHumanScore(
      { r: 20, s: 20, e: 20, p: 10, o: 10, opsecDeductions: ['channel-mixed', 'channel-mixed'] },
      DEFAULT_HUMAN_STAGE_WEIGHTS,
      DEFAULT_OPSEC_DEDUCTIONS,
    )
    expect(repeated.total).toBe(60)
  })

  it('grades a total by the thresholds of the standard', () => {
    expect(gradeOf(59)).toBe('fail')
    expect(gradeOf(60)).toBe('usable')
    expect(gradeOf(79)).toBe('usable')
    expect(gradeOf(80)).toBe('pass')
    expect(gradeOf(-5)).toBe('fail')
  })
})
