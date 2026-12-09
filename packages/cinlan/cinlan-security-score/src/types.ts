/**
 * Types of the security score domain: the score rules and hits the engine
 * reads, the board it returns, and what the score service accepts and returns.
 * Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-score/src/types
 */

import type {
  HumanScoreRecord, ScoreConfirm, ScoreDedupScope, ScoreHitStatus,
} from '@cinlan/clh-cinlan-security-store/types'

export type {
  HumanOpsecDeduction, HumanScoreRecord, ScoreConfirm, ScoreDedupScope, ScoreHitRecord, ScoreHitStatus, ScorePointRecord,
} from '@cinlan/clh-cinlan-security-store/types'

/** One score point as the engine reads it. */
export interface ScoreRule {
  /** Stable rule code; the identity of the point and of its cap group. */
  readonly ruleCode: string
  /** Display name of the point. */
  readonly name: string
  /** Interface group the point belongs to, when it declares one. */
  readonly groupName?: string
  /** Tier values a hit may record. */
  readonly tiers: readonly number[]
  /** Cumulative cap of the point across one engagement; zero or less means no cap. */
  readonly cap: number
  /** How hits of this point deduplicate. */
  readonly dedupScope: ScoreDedupScope
  /** Acceptance wording a hit must answer, when the point declares one. */
  readonly confirm?: ScoreConfirm
  /** Whether hits of this point count at all. */
  readonly enabled: boolean
  /** Whether the point is one of the factory points. */
  readonly builtin: boolean
}

/** One hit as the engine reads it. */
export interface ScoreHitInput {
  /** Row identity; a tie on points is decided by the smaller id. */
  readonly id: string
  /** Score point the hit was recorded against. */
  readonly ruleCode: string
  /** Tier value the hit recorded. */
  readonly points: number
  /** Number of units the hit covers. */
  readonly quantity: number
  /** Bare host the hit is about. */
  readonly target: string
  /** Asset the hit belongs to, when the recorder named one. */
  readonly assetId?: string
  /** Service the recorder declared, when it declared one. */
  readonly serviceKey?: string
  /** System name the recorder declared, when it declared one. */
  readonly systemName?: string
  /** Data scale the recorder declared, when it declared one. */
  readonly dataScale?: string
  /** Whether the result was reached over IPv6. */
  readonly ipv6: boolean
  /** Whether the account or object was created by the recorder. */
  readonly selfCreated: boolean
  /** Audit state of the hit. */
  readonly status: ScoreHitStatus
  /** Evidence ids the hit rests on. */
  readonly evIds: readonly string[]
  /** ISO-8601 creation instant. */
  readonly createdAt: string
}

/**
 * What the board decided about one hit: `counted` adds its points, `capped-dedup`
 * lost to a higher hit of the same bucket, `capped-cap` would exceed the
 * point's cap, `revoked` rests on overturned evidence, `self-created` is the
 * recorder's own account and never counts, and `rule-disabled` belongs to a
 * point the deployment turned off.
 */
export type ScoreHitVerdict = 'counted' | 'capped-dedup' | 'capped-cap' | 'revoked' | 'self-created' | 'rule-disabled'

/** One hit with the board's decision and the arithmetic behind it. */
export interface EvaluatedHit extends ScoreHitInput {
  /** What the board decided about the hit. */
  readonly verdict: ScoreHitVerdict
  /** Points the hit adds when it counts: tier value times quantity times multiplier. */
  readonly effectivePoints: number
  /** Multiplier the hit earned; one when it earned none. */
  readonly multiplier: number
  /** Rules that produced the multiplier. */
  readonly multiplierReasons: readonly string[]
  /** Dedup bucket the hit competed in, when it took part in deduplication. */
  readonly bucketKey?: string
  /** Hit that won the bucket, on a `capped-dedup` hit. */
  readonly cappedBy?: string
  /** Points the winning hit added, on a `capped-dedup` hit. */
  readonly cappedByPoints?: number
  /** Whether the rule code is not a score point of this ledger, so the legacy rules decided the hit. */
  readonly legacy: boolean
}

/** How much of one point's cap one engagement used. */
export interface ScoreCapUsage {
  /** Rule code of the cap group. */
  readonly ruleCode: string
  /** The cap; zero or less when the point has none. */
  readonly cap: number
  /** Points the counted hits of the group add. */
  readonly used: number
  /** Hits the cap refused. */
  readonly cappedHits: number
}

/** One point's share of the board. */
export interface ScoreRuleSummary {
  /** Rule code of the point. */
  readonly ruleCode: string
  /** Display name of the point. */
  readonly name: string
  /** Interface group the point belongs to, when it declares one. */
  readonly groupName?: string
  /** Hits of this point that count. */
  readonly countedHits: number
  /** Points those hits add. */
  readonly points: number
  /** Hits of this point the cap or a bucket refused. */
  readonly cappedHits: number
}

/** One interface group's share of the board. */
export interface ScoreGroupSummary {
  /** Interface group name; `UNGROUPED` collects the points that declare none. */
  readonly groupName: string
  /** Hits of the group that count. */
  readonly countedHits: number
  /** Points those hits add. */
  readonly points: number
}

/** One dedup bucket in which more than one hit competed. */
export interface ScoreDedupBucket {
  /** Bucket key: the cap group and the scope key it belongs to. */
  readonly key: string
  /** Rule code of the bucket's cap group. */
  readonly ruleCode: string
  /** Dedup scope that produced the bucket. */
  readonly scope: ScoreDedupScope
  /** Every hit that competed, in board order. */
  readonly hitIds: readonly string[]
  /** The hit that won. */
  readonly bestHitId: string
}

