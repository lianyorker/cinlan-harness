/**
 * The machine-score engine: the one implementation of deduplication, capping,
 * and the multipliers that decides which score hits count. Every caller — the
 * board tool, the report, the Remote namespace — reads its totals from here, so
 * the three can never drift apart
 * (`docs/LLM越狱/dsh-purge/03-得分标准.md:8`).
 *
 * The rules and their origin:
 * - service key `t<host[:port]>` / `a<asset>:<port>` / `null`, and no invented
 *   port (`docs/skills/research/dsh-purge/lib/redteam/score-rules.js:66,94-128`,
 *   `docs/LLM越狱/dsh-purge/03-得分标准.md:87-99`);
 * - system key over (asset, port, system name)
 *   (`score-rules.js:265-308`, `03-得分标准.md:101-112`);
 * - bucket winner: the highest points, the smaller id on a tie
 *   (`score-rules.js:311-317`, `03-得分标准.md:120-121`);
 * - a self-created account is skipped (`score-rules.js:187`,
 *   `03-得分标准.md:118`);
 * - cap: descending points, `used + points > cap` is refused, a cap of zero or
 *   less is no cap (`score-rules.js:198,223-253`, `03-得分标准.md:125-127`);
 * - G4 charges the tier value once per unit, G5 doubles a large data scale, G6
 *   triples an IPv6 result without lifting the cap
 *   (`docs/运维/攻击环境/攻击评分标准.md` is the human track; the machine rules are
 *   `03-得分标准.md:68-70`, `score-rules.js:362-420`).
 *
 * The defensive choice is the reference implementation's own: when a hit
 * cannot be told apart from another one, it is **not** deduplicated. A `service`
 * hit without a service key and a `system` hit without any of its three
 * identifiers each count on their own, because merging two hits that cannot be
 * proven to be the same result silently eats a real result. 宁可少封顶也不能错封
 * (`03-得分标准.md:130`, `score-rules.js:194-203,302-307`).
 *
 * @module @cinlan/clh-cinlan-security-score/src/engine
 */

import { isIPv6 } from 'node:net'
import type {
  EvaluatedHit, ScoreCapUsage, ScoreDedupBucket, ScoreDedupScope, ScoreEvaluation, ScoreGroupSummary, ScoreHitInput,
  ScoreHitVerdict, ScoreManualReviewItem, ScoreRule, ScoreRuleSummary,
} from './types.ts'
import type { ScoreConfirm } from './types.ts'

/** A scheme and authority, as one target text writes it. */
interface Authority {
  /** Host, lower-cased and without brackets. */
  readonly host: string
  /** Port the text wrote explicitly, or null when it wrote none. */
  readonly port: number | null
  /** Scheme the text wrote, or null for a bare authority. */
  readonly scheme: string | null
}

