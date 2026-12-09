/**
 * Host service behind the machine score: the score points a deployment runs
 * with, the recording of score hits against observed evidence, the board that
 * decides which hits count, and the operator's human score. The service owns
 * no storage of its own — every row lives in the ledger database
 * `ctx.securityStore` owns — and it registers no tool and no
 * `tools/pre-execute` listener: only the session entry offers the model
 * `security_score_record` and `security_score_board`.
 *
 * The machine score and the human score are two tracks that are never added
 * together (`docs/运维/攻击环境/评分双轨方案.md:3,43,45`): the board carries no
 * human score, and the human score is recorded through the service API only, so
 * the model can neither write nor read it. Score points are edited through
 * `Config` and `saveScorePoint()` only; a model that could edit its own
 * scoring rules could give itself points.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-score
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import type {} from '@cinlan/clh-cinlan-security-store'
import type {
  LedgerPage, PageOptions, ScoreHitRecord, ScorePointUpsert,
} from '@cinlan/clh-cinlan-security-store/types'
import { evaluateScoreBoard, missingConfirmFields } from './engine.ts'
import { SecurityScoreError } from './errors.ts'
import { computeHumanScore, DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS, gradeOf } from './human.ts'
import { DEFAULT_SCORE_POINTS } from './points.ts'
import type {
  HumanScoreView, HumanScoreWrite, HumanStageWeight, OpsecDeductionRule, ScoreBoard, ScoreConfirm, ScoreHitWrite,
  ScorePointOverride, ScorePointSave, ScoreRule,
} from './types.ts'
import {
  boardArgsError, confirmError, humanScoreError, resolveScorePoints, ruleError, scoreHitArgsError, tierError,
} from './validate.ts'

export type * from './types.ts'
export type { SecurityScoreErrorCode } from './errors.ts'
export { DEFAULT_SCORE_POINTS } from './points.ts'
export {
  effectivePointsOf, evaluateScoreBoard, hostIsIpv6, legacyScopeOf, missingConfirmFields, multiplierOf, parseTargetPort,
  pickBestHit, serviceKeyOf, systemKeyOf, targetAuthority,
} from './engine.ts'
export type { ScoreBoardInput } from './engine.ts'
export { computeHumanScore, DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS, gradeOf } from './human.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the score points, the score hits, the machine-score board, and the human score. */
    securityScore: CinlanSecurityScore
  }
}

/** The bounds, the score-point entries, and the human-score data this package runs with. */
export interface Config {
  /** Largest number of hits one board may cover; a larger engagement is refused rather than cut. */
  readonly maxBoardHits: number
  /** Largest size of one board in bytes of JSON; a larger board is refused rather than cut. */
  readonly maxBoardBytes: number
  /** Entries that override, disable, or add to the factory score points. */
  readonly scorePoints: readonly ScorePointOverride[]
  /** The five human-score stages and the most each can earn. */
  readonly humanWeights: readonly HumanStageWeight[]
  /** The OPSEC violations the human score deducts. */
  readonly opsecDeductions: readonly OpsecDeductionRule[]
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  maxBoardHits?: number
  maxBoardBytes?: number
  scorePoints?: ScorePointOverride[]
  humanWeights?: HumanStageWeight[]
  opsecDeductions?: OpsecDeductionRule[]
}

/**
 * The score domain's owner. Every method validates its own arguments in the
 * operation that writes, so a caller that bypasses the tools cannot record a
 * hit the tools would refuse.
 */
export class CinlanSecurityScore extends Service {
  /** The ledger database this service reads and writes. */
  static inject = ['securityStore']