/** One item the machine score leaves to a human. */
export interface ScoreManualReviewItem {
  /** General rule that leaves the item to a human: `G2` data results or `G8` the catch-all clause. */
  readonly code: 'G2' | 'G8'
  /** Why the machine score leaves it to a human. */
  readonly reason: string
  /** Hit the item names, when it names one. */
  readonly hitId?: string
  /** Rule code the item names, when it names one. */
  readonly ruleCode?: string
}

/** What the engine decided, before the service adds what only the ledger can count. */
export interface ScoreEvaluation {
  /** Points every counted hit adds. */
  readonly total: number
  /** Every hit with its decision, in input order. */
  readonly hits: readonly EvaluatedHit[]
  /** Per-point totals, in the order the rules were read. */
  readonly byRule: readonly ScoreRuleSummary[]
  /** Per-group totals, by group name. */
  readonly byGroup: readonly ScoreGroupSummary[]
  /** Cap usage of every group that has a cap. */
  readonly caps: readonly ScoreCapUsage[]
  /** Buckets in which more than one hit competed. */
  readonly buckets: readonly ScoreDedupBucket[]
  /** Items the machine score leaves to a human. */
  readonly manualReview: readonly ScoreManualReviewItem[]
}

/** The machine-score board of one engagement; it never carries a human score. */
export interface ScoreBoard extends ScoreEvaluation {
  /** Active evidence rows of the engagement that are still `claimed` or `inferred`, and so unverified. */
  readonly unverifiedEvidenceCount: number
}

/** One deployment override of the score points: a field the override omits keeps the point's own value. */
export interface ScorePointOverride {
  /** Rule code of the point the override names; a code no point carries adds a new point. */
  readonly ruleCode: string
  /** Display name of the point. */
  readonly name?: string
  /** Interface group the point belongs to. */
  readonly groupName?: string
  /** Tier values a hit may record. */
  readonly tiers?: readonly number[]
  /** Cumulative cap of the point. */
  readonly cap?: number
  /** How hits of this point deduplicate. */
  readonly dedupScope?: ScoreDedupScope
  /** Acceptance wording a hit must answer. */
  readonly confirm?: ScoreConfirm
  /** Whether hits of this point count. */
  readonly enabled?: boolean
}

/** What recording one score hit writes. */
export interface ScoreHitWrite {
  /** Engagement the hit belongs to. */
  readonly engagementId: string
  /** Score point the hit is recorded against. */
  readonly ruleCode: string
  /** Tier value this hit records; it must be one of the point's tiers. */
  readonly points: number
  /** Number of units the hit covers; one when the call omits it. */
  readonly quantity?: number
  /** Bare host the hit is about. */
  readonly target: string
  /** Asset the hit belongs to. */
  readonly assetId?: string
  /** Service the hit belongs to, written as `host:port` or a URL. */
  readonly serviceKey?: string
  /** System name the hit belongs to. */
  readonly systemName?: string
  /** Data scale of the system the hit rests on; `large` doubles the points. */
  readonly dataScale?: string
  /** Whether the result was reached over IPv6; it triples the points. */
  readonly ipv6?: boolean
  /** Whether the account or object was created by the recorder; such a hit never counts. */
  readonly selfCreated?: boolean
  /** Evidence ids the hit rests on; at least one must be observed and active. */
  readonly evIds: readonly string[]
  /** Material the hit cites as proof. */
  readonly proof?: string
  /** Entry the hit gives for a replay. */
  readonly replay?: string
  /** Action the hit gives for a reviewer to copy. */
  readonly script?: string
  /** How the hit meets the point's criterion, and free-text notes. */
  readonly notes?: string
  /** Grant that authorized this call. */
  readonly grantId?: string
}

/** What saving one score-point definition writes; a field the call omits keeps the stored value. */
export interface ScorePointSave {
  /** Rule code of the point. */
  readonly ruleCode: string
  /** Display name of the point. */
  readonly name?: string
  /** Interface group the point belongs to. */
  readonly groupName?: string
  /** Tier values a hit may record. */
  readonly tiers?: readonly number[]
  /** Cumulative cap of the point. */
  readonly cap?: number
  /** How hits of this point deduplicate. */
  readonly dedupScope?: ScoreDedupScope
  /** Acceptance wording a hit must answer. */
  readonly confirm?: ScoreConfirm
  /** Whether hits of this point count. */
  readonly enabled?: boolean
}

/** One stage of the human score: its code and the most it can earn. */
export interface HumanStageWeight {
  /** Stage code: `r`, `s`, `e`, `p`, or `o`. */
  readonly stage: 'r' | 's' | 'e' | 'p' | 'o'
  /** Most the stage can earn. */
  readonly max: number
}

/** One OPSEC violation the human score deducts. */
export interface OpsecDeductionRule {
  /** Stable code of the violation. */
  readonly code: string
  /** Points one occurrence deducts; the deduction has no floor. */
  readonly points: number
  /** What the violation is. */
  readonly description: string
}

/** What recording one human score writes. */
export interface HumanScoreWrite {
  /** Reconnaissance stage score. */
  readonly r: number
  /** Scanning stage score. */
  readonly s: number
  /** Exploitation stage score. */
  readonly e: number
  /** Post-exploitation and delivery stage score. */
  readonly p: number
  /** Operational readiness stage score. */
  readonly o: number
  /** Codes of the OPSEC violations that occurred; a code may repeat. */
  readonly opsecDeductions: readonly string[]
  /** Free-text notes. */
  readonly notes?: string
}

/** Grade of one human score. */
export type HumanScoreGrade = 'fail' | 'usable' | 'pass'

/** One human score with the grade its total earns. */
export interface HumanScoreView extends HumanScoreRecord {
  /** Grade the total earns. */
  readonly grade: HumanScoreGrade
}