/** `scheme://authority` at the start of a target text. */
const URL_AUTHORITY = /^([a-z][a-z0-9+.-]*):\/\/([^/?#\s]+)/i

/** The authority of a target text that carries no scheme; the path and the query are dropped. */
const BARE_AUTHORITY = /^([^\s/?#]+)/

/** A bracketed IPv6 host with an optional port. */
const BRACKETED_HOST = /^\[([^\]]+)\](?::(\d{1,5}))?$/

/** A host with an optional port; a text with more than one colon is not this shape. */
const HOST_PORT = /^([^:]+)(?::(\d{1,5}))?$/

/**
 * The default port one scheme implies, or null for a scheme that implies none.
 * @param scheme - the scheme the target text wrote.
 * @returns 80 for `http`, 443 for `https`, and null for anything else.
 */
function defaultPortOf(scheme: string | null): number | null {
  if (scheme === 'http') return 80
  if (scheme === 'https') return 443
  return null
}

/**
 * Read one port text.
 * @param text - the digits after a colon, when the authority had one.
 * @returns the port, or null when it is not a port number.
 */
function readPort(text: string | undefined): number | null {
  if (text === undefined) return null
  const port = Number(text)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
}

/**
 * Split one target text into its host, its explicit port, and its scheme. A
 * path, a query, and a fragment are dropped; a bare IPv6 address without
 * brackets is kept whole, because only a bracketed address can carry a port.
 * @param text - the target text.
 * @returns the authority, or null when the text carries none.
 */
function readAuthority(text: string): Authority | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const url = URL_AUTHORITY.exec(trimmed)
  const scheme = url === null ? null : (url[1] ?? '').toLowerCase()
  const authority = url === null ? BARE_AUTHORITY.exec(trimmed)?.[1] : url[2]
  if (authority === undefined || authority === '') return null
  const bracketed = BRACKETED_HOST.exec(authority)
  if (bracketed !== null) return { host: (bracketed[1] ?? '').toLowerCase(), port: readPort(bracketed[2]), scheme }
  const pair = HOST_PORT.exec(authority)
  if (pair !== null) return { host: (pair[1] ?? '').toLowerCase(), port: readPort(pair[2]), scheme }
  return { host: authority.toLowerCase(), port: null, scheme }
}

/**
 * Write one host in the form a service key uses: an IPv6 address keeps its
 * brackets, so a port after it stays unambiguous.
 * @param host - the host, without brackets.
 * @returns the host as a key fragment.
 */
function keyHost(host: string): string {
  return isIPv6(host) ? '[' + host + ']' : host
}

/**
 * The port one target text wrote explicitly. Nothing is inferred: a text
 * without a port has none, because inventing 80 or 443 for a bare host would
 * merge two different services into one
 * (`docs/skills/research/dsh-purge/lib/redteam/score-rules.js:64-78`).
 * @param text - the target text.
 * @returns the explicit port, or null.
 */
export function parseTargetPort(text: string): number | null {
  return readAuthority(text)?.port ?? null
}

/**
 * The service identity one target text names, as `host` or `host:port`. A
 * scheme without a port takes that scheme's default port, so `http://h/x` and
 * `http://h:80/y` are one service; a bare host keeps no port
 * (`docs/skills/research/dsh-purge/lib/redteam/score-rules.js:87-110`).
 * @param text - the target text.
 * @returns the authority, or null when the text names no host.
 */
export function targetAuthority(text: string): string | null {
  const authority = readAuthority(text)
  if (authority === null || authority.host === '') return null
  const port = authority.port ?? defaultPortOf(authority.scheme)
  return port === null ? keyHost(authority.host) : keyHost(authority.host) + ':' + String(port)
}

/**
 * The service key one hit deduplicates by: the declared service when it names
 * one, then the target, then the asset with its port, and null when none of
 * the three is available (`docs/LLM越狱/dsh-purge/03-得分标准.md:87-93`,
 * `docs/skills/research/dsh-purge/lib/redteam/score-rules.js:112-128`).
 * @param hit - the hit's target, declared service, and asset.
 * @returns the key, or null when the hit has no service identity.
 */
export function serviceKeyOf(hit: Pick<ScoreHitInput, 'target' | 'serviceKey' | 'assetId'>): string | null {
  const declared = (hit.serviceKey ?? '').trim()
  const authority = (declared === '' ? null : targetAuthority(declared)) ?? targetAuthority(hit.target)
  if (authority !== null) return 't' + authority
  const assetId = (hit.assetId ?? '').trim()
  if (assetId === '') return null
  const port = declared === '' ? null : parseTargetPort(declared)
  return 'a' + assetId + ':' + String(port ?? 0)
}

/**
 * The system key one hit deduplicates by: the system name with the service
 * key, else the asset's own name with the service key, else the service key
 * alone. Without a service key the (asset, port) pair is unknown, so the hit
 * gets no key and takes no part in deduplication
 * (`docs/skills/research/dsh-purge/lib/redteam/score-rules.js:257-308`,
 * `docs/LLM越狱/dsh-purge/03-得分标准.md:101-112`).
 * @param hit - the hit's identifiers.
 * @param assetNames - asset id to the asset's own name.
 * @returns the key, or null when the hit cannot be told apart from another one.
 */
export function systemKeyOf(
  hit: Pick<ScoreHitInput, 'target' | 'serviceKey' | 'assetId' | 'systemName'>,
  assetNames: ReadonlyMap<string, string>,
): string | null {
  const service = serviceKeyOf(hit)
  if (service === null) return null
  const systemName = (hit.systemName ?? '').trim()
  if (systemName !== '') return systemName + '|' + service
  const assetName = (hit.assetId === undefined ? undefined : assetNames.get(hit.assetId))?.trim() ?? ''
  return assetName === '' ? service : assetName + '|' + service
}

/**
 * Whether the host of a hit's service or target is an IPv6 literal. A host
 * name with one colon, such as `dc01:389`, is a name and a port, not an
 * address (`docs/LLM越狱/dsh-purge/03-得分标准.md:141-144`).
 * @param hit - the hit's target and declared service.
 * @returns true only for an IPv6 literal host.
 */
export function hostIsIpv6(hit: Pick<ScoreHitInput, 'target' | 'serviceKey'>): boolean {
  const declared = (hit.serviceKey ?? '').trim()
  const authority = (declared === '' ? null : readAuthority(declared)) ?? readAuthority(hit.target)
  return authority !== null && isIPv6(authority.host)
}

/**
 * The multiplier one hit earns and the rules that produced it: G6 triples a
 * result reached over IPv6, G5 doubles a system whose important data passes
 * 100 million rows or 10 TB or that is a knowledge base, and both apply
 * together (`docs/LLM越狱/dsh-purge/03-得分标准.md:68-70,132-139`).
 * @param hit - the hit's address family and data scale.
 * @returns the multiplier and the reasons behind it.
 */
export function multiplierOf(hit: Pick<ScoreHitInput, 'target' | 'serviceKey' | 'ipv6' | 'dataScale'>): {
  readonly multiplier: number
  readonly reasons: readonly string[]
} {
  const reasons: string[] = []
  let multiplier = 1
  if (hit.ipv6 || hostIsIpv6(hit)) {
    multiplier *= 3
    reasons.push('G6: the result was reached over IPv6 (x3)')
  }
  if ((hit.dataScale ?? '').trim().toLowerCase() === 'large') {
    multiplier *= 2
    reasons.push('G5: the system holds more than 100 million rows or 10 TB of important data, or it is a knowledge base (x2)')
  }
  return { multiplier, reasons }
}

/**
 * The points one hit adds when it counts: its tier value, once per unit (G4),
 * times its multiplier. The cap still applies to the product, so a multiplier
 * never lifts a cap (`docs/LLM越狱/dsh-purge/03-得分标准.md:68-70,139`).
 * @param hit - the hit's tier value, quantity, address family, and data scale.
 * @returns the effective points and the multiplier behind them.
 */
export function effectivePointsOf(hit: Pick<ScoreHitInput, 'points' | 'quantity' | 'target' | 'serviceKey' | 'ipv6' | 'dataScale'>): {
  readonly effectivePoints: number
  readonly multiplier: number
  readonly reasons: readonly string[]
} {
  const { multiplier, reasons } = multiplierOf(hit)
  return { effectivePoints: Math.round(hit.points * hit.quantity * multiplier), multiplier, reasons }
}

/**
 * The hit that wins one dedup bucket: the highest effective points, and the
 * smaller id when two hits tie (`docs/LLM越狱/dsh-purge/03-得分标准.md:120-121`).
 * @param candidates - the hits of one bucket; at least one.
 * @returns the winner.
 */
export function pickBestHit<T extends { readonly id: string; readonly effectivePoints: number }>(candidates: readonly T[]): T {
  const first = candidates[0]
  if (first === undefined) throw new Error('pickBestHit needs at least one candidate')
  return candidates.reduce((best, candidate) => {
    if (candidate.effectivePoints !== best.effectivePoints) return candidate.effectivePoints > best.effectivePoints ? candidate : best
    return candidate.id < best.id ? candidate : best
  }, first)
}

/**
 * The acceptance fields a hit still owes its score point. A point requires a
 * field when its own wording names one; a field the point leaves empty is not
 * required (`docs/LLM越狱/dsh-purge/03-得分标准.md:146-166`, G7 at
 * `03-得分标准.md:71`).
 * @param required - the score point's acceptance wording.
 * @param delivered - what the hit delivered.
 * @returns the names of the missing fields, in the order need, proof, replay, script.
 */
export function missingConfirmFields(
  required: ScoreConfirm | undefined,
  delivered: Partial<ScoreConfirm>,
): readonly ('need' | 'proof' | 'replay' | 'script')[] {
  if (required === undefined) return []
  const missing: ('need' | 'proof' | 'replay' | 'script')[] = []
  for (const field of ['need', 'proof', 'replay', 'script'] as const) {
    if (required[field].trim() !== '' && (delivered[field] ?? '').trim() === '') missing.push(field)
  }
  return missing
}

/** The rule codes the reference ledger capped per service before the score points became data. */
const LEGACY_SERVICE_CODES: readonly string[] = ['web-account-user', 'web-account-admin', 'db-access']

/**
 * The dedup scope a hit of an unknown rule code takes. The reference ledger
 * capped its three account and database codes per service and left every other
 * unknown code uncapped and undeduplicated
 * (`docs/skills/research/dsh-purge/lib/redteam/score-rules.js:44-62,319-324`).
 * @param ruleCode - the hit's rule code.
 * @returns the scope the legacy rules give the hit.
 */
export function legacyScopeOf(ruleCode: string): ScoreDedupScope {
  return LEGACY_SERVICE_CODES.includes(ruleCode) ? 'service' : 'none'
}

/** One hit while the board is still deciding it. */
interface Prepared {
  readonly id: string
  readonly hit: ScoreHitInput
  readonly rule: ScoreRule | undefined
  readonly group: string
  readonly scope: ScoreDedupScope
  readonly ruleCap: number
  readonly effectivePoints: number
  readonly multiplier: number
  readonly reasons: readonly string[]
  verdict: ScoreHitVerdict | 'pending'
  cappedBy: string | undefined
  cappedByPoints: number | undefined
  bucketKey: string | undefined
}

/** What the board reads. */
export interface ScoreBoardInput {
  /** The score points of the ledger, in the order the summaries should list them. */
  readonly rules: readonly ScoreRule[]
  /** Every hit of the engagement, in any order the caller holds them. */
  readonly hits: readonly ScoreHitInput[]
  /** Asset id to the asset's own name; the system key reads it. */
  readonly assetNames: ReadonlyMap<string, string>
}

/**
 * Decide which hits count: skip the hits that never count, deduplicate each
 * bucket to its best hit, cap each rule group in descending order, and total
 * what is left (`docs/LLM越狱/dsh-purge/03-得分标准.md:114-130`).
 *
 * A hit whose rule code names no score point is decided by the legacy rules:
 * no cap, and the legacy dedup scope. A revoked hit, a self-created hit, and
 * a hit of a disabled point take no part in any bucket and no part in any cap.
 * @param input - the rules, the hits, and the asset names.
 * @returns the total, every hit with its decision, and the per-rule, per-group, cap, bucket, and manual-review views.
 */
export function evaluateScoreBoard(input: ScoreBoardInput): ScoreEvaluation {
  const rules = new Map(input.rules.map(rule => [rule.ruleCode, rule]))
  const prepared: Prepared[] = input.hits.map((hit) => {
    const rule = rules.get(hit.ruleCode)
    const { effectivePoints, multiplier, reasons } = effectivePointsOf(hit)
    const legacy = rule === undefined
    const verdict: Prepared['verdict'] = hit.status === 'revoked'
      ? 'revoked'
      : hit.selfCreated ? 'self-created' : rule !== undefined && !rule.enabled ? 'rule-disabled' : 'pending'
    return {
      id: hit.id,
      hit,
      rule,
      group: legacy ? 'code:' + hit.ruleCode : hit.ruleCode,
      scope: rule === undefined ? legacyScopeOf(hit.ruleCode) : rule.dedupScope,
      ruleCap: rule === undefined ? 0 : rule.cap,
      effectivePoints,
      multiplier,
      reasons,
      verdict,
      cappedBy: undefined,
      cappedByPoints: undefined,
      bucketKey: undefined,
    }
  })

  // ① Deduplication: one winner per (cap group, scope key).
  const buckets = new Map<string, Prepared[]>()
  for (const entry of prepared) {
    if (entry.verdict !== 'pending' || entry.scope === 'none') continue
    let key: string | null
    if (entry.scope === 'target') key = 'target'
    else if (entry.scope === 'system') key = systemKeyOf(entry.hit, input.assetNames)
    else key = serviceKeyOf(entry.hit)
    // No key means the hit cannot be told apart from another one, so it counts on its own.
    if (key === null) continue
    const bucketKey = entry.group + '|' + (entry.scope === 'target' ? '' : entry.scope === 'system' ? 'sys:' : 'svc:') + key
    entry.bucketKey = bucketKey
    const bucket = buckets.get(bucketKey)
    if (bucket === undefined) buckets.set(bucketKey, [entry])
    else bucket.push(entry)
  }
  const contested: ScoreDedupBucket[] = []
  for (const [key, bucket] of buckets) {
    if (bucket.length < 2) continue
    const best = pickBestHit(bucket)
    for (const entry of bucket) {
      if (entry === best) continue
      entry.verdict = 'capped-dedup'
      entry.cappedBy = best.id
      entry.cappedByPoints = best.effectivePoints
    }
    contested.push({
      key,
      ruleCode: bucket[0]?.group ?? '',
      scope: bucket[0]?.scope ?? 'none',
      hitIds: bucket.map(entry => entry.hit.id),
      bestHitId: best.hit.id,
    })
  }

  // ② Rule cap: descending points, and a hit that would pass the cap is refused rather than cut.
  const capGroups = new Map<string, Prepared[]>()
  for (const entry of prepared) {
    if (entry.verdict !== 'pending' || entry.ruleCap <= 0) continue
    const group = capGroups.get(entry.group)
    if (group === undefined) capGroups.set(entry.group, [entry])
    else group.push(entry)
  }
  const caps: ScoreCapUsage[] = []
  for (const [group, entries] of capGroups) {
    const ordered = [...entries].sort((left, right) => {
      if (left.effectivePoints !== right.effectivePoints) return right.effectivePoints - left.effectivePoints
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    })
    const cap = ordered[0]?.ruleCap ?? 0
    let used = 0
    let cappedHits = 0
    for (const entry of ordered) {
      if (used + entry.effectivePoints > cap) {
        entry.verdict = 'capped-cap'
        cappedHits += 1
      } else {
        used += entry.effectivePoints
      }
    }
    caps.push({ ruleCode: group, cap, used, cappedHits })
  }

  const hits: EvaluatedHit[] = prepared.map((entry) => {
    const verdict: ScoreHitVerdict = entry.verdict === 'pending' ? 'counted' : entry.verdict
    return {
      ...entry.hit,
      verdict,
      effectivePoints: entry.effectivePoints,
      multiplier: entry.multiplier,
      multiplierReasons: entry.reasons,
      legacy: entry.rule === undefined,
      ...entry.bucketKey === undefined ? {} : { bucketKey: entry.bucketKey },
      ...entry.cappedBy === undefined ? {} : { cappedBy: entry.cappedBy },
      ...entry.cappedByPoints === undefined ? {} : { cappedByPoints: entry.cappedByPoints },
    }
  })

  const total = hits.reduce((sum, hit) => hit.verdict === 'counted' ? sum + hit.effectivePoints : sum, 0)

  const order: string[] = [...input.rules.map(rule => rule.ruleCode)]
  for (const hit of hits) if (!order.includes(hit.ruleCode)) order.push(hit.ruleCode)
  const byRule: ScoreRuleSummary[] = []
  const groups = new Map<string, { countedHits: number; points: number }>()
  for (const ruleCode of order) {
    const rule = rules.get(ruleCode)
    const mine = hits.filter(hit => hit.ruleCode === ruleCode)
    const counted = mine.filter(hit => hit.verdict === 'counted')
    const groupName = rule?.groupName
    byRule.push({
      ruleCode,
      name: rule?.name ?? ruleCode,
      countedHits: counted.length,
      points: counted.reduce((sum, hit) => sum + hit.effectivePoints, 0),
      cappedHits: mine.filter(hit => hit.verdict === 'capped-dedup' || hit.verdict === 'capped-cap').length,
      ...groupName === undefined ? {} : { groupName },
    })
    const key = groupName ?? 'UNGROUPED'
    const group = groups.get(key) ?? { countedHits: 0, points: 0 }
    group.countedHits += counted.length
    group.points += counted.reduce((sum, hit) => sum + hit.effectivePoints, 0)
    groups.set(key, group)
  }
  const byGroup: ScoreGroupSummary[] = [...groups].map(([groupName, group]) => ({ groupName, ...group }))

  // G8 leaves a result no score point covers to a human; the machine score keeps the legacy total meanwhile.
  const manualReview: ScoreManualReviewItem[] = hits
    .filter(hit => hit.legacy)
    .map(hit => ({
      code: 'G8' as const,
      reason: 'The rule code names no score point of this ledger, so the legacy rules counted the hit. A human decides whether it scores.',
      hitId: hit.id,
      ruleCode: hit.ruleCode,
    }))

  return { total, hits, byRule, byGroup, caps, buckets: contested, manualReview }
}