  /** Schema for {@link Config}. */
  static Config = z.object({
    maxBoardHits: z.number().step(1).min(1).default(5000),
    maxBoardBytes: z.number().step(1).min(1).default(4_194_304),
    scorePoints: z.array(z.object({
      ruleCode: z.string().required(),
      name: z.string(),
      groupName: z.string(),
      // An object or array schema would otherwise resolve an absent member to an empty value.
      tiers: z.array(z.number()).default(undefined as never),
      cap: z.number(),
      dedupScope: z.string(),
      confirm: z.object({
        need: z.string().required(),
        proof: z.string().required(),
        replay: z.string().required(),
        script: z.string().required(),
      }).default(undefined as never),
      enabled: z.boolean(),
    })).default([]),
    humanWeights: z.array(z.object({
      stage: z.string().required(),
      max: z.number().required(),
    })).default([...DEFAULT_HUMAN_STAGE_WEIGHTS]),
    opsecDeductions: z.array(z.object({
      code: z.string().required(),
      points: z.number().required(),
      description: z.string().required(),
    })).default([...DEFAULT_OPSEC_DEDUCTIONS]),
  }) as z<ConfigInput, Config>

  /** The factory points overlaid by the deployment's entries, resolved once at load. */
  private readonly seedPoints: readonly ScoreRule[]

  /** The seeding of the factory points, so concurrent first calls share one seeding. */
  private seeding: Promise<void> | undefined

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved bounds, score-point entries, and human-score data.
   * @throws {SecurityScoreError} `SECURITY_SCORE_CONFIG_INVALID` when a score-point entry, a stage weight, or a
   * deduction is unusable.
   */
  constructor(ctx: Context, readonly config: Config) {
    super(ctx, 'securityScore')
    this.seedPoints = resolveScorePoints(DEFAULT_SCORE_POINTS, config.scorePoints)
    assertHumanWeights(config.humanWeights)
    assertDeductions(config.opsecDeductions)
  }

  /**
   * The score points this deployment runs with: the ledger's rows overlaid by
   * the deployment's own entries.
   * @returns every score point, the ledger's order first.
   */
  async listScorePoints(): Promise<readonly ScoreRule[]> {
    await this.seed()
    const stored = await this.collect(options => this.ctx.securityStore.listScorePoints(options))
    return resolveScorePoints(stored, this.config.scorePoints)
  }

  /**
   * Save one score-point definition. A field the call omits keeps the value
   * the ledger holds; a code the ledger does not hold needs its name, tiers,
   * cap, and dedup scope.
   * @param input - the definition to save.
   * @returns the stored definition.
   * @throws {SecurityScoreError} `SECURITY_SCORE_CONFIG_INVALID` when the definition is unusable.
   */
  async saveScorePoint(input: ScorePointSave): Promise<ScoreRule> {
    await this.seed()
    const stored = await this.collect(options => this.ctx.securityStore.listScorePoints(options))
    const current = stored.find(rule => rule.ruleCode === input.ruleCode)
    const resolved = resolveScorePoints(current === undefined ? [] : [current], [input])[0]
    /* v8 ignore next -- resolveScorePoints always returns the entry it was given. */
    if (resolved === undefined) throw new SecurityScoreError(`Score point "${input.ruleCode}" was not resolved`, 'SECURITY_SCORE_CONFIG_INVALID')
    return this.ctx.securityStore.saveScorePoint({
      ruleCode: resolved.ruleCode,
      name: resolved.name,
      tiers: resolved.tiers,
      cap: resolved.cap,
      dedupScope: resolved.dedupScope,
      enabled: resolved.enabled,
      builtin: resolved.builtin,
      updatedAt: new Date().toISOString(),
      ...resolved.groupName === undefined ? {} : { groupName: resolved.groupName },
      ...resolved.confirm === undefined ? {} : { confirm: resolved.confirm },
    })
  }

