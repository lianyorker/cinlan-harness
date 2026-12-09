/**
 * The machine-score engine as pure functions: the service and system keys, the
 * bucket winner, the four dedup scopes, the cap, the G4/G5/G6 multipliers, the
 * G7 acceptance check, and the cases the rules leave uncapped on purpose.
 */
import { describe, expect, it } from 'vitest'
import {
  effectivePointsOf, evaluateScoreBoard, hostIsIpv6, legacyScopeOf, missingConfirmFields, multiplierOf, parseTargetPort,
  pickBestHit, serviceKeyOf, systemKeyOf, targetAuthority,
} from '../src/engine.ts'
import type { ScoreHitInput, ScoreRule } from '../src/types.ts'

/** One hit with every field the engine reads. */
function hit(overrides: Partial<ScoreHitInput> & { readonly id: string }): ScoreHitInput {
  return {
    ruleCode: 'netdev',
    points: 100,
    quantity: 1,
    target: '10.0.0.5',
    ipv6: false,
    selfCreated: false,
    status: 'active',
    evIds: ['ev_1'],
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/** One score point with every field the engine reads. */
function rule(ruleCode: string, overrides: Partial<ScoreRule> = {}): ScoreRule {
  return { ruleCode, name: ruleCode, tiers: [100], cap: 0, dedupScope: 'none', enabled: true, builtin: true, ...overrides }
}

/** The board of one set of rules and hits. */
function board(rules: readonly ScoreRule[], hits: readonly ScoreHitInput[], assetNames = new Map<string, string>()) {
  return evaluateScoreBoard({ rules, hits, assetNames })
}

/** The verdict of one hit. */
function verdict(hits: readonly { readonly id: string; readonly verdict: string }[], id: string): string {
  return hits.find(candidate => candidate.id === id)?.verdict ?? 'missing'
}

describe('the service key', () => {
  it('reads the port a target wrote and never invents one', () => {
    expect(parseTargetPort('http://h:8080/x')).toBe(8080)
    expect(parseTargetPort('10.0.0.5:6379')).toBe(6379)
    expect(parseTargetPort('10.0.0.5')).toBeNull()
    expect(parseTargetPort('http://h/x')).toBeNull()
    expect(parseTargetPort('10.0.0.5:0')).toBeNull()
    expect(parseTargetPort('10.0.0.5:70000')).toBeNull()
    expect(parseTargetPort('')).toBeNull()
  })

  it('gives a scheme its default port and drops the path', () => {
    expect(targetAuthority('http://h/x')).toBe('h:80')
    expect(targetAuthority('https://h/y?a=1')).toBe('h:443')
    expect(targetAuthority('HTTP://H:8080/a/b?c=1')).toBe('h:8080')
    expect(targetAuthority('10.0.0.5')).toBe('10.0.0.5')
    expect(targetAuthority('ftp://h/')).toBe('h')
    expect(targetAuthority('  ')).toBeNull()
  })

  it('keeps an IPv6 host unambiguous and a host name with a port a host name', () => {
    expect(targetAuthority('[2001:db8::1]:8080')).toBe('[2001:db8::1]:8080')
    expect(targetAuthority('2001:db8::1')).toBe('[2001:db8::1]')
    expect(targetAuthority('dc01:389')).toBe('dc01:389')
    expect(hostIsIpv6({ target: '2001:db8::1' })).toBe(true)
    expect(hostIsIpv6({ target: 'http://[2001:db8::1]:8080/x' })).toBe(true)
    expect(hostIsIpv6({ target: 'dc01:389' })).toBe(false)
    expect(hostIsIpv6({ target: '10.0.0.5' })).toBe(false)
  })

  it('prefers the declared service, then the target, then the asset', () => {
    expect(serviceKeyOf({ target: '10.0.0.5', serviceKey: '10.0.0.5:3306' })).toBe('t10.0.0.5:3306')
    expect(serviceKeyOf({ target: '10.20.30.40:3306' })).toBe('t10.20.30.40:3306')
    expect(serviceKeyOf({ target: '10.0.0.5', serviceKey: 'https://oa.example.com/' })).toBe('toa.example.com:443')
    expect(serviceKeyOf({ target: '   ', assetId: 'asset-1' })).toBe('aasset-1:0')
    expect(serviceKeyOf({ target: '', serviceKey: '' })).toBeNull()
    expect(serviceKeyOf({ target: '', serviceKey: '', assetId: '' })).toBeNull()
  })
})

describe('the system key', () => {
  const names = new Map([['asset-1', 'oa.example.com']])

  it('combines the system name, else the asset name, with the service key', () => {
    expect(systemKeyOf({ target: '10.0.0.5:8080', systemName: 'OA' }, names)).toBe('OA|t10.0.0.5:8080')
    expect(systemKeyOf({ target: '10.0.0.5:8080', assetId: 'asset-1' }, names)).toBe('oa.example.com|t10.0.0.5:8080')
    expect(systemKeyOf({ target: '10.0.0.5:8080' }, names)).toBe('t10.0.0.5:8080')
  })

  it('has no key when the hit has no service identity', () => {
    expect(systemKeyOf({ target: '', systemName: 'OA' }, names)).toBeNull()
    expect(systemKeyOf({ target: '  ' }, names)).toBeNull()
    // An asset id is a service identity of its own, so the asset's name completes the system key.
    expect(systemKeyOf({ target: '  ', assetId: 'asset-1' }, names)).toBe('oa.example.com|aasset-1:0')
  })
})

describe('the bucket winner', () => {
  it('takes the highest points and the smaller id on a tie', () => {
    expect(pickBestHit([{ id: 'b', effectivePoints: 100 }, { id: 'a', effectivePoints: 200 }]).id).toBe('a')
    expect(pickBestHit([{ id: 'b', effectivePoints: 100 }, { id: 'a', effectivePoints: 100 }]).id).toBe('a')
    expect(pickBestHit([{ id: 'a', effectivePoints: 100 }]).id).toBe('a')
  })
})

describe('deduplication', () => {
  it('keeps the highest hit of one service and names the winner on the others', () => {
    const evaluated = board(
      [rule('netdev', { dedupScope: 'service' })],
      [
        hit({ id: 'low', points: 100, serviceKey: '10.0.0.5:22' }),
        hit({ id: 'high', points: 200, serviceKey: '10.0.0.5:22' }),
        hit({ id: 'other', points: 100, serviceKey: '10.0.0.6:22' }),
      ],
    )
    expect(evaluated.hits.map(candidate => [candidate.id, candidate.verdict])).toEqual([
      ['low', 'capped-dedup'], ['high', 'counted'], ['other', 'counted'],
    ])
    expect(evaluated.hits[0]?.cappedBy).toBe('high')
    expect(evaluated.hits[0]?.cappedByPoints).toBe(200)
    expect(evaluated.total).toBe(300)
    expect(evaluated.buckets).toEqual([{
      key: 'netdev|svc:t10.0.0.5:22', ruleCode: 'netdev', scope: 'service', hitIds: ['low', 'high'], bestHitId: 'high',
    }])
  })

  it('keeps the highest privilege of one system and keeps two systems apart', () => {
    const evaluated = board(
      [rule('web-app', { dedupScope: 'system', tiers: [50, 100] })],
      [
        hit({ id: 'user', ruleCode: 'web-app', points: 50, serviceKey: '10.0.0.5:443', systemName: 'mail' }),
        hit({ id: 'admin', ruleCode: 'web-app', points: 100, serviceKey: '10.0.0.5:443', systemName: 'mail' }),
        hit({ id: 'other', ruleCode: 'web-app', points: 50, serviceKey: '10.0.0.5:443', systemName: 'oa' }),
        hit({ id: 'elsewhere', ruleCode: 'web-app', points: 50, serviceKey: '10.0.0.6:443', systemName: 'mail' }),
      ],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['capped-dedup', 'counted', 'counted', 'counted'])
    expect(evaluated.total).toBe(200)
  })

  it('gives the whole engagement one hit per target-scoped point', () => {
    const evaluated = board(
      [rule('boundary-logical', { dedupScope: 'target', tiers: [1000] })],
      [hit({ id: 'a', ruleCode: 'boundary-logical', points: 1000, target: '10.0.0.5' }), hit({ id: 'b', ruleCode: 'boundary-logical', points: 1000, target: '10.0.0.6' })],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['counted', 'capped-dedup'])
    expect(evaluated.total).toBe(1000)
  })

  it('accumulates every hit of a point that does not deduplicate', () => {
    const evaluated = board(
      [rule('computepower-cards', { dedupScope: 'none', tiers: [10] })],
      [hit({ id: 'a', points: 10, quantity: 4 }), hit({ id: 'b', points: 10, quantity: 6 })],
    )
    expect(evaluated.total).toBe(100)
    expect(evaluated.buckets).toEqual([])
  })

  it('does not deduplicate a service hit that has no service key', () => {
    const evaluated = board(
      [rule('netdev', { dedupScope: 'service' })],
      [hit({ id: 'a', target: '   ' }), hit({ id: 'b', target: '   ' })],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['counted', 'counted'])
    expect(evaluated.total).toBe(200)
  })

  it('does not deduplicate a system hit that has none of its three identifiers', () => {
    const evaluated = board(
      [rule('server-host', { dedupScope: 'system' })],
      [hit({ id: 'a', target: '' }), hit({ id: 'b', target: '' })],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['counted', 'counted'])
    expect(evaluated.total).toBe(200)
  })

  it('never lets one point\'s bucket touch another point\'s hits', () => {
    const evaluated = board(
      [rule('netdev', { dedupScope: 'service' }), rule('secdev', { dedupScope: 'service' })],
      [hit({ id: 'a', ruleCode: 'netdev', serviceKey: '10.0.0.5:443' }), hit({ id: 'b', ruleCode: 'secdev', serviceKey: '10.0.0.5:443' })],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['counted', 'counted'])
  })

  it('skips a self-created hit without letting it take a bucket or a cap', () => {
    const evaluated = board(
      [rule('web-app', { dedupScope: 'system', cap: 100, tiers: [50, 100] })],
      [
        hit({ id: 'mine', points: 100, selfCreated: true, systemName: 'mail', serviceKey: '10.0.0.5:443' }),
        hit({ id: 'theirs', points: 50, systemName: 'mail', serviceKey: '10.0.0.5:443' }),
      ],
    )
    expect(verdict(evaluated.hits, 'mine')).toBe('self-created')
    expect(verdict(evaluated.hits, 'theirs')).toBe('counted')
    expect(evaluated.total).toBe(50)
  })
})

describe('the cap', () => {
  it('accumulates in descending order and refuses a hit that would pass the cap', () => {
    const evaluated = board(
      [rule('server-host', { cap: 100, tiers: [10, 50] })],
      [
        hit({ id: 'a', ruleCode: 'server-host', points: 10, target: '10.0.0.1' }),
        hit({ id: 'b', ruleCode: 'server-host', points: 50, target: '10.0.0.2' }),
        hit({ id: 'c', ruleCode: 'server-host', points: 50, target: '10.0.0.3' }),
        hit({ id: 'd', ruleCode: 'server-host', points: 10, target: '10.0.0.4' }),
      ],
    )
    // Descending order with the smaller id first on a tie: b (50), c (50), a (10), d (10); the two tens no longer fit.
    expect(evaluated.hits.map(candidate => [candidate.id, candidate.verdict])).toEqual([
      ['a', 'capped-cap'], ['b', 'counted'], ['c', 'counted'], ['d', 'capped-cap'],
    ])
    expect(evaluated.total).toBe(100)
    expect(evaluated.caps).toEqual([{ ruleCode: 'server-host', cap: 100, used: 100, cappedHits: 2 }])
  })

  it('refuses the smaller hit first when the larger one does not fit', () => {
    const evaluated = board(
      [rule('server-host', { cap: 55, tiers: [10, 50] })],
      [
        hit({ id: 'small', ruleCode: 'server-host', points: 10, target: '10.0.0.1' }),
        hit({ id: 'large', ruleCode: 'server-host', points: 50, target: '10.0.0.2' }),
      ],
    )
    expect(evaluated.hits.map(candidate => [candidate.id, candidate.verdict])).toEqual([['small', 'capped-cap'], ['large', 'counted']])
    expect(evaluated.total).toBe(50)
  })

  it('applies no cap to a point whose cap is zero or less', () => {
    for (const cap of [0, -1]) {
      const evaluated = board(
        [rule('boundary-logical', { cap, tiers: [1000] })],
        [
          hit({ id: 'a', ruleCode: 'boundary-logical', points: 1000, target: '10.0.0.1' }),
          hit({ id: 'b', ruleCode: 'boundary-logical', points: 1000, target: '10.0.0.2' }),
        ],
      )
      expect(evaluated.total).toBe(2000)
      expect(evaluated.caps).toEqual([])
    }
  })

  it('does not cap a hit that lost its bucket a second time', () => {
    const evaluated = board(
      [rule('netdev', { dedupScope: 'service', cap: 150, tiers: [100, 200] })],
      [
        hit({ id: 'low', points: 100, serviceKey: '10.0.0.5:22' }),
        hit({ id: 'high', points: 200, serviceKey: '10.0.0.5:22' }),
      ],
    )
    expect(evaluated.hits.map(candidate => candidate.verdict)).toEqual(['capped-dedup', 'capped-cap'])
    expect(evaluated.caps).toEqual([{ ruleCode: 'netdev', cap: 150, used: 0, cappedHits: 1 }])
  })
})

describe('the multipliers', () => {
  it('charges the tier once per unit (G4)', () => {
    expect(effectivePointsOf(hit({ id: 'a', points: 10, quantity: 7 })).effectivePoints).toBe(70)
  })

  it('doubles a large data scale (G5)', () => {
    const scaled = multiplierOf(hit({ id: 'a', dataScale: 'LARGE' }))
    expect(scaled.multiplier).toBe(2)
    expect(scaled.reasons.join(' ')).toContain('G5')
    expect(effectivePointsOf(hit({ id: 'a', points: 500, dataScale: 'large' })).effectivePoints).toBe(1000)
    expect(multiplierOf(hit({ id: 'a', dataScale: 'small' })).multiplier).toBe(1)
  })

  it('triples an IPv6 result without lifting the cap (G6)', () => {
    expect(multiplierOf(hit({ id: 'a', ipv6: true })).multiplier).toBe(3)
    expect(multiplierOf(hit({ id: 'a', target: '2001:db8::1' })).multiplier).toBe(3)
    expect(multiplierOf(hit({ id: 'a', dataScale: 'large', ipv6: true })).multiplier).toBe(6)
    const evaluated = board(
      [rule('server-host', { cap: 100, tiers: [50] })],
      [hit({ id: 'a', ruleCode: 'server-host', points: 50, ipv6: true, target: '2001:db8::1' })],
    )
    expect(evaluated.hits[0]?.effectivePoints).toBe(150)
    expect(evaluated.hits[0]?.verdict).toBe('capped-cap')
    expect(evaluated.total).toBe(0)
  })
})

describe('the acceptance wording (G7)', () => {
  const required = { need: 'the criterion', proof: 'the material', replay: 'the entry', script: 'the action' }

  it('names every field the hit owes', () => {
    expect(missingConfirmFields(required, {})).toEqual(['need', 'proof', 'replay', 'script'])
    expect(missingConfirmFields(required, { need: 'met', proof: 'p', replay: 'r', script: 's' })).toEqual([])
    for (const field of ['need', 'proof', 'replay', 'script'] as const) {
      const delivered = { need: 'met', proof: 'p', replay: 'r', script: 's', [field]: '  ' }
      expect(missingConfirmFields(required, delivered)).toEqual([field])
    }
  })

  it('does not require a field the point leaves empty', () => {
    expect(missingConfirmFields({ ...required, script: '' }, { need: 'met', proof: 'p', replay: 'r' })).toEqual([])
    expect(missingConfirmFields(undefined, {})).toEqual([])
  })
})

describe('hits the board leaves out', () => {
  it('never counts a revoked hit', () => {
    const evaluated = board([rule('server-host', { dedupScope: 'system' })], [
      hit({ id: 'gone', status: 'revoked', systemName: 'host', serviceKey: '10.0.0.5:22' }),
      hit({ id: 'kept', systemName: 'host', serviceKey: '10.0.0.5:22' }),
    ])
    expect(verdict(evaluated.hits, 'gone')).toBe('revoked')
    expect(verdict(evaluated.hits, 'kept')).toBe('counted')
    expect(evaluated.total).toBe(100)
  })

  it('never counts a hit of a disabled point', () => {
    const evaluated = board([rule('server-host', { enabled: false })], [hit({ id: 'a', ruleCode: 'server-host' })])
    expect(verdict(evaluated.hits, 'a')).toBe('rule-disabled')
    expect(evaluated.total).toBe(0)
  })

  it('applies the legacy rules to a hit whose rule code names no point', () => {
    expect(legacyScopeOf('web-account-user')).toBe('service')
    expect(legacyScopeOf('db-access')).toBe('service')
    expect(legacyScopeOf('core-system')).toBe('none')
    const evaluated = board([], [
      hit({ id: 'a', ruleCode: 'web-account-user', points: 10, serviceKey: '10.0.0.5:80' }),
      hit({ id: 'b', ruleCode: 'web-account-user', points: 20, serviceKey: '10.0.0.5:80' }),
      hit({ id: 'c', ruleCode: 'core-system', points: 500, target: '10.0.0.9' }),
      hit({ id: 'd', ruleCode: 'core-system', points: 500, target: '10.0.0.9' }),
    ])
    expect(evaluated.hits.map(candidate => [candidate.id, candidate.verdict, candidate.legacy])).toEqual([
      ['a', 'capped-dedup', true], ['b', 'counted', true], ['c', 'counted', true], ['d', 'counted', true],
    ])
    expect(evaluated.total).toBe(1020)
    expect(evaluated.caps).toEqual([])
    expect(evaluated.manualReview.map(item => [item.code, item.hitId])).toEqual([
      ['G8', 'a'], ['G8', 'b'], ['G8', 'c'], ['G8', 'd'],
    ])
  })
})

describe('the summaries', () => {
  it('totals per point and per group, and lists the points the rules declare', () => {
    const evaluated = board(
      [
        rule('server-host', { name: 'Server', groupName: 'GENERAL', cap: 100, tiers: [10, 50] }),
        rule('netdev', { name: 'Network', groupName: 'NETINFRA', dedupScope: 'service' }),
        rule('orphan', { name: 'Orphan' }),
      ],
      [
        hit({ id: 'a', ruleCode: 'server-host', points: 50, target: '10.0.0.1' }),
        hit({ id: 'b', ruleCode: 'server-host', points: 50, target: '10.0.0.2' }),
        hit({ id: 'c', ruleCode: 'netdev', points: 100, serviceKey: '10.0.0.5:22' }),
        hit({ id: 'd', ruleCode: 'netdev', points: 100, serviceKey: '10.0.0.5:22' }),
      ],
    )
    expect(evaluated.byRule).toEqual([
      { ruleCode: 'server-host', name: 'Server', groupName: 'GENERAL', countedHits: 2, points: 100, cappedHits: 0 },
      { ruleCode: 'netdev', name: 'Network', groupName: 'NETINFRA', countedHits: 1, points: 100, cappedHits: 1 },
      { ruleCode: 'orphan', name: 'Orphan', countedHits: 0, points: 0, cappedHits: 0 },
    ])
    expect(evaluated.byGroup).toEqual([
      { groupName: 'GENERAL', countedHits: 2, points: 100 },
      { groupName: 'NETINFRA', countedHits: 1, points: 100 },
      { groupName: 'UNGROUPED', countedHits: 0, points: 0 },
    ])
    expect(evaluated.total).toBe(200)
  })
})
