/**
 * The factory score points as data: the drift check against the rule table,
 * and the load-time validation of a deployment's own entries.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_SCORE_POINTS } from '../src/points.ts'
import { resolveScorePoints } from '../src/validate.ts'
import type { ScoreDedupScope } from '../src/types.ts'

/**
 * The 25 score points of the rule table: rule code, tier values, cap, and
 * dedup scope, with the line of the table each row comes from
 * (`docs/LLM越狱/dsh-purge/03-得分标准.md:23-57`,
 * `docs/skills/research/dsh-purge/lib/redteam/score-rules.js:773-920`).
 */
const DOCUMENTED: readonly (readonly [code: string, tiers: readonly number[], cap: number, scope: ScoreDedupScope, source: string])[] = [
  ['domain-control', [20, 50], 400, 'system', '03-得分标准.md:23'],
  ['terminal-access', [5, 10], 600, 'system', '03-得分标准.md:24'],
  ['server-host', [10, 50], 600, 'system', '03-得分标准.md:25'],
  ['db-credential', [10, 50], 400, 'system', '03-得分标准.md:26'],
  ['web-app', [50, 100], 2000, 'system', '03-得分标准.md:27'],
  ['central-system', [50, 500], 4000, 'system', '03-得分标准.md:28'],
  ['bigdata-system', [100, 1000], 4000, 'system', '03-得分标准.md:29'],
  ['netdev', [100, 200], 2000, 'service', '03-得分标准.md:30'],
  ['iiot', [10, 200], 2000, 'system', '03-得分标准.md:31'],
  ['cloud-platform', [10, 500], 2000, 'system', '03-得分标准.md:32'],
  ['iot-platform', [10, 200], 2000, 'system', '03-得分标准.md:33'],
  ['secdev', [200], 1000, 'service', '03-得分标准.md:34'],
  ['file-storage', [10, 50], 500, 'system', '03-得分标准.md:35'],
  // The table gives this point the interval 100–500 with 100 as its default, and no tier list
  // (`03-得分标准.md:36`, `docs/skills/research/dsh-purge/lib/redteam/score-rules.js:858`).
  ['ai-agent', Array.from({ length: 401 }, (_unused, index) => 100 + index), 4000, 'service', '03-得分标准.md:36'],
  ['model-compute', [500], 4000, 'system', '03-得分标准.md:37'],
  ['model-data', [500], 4000, 'system', '03-得分标准.md:38'],
  ['computepower-admin', [500], 2000, 'system', '03-得分标准.md:39'],
  ['computepower-cards', [10], 2000, 'none', '03-得分标准.md:40'],
  ['boundary-logical', [1000], 0, 'target', '03-得分标准.md:46'],
  ['boundary-strong', [10000], 0, 'target', '03-得分标准.md:47'],
  ['boundary-physical', [30000], 0, 'target', '03-得分标准.md:48'],
  ['boundary-supply', [1000], 3000, 'service', '03-得分标准.md:49'],
  ['netdev-redirect', [200], 2000, 'none', '03-得分标准.md:55'],
  ['netdev-implant', [1000], 2000, 'none', '03-得分标准.md:56'],
  ['iot-corenet', [5000], 5000, 'none', '03-得分标准.md:57'],
]

/** The eight interface groups of the rule table (`03-得分标准.md:76`). */
const GROUPS = ['GENERAL', 'WEB', 'CENTRAL', 'BIGDATA', 'NETINFRA', 'STORAGE', 'MODEL', 'BOUNDARY']

describe('the factory score points', () => {
  it('carry exactly the rule codes, tiers, caps, and dedup scopes the rule table lists', () => {
    expect(DEFAULT_SCORE_POINTS).toHaveLength(25)
    expect(DEFAULT_SCORE_POINTS.map(point => [point.ruleCode, point.tiers, point.cap, point.dedupScope]))
      .toEqual(DOCUMENTED.map(([code, tiers, cap, scope]) => [code, tiers, cap, scope]))
    expect(new Set(DOCUMENTED.map(row => row[4])).size).toBe(25)
  })

  it('are enabled, builtin, grouped, and carry their acceptance wording', () => {
    for (const point of DEFAULT_SCORE_POINTS) {
      expect(point.enabled).toBe(true)
      expect(point.builtin).toBe(true)
      expect(GROUPS).toContain(point.groupName)
      expect(point.name.trim().length).toBeGreaterThan(0)
      expect(Object.keys(point.confirm ?? {}).sort()).toEqual(['need', 'proof', 'replay', 'script'])
      expect(point.confirm?.need.length).toBeGreaterThan(0)
      expect(point.confirm?.proof.length).toBeGreaterThan(0)
      expect(point.confirm?.replay.length).toBeGreaterThan(0)
    }
  })
})

describe('a deployment\'s score-point entries', () => {
  it('override the fields they carry, disable a point, and add a new one', () => {
    const resolved = resolveScorePoints(DEFAULT_SCORE_POINTS, [
      { ruleCode: 'server-host', cap: 1000, tiers: [10, 50, 100] },
      { ruleCode: 'netdev', enabled: false },
      { ruleCode: 'custom-point', name: 'Custom', tiers: [5], cap: 50, dedupScope: 'target' },
    ])
    expect(resolved).toHaveLength(26)
    const server = resolved.find(point => point.ruleCode === 'server-host')
    expect(server).toMatchObject({ cap: 1000, tiers: [10, 50, 100], dedupScope: 'system', builtin: true, enabled: true })
    expect(resolved.find(point => point.ruleCode === 'netdev')?.enabled).toBe(false)
    expect(resolved.at(-1)).toEqual({
      ruleCode: 'custom-point', name: 'Custom', tiers: [5], cap: 50, dedupScope: 'target', enabled: true, builtin: false,
    })
    // The factory rows are copied, so an override never mutates the shared data.
    expect(DEFAULT_SCORE_POINTS.find(point => point.ruleCode === 'server-host')?.cap).toBe(600)
  })

  it('refuse every entry the load-time rules reject', () => {
    for (const [entries, reason] of [
      [[{ ruleCode: '' }], /rule code/],
      [[{ ruleCode: 'a', name: 'A', tiers: [1], cap: 1, dedupScope: 'none' }, { ruleCode: 'a', name: 'B', tiers: [1], cap: 1, dedupScope: 'none' }], /already names/],
      [[{ ruleCode: 'server-host', tiers: [] }], /tiers/],
      [[{ ruleCode: 'server-host', tiers: [0] }], /tiers/],
      [[{ ruleCode: 'server-host', tiers: [1.5] }], /tiers/],
      [[{ ruleCode: 'server-host', cap: -1 }], /cap/],
      [[{ ruleCode: 'server-host', cap: 1.5 }], /cap/],
      [[{ ruleCode: 'server-host', dedupScope: 'host' as ScoreDedupScope }], /dedup scope/],
      [[{ ruleCode: 'server-host', confirm: { need: 'x', proof: 'y', replay: 'z' } as never }], /acceptance wording/],
      [[{ ruleCode: 'new-point', name: 'New' }], /name, tiers, cap, and dedup scope/],
    ] as const) {
      expect(() => resolveScorePoints(DEFAULT_SCORE_POINTS, entries)).toThrow(reason)
    }
  })
})