  /**
   * Record one score hit.
   *
   * The score point must exist and be enabled, the points must be one of its
   * tiers, and the hit must answer the acceptance wording the point requires.
   * The ledger then refuses a hit whose evidence holds no observed, active row
   * of the same engagement, so a hit without evidence is never stored.
   * @param input - the engagement, rule code, tier value, target, evidence ids, and the fields the call carries.
   * @returns the stored hit.
   * @throws {SecurityScoreError} `SECURITY_SCORE_INVALID_ARGS` for an unusable argument, `SECURITY_SCORE_RULE_UNKNOWN`
   * and `SECURITY_SCORE_RULE_DISABLED` for the score point, `SECURITY_SCORE_TIER_UNKNOWN` for the points, and
   * `SECURITY_SCORE_CONFIRM_MISSING` for an unanswered acceptance field.
   */
  async recordScoreHit(input: ScoreHitWrite): Promise<ScoreHitRecord> {
    const invalid = scoreHitArgsError(input)
    if (invalid !== undefined) throw new SecurityScoreError(invalid, 'SECURITY_SCORE_INVALID_ARGS')
    const rule = (await this.listScorePoints()).find(candidate => candidate.ruleCode === input.ruleCode)
    const refusal = ruleError(rule, input.ruleCode)
    if (refusal !== undefined) throw refusal
    /* v8 ignore next -- ruleError returns a failure whenever the rule is undefined. */
    if (rule === undefined) throw new SecurityScoreError(`Rule code "${input.ruleCode}" is unknown`, 'SECURITY_SCORE_RULE_UNKNOWN')
    const tier = tierError(rule, input.points)
    if (tier !== undefined) throw new SecurityScoreError(tier, 'SECURITY_SCORE_TIER_UNKNOWN')
    const delivered: Partial<ScoreConfirm> = {
      ...input.notes === undefined ? {} : { need: input.notes },
      ...input.proof === undefined ? {} : { proof: input.proof },
      ...input.replay === undefined ? {} : { replay: input.replay },
      ...input.script === undefined ? {} : { script: input.script },
    }
    const confirm = confirmError(rule, missingConfirmFields(rule.confirm, delivered))
    if (confirm !== undefined) throw confirm
    return this.ctx.securityStore.recordScoreHit({
      engagementId: input.engagementId,
      ruleCode: input.ruleCode,
      points: input.points,
      quantity: input.quantity ?? 1,
      target: input.target,
      ipv6: input.ipv6 ?? false,
      selfCreated: input.selfCreated ?? false,
      evIds: input.evIds,
      createdAt: new Date().toISOString(),
      ...input.assetId === undefined ? {} : { assetId: input.assetId },
      ...input.serviceKey === undefined ? {} : { serviceKey: input.serviceKey },
      ...input.systemName === undefined ? {} : { systemName: input.systemName },
      ...input.dataScale === undefined ? {} : { dataScale: input.dataScale },
      ...input.proof === undefined ? {} : { proof: input.proof },
      ...input.replay === undefined ? {} : { replay: input.replay },
      ...input.script === undefined ? {} : { script: input.script },
      ...input.notes === undefined ? {} : { notes: input.notes },
      ...input.grantId === undefined ? {} : { grantId: input.grantId },
    })
  }

  /**
   * The machine-score board of one engagement: which hits count, which a
   * bucket or a cap refused, how much of each cap is used, and what is left to
   * a human. A hit whose evidence was contradicted is revoked here, in the
   * recomputation, and stays revoked. The board never carries a human score.
   * @param engagementId - the engagement to read; it must be in the ledger.
   * @returns the board.
   * @throws {SecurityScoreError} `SECURITY_SCORE_INVALID_ARGS` for an unusable engagement and
   * `SECURITY_SCORE_BOARD_TOO_LARGE` when the board is larger than the configured bounds.
   */
  async board(engagementId: string): Promise<ScoreBoard> {
    const invalid = boardArgsError(engagementId)
    if (invalid !== undefined) throw new SecurityScoreError(invalid, 'SECURITY_SCORE_INVALID_ARGS')
    const store = this.ctx.securityStore
    const hits: ScoreHitRecord[] = []
    let cursor: PageOptions['cursor']
    for (;;) {
      const page = await store.listScoreHits(engagementId, cursor === undefined ? {} : { cursor })
      hits.push(...page.items)
      if (hits.length > this.config.maxBoardHits) {
        throw new SecurityScoreError(
          `Engagement "${engagementId}" holds more than ${String(this.config.maxBoardHits)} score hits, the most one board may cover. `
          + 'Narrow the engagement, or raise "maxBoardHits" in the security score configuration.',
          'SECURITY_SCORE_BOARD_TOO_LARGE',
        )
      }
      if (page.nextCursor === undefined) break
      cursor = page.nextCursor
    }
    const contradicted = new Set((await this.collect(options => store.listEvidence(engagementId, { ...options, status: 'contradicted' })))
      .map(evidence => evidence.id))
    const revoked = hits.filter(hit => hit.status === 'active' && hit.evIds.some(id => contradicted.has(id)))
    if (revoked.length > 0) await store.revokeScoreHits(engagementId, revoked.map(hit => hit.id), new Date().toISOString())
    const revokedIds = new Set(revoked.map(hit => hit.id))
    const unverifiedEvidenceCount = (await this.collect(options => store.listEvidence(engagementId, { ...options, status: 'active' })))
      .filter(evidence => evidence.confidence === 'claimed' || evidence.confidence === 'inferred').length
    const assetNames = new Map((await this.collect(options => store.listAssets(engagementId, options)))
      .map(asset => [asset.id, asset.target]))
    const evaluation = evaluateScoreBoard({
      rules: await this.listScorePoints(),
      hits: hits.map(hit => ({
        id: hit.id,
        ruleCode: hit.ruleCode,
        points: hit.points,
        quantity: hit.quantity,
        target: hit.target,
        ipv6: hit.ipv6,
        selfCreated: hit.selfCreated,
        status: revokedIds.has(hit.id) ? 'revoked' as const : hit.status,
        evIds: hit.evIds,
        createdAt: hit.createdAt,
        ...hit.assetId === undefined ? {} : { assetId: hit.assetId },
        ...hit.serviceKey === undefined ? {} : { serviceKey: hit.serviceKey },
        ...hit.systemName === undefined ? {} : { systemName: hit.systemName },
        ...hit.dataScale === undefined ? {} : { dataScale: hit.dataScale },
      })),
      assetNames,
    })
    const board: ScoreBoard = { ...evaluation, unverifiedEvidenceCount }
    const bytes = Buffer.byteLength(JSON.stringify(board), 'utf8')
    if (bytes > this.config.maxBoardBytes) {
      throw new SecurityScoreError(
        `The board of engagement "${engagementId}" is ${String(bytes)} bytes of JSON, more than the ${String(this.config.maxBoardBytes)} bytes one board may hold. `
        + 'Raise "maxBoardBytes" in the security score configuration, or record fewer hits against this engagement.',
        'SECURITY_SCORE_BOARD_TOO_LARGE',
      )
    }
    return board
  }

  /**
   * Record the operator's human score of one engagement. This is the
   * operator's judgement, so no model tool reaches it.
   * @param engagementId - the engagement the score belongs to.
   * @param input - the five stage scores, the OPSEC violations that occurred, and notes.
   * @returns the stored score with the grade its total earns.
   * @throws {SecurityScoreError} `SECURITY_SCORE_HUMAN_INVALID` for an unusable stage score or violation code.
   */
  async recordHumanScore(engagementId: string, input: HumanScoreWrite): Promise<HumanScoreView> {
    if (engagementId.length === 0) {
      throw new SecurityScoreError('A human score needs the engagement it belongs to.', 'SECURITY_SCORE_HUMAN_INVALID')
    }
    const invalid = humanScoreError(input, this.config.humanWeights, this.config.opsecDeductions)
    if (invalid !== undefined) throw new SecurityScoreError(invalid, 'SECURITY_SCORE_HUMAN_INVALID')
    const { opsec, total } = computeHumanScore(input, this.config.humanWeights, this.config.opsecDeductions)
    const record = await this.ctx.securityStore.recordHumanScore({
      engagementId,
      r: input.r,
      s: input.s,
      e: input.e,
      p: input.p,
      o: input.o,
      opsec,
      total,
      recordedAt: new Date().toISOString(),
      ...input.notes === undefined ? {} : { notes: input.notes },
    })
    return { ...record, grade: gradeOf(record.total) }
  }

  /**
   * Read the operator's human score of one engagement.
   * @param engagementId - the engagement to read.
   * @returns the score with its grade, or undefined when none was recorded.
   */
  async getHumanScore(engagementId: string): Promise<HumanScoreView | undefined> {
    const record = await this.ctx.securityStore.getHumanScore(engagementId)
    return record === undefined ? undefined : { ...record, grade: gradeOf(record.total) }
  }

  /** Seed the factory points once per instance; the store never overwrites a row it already holds. */
  private async seed(): Promise<void> {
    this.seeding ??= (async () => {
      const updatedAt = new Date().toISOString()
      const points: ScorePointUpsert[] = this.seedPoints.map(rule => ({
        ruleCode: rule.ruleCode,
        name: rule.name,
        tiers: rule.tiers,
        cap: rule.cap,
        dedupScope: rule.dedupScope,
        enabled: rule.enabled,
        builtin: rule.builtin,
        updatedAt,
        ...rule.groupName === undefined ? {} : { groupName: rule.groupName },
        ...rule.confirm === undefined ? {} : { confirm: rule.confirm },
      }))
      const added = await this.ctx.securityStore.seedScorePoints(points)
      if (added > 0) this.ctx.logger.info('cinlan-security-score: seeded %d score point(s) into the ledger', added)
    })()
    return this.seeding
  }

  /**
   * Read every page of one listing.
   * @param list - the listing to read, one page per call.
   * @returns every item the listing holds.
   */
  private async collect<T>(list: (options: PageOptions) => Promise<LedgerPage<T>>): Promise<readonly T[]> {
    const items: T[] = []
    let cursor: PageOptions['cursor']
    for (;;) {
      const page = await list(cursor === undefined ? {} : { cursor })
      items.push(...page.items)
      if (page.nextCursor === undefined) return items
      cursor = page.nextCursor
    }
  }
}

/**
 * Refuse a human-score weight list that does not name the five stages once each.
 * @param weights - the stage weights a deployment declared.
 * @throws {SecurityScoreError} `SECURITY_SCORE_CONFIG_INVALID` when the list is unusable.
 */
function assertHumanWeights(weights: readonly HumanStageWeight[]): void {
  const stages: readonly string[] = ['r', 's', 'e', 'p', 'o']
  const named = weights.map(weight => weight.stage)
  const complete = stages.every(stage => named.filter(name => name === stage).length === 1)
  if (!complete || weights.some(weight => !Number.isInteger(weight.max) || weight.max < 1)) {
    throw new SecurityScoreError(
      `The human score needs exactly one weight per stage (r, s, e, p, o), each a positive whole number; the configuration declares ${named.join(', ') || 'none'}.`,
      'SECURITY_SCORE_CONFIG_INVALID',
    )
  }
}

/**
 * Refuse a deduction list with a repeated or empty code, a negative or
 * fractional cost, or no description.
 * @param deductions - the deductions a deployment declared.
 * @throws {SecurityScoreError} `SECURITY_SCORE_CONFIG_INVALID` when the list is unusable.
 */
function assertDeductions(deductions: readonly OpsecDeductionRule[]): void {
  const codes = deductions.map(rule => rule.code)
  const usable = codes.every(code => code.trim().length > 0) && new Set(codes).size === codes.length
    && deductions.every(rule => Number.isInteger(rule.points) && rule.points >= 0 && rule.description.trim().length > 0)
  if (!usable) {
    throw new SecurityScoreError(
      'Every OPSEC deduction needs a unique non-empty code, a whole number of points that is not negative, and a description.',
      'SECURITY_SCORE_CONFIG_INVALID',
    )
  }
}

export default CinlanSecurityScore
