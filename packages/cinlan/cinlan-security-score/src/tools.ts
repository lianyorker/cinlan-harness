/**
 * The two score tools the session entry registers. Each body enforces its own
 * rules: the arguments are checked before anything else, the guarded body asks
 * `ctx.securityScope` for the decision itself instead of trusting a listener,
 * and every write is one score-service call whose result the model sees.
 * @module @cinlan/clh-cinlan-security-score/src/tools
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision } from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { SecurityScoreError } from './errors.ts'
import { DEFAULT_SCORE_POINTS, tierLabel } from './points.ts'
import { boardArgsError, scoreHitArgsError, SCORE_DATA_SCALES } from './validate.ts'

/** The guarded recording tool's name, as the guard declaration and every message use it. */
const RECORD_TOOL = 'security_score_record'

/** One hit row of a board answer. */
const HIT_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    ruleCode: { type: 'string', required: true },
    points: { type: 'number', required: true },
    quantity: { type: 'number', required: true },
    effectivePoints: { type: 'number', required: true },
    multiplier: { type: 'number', required: true },
    multiplierReasons: { type: 'array', items: { type: 'string' }, required: true },
    verdict: { type: 'string', required: true },
    target: { type: 'string', required: true },
    status: { type: 'string', required: true },
    evIds: { type: 'array', items: { type: 'string' }, required: true },
    ipv6: { type: 'boolean', required: true },
    selfCreated: { type: 'boolean', required: true },
    legacy: { type: 'boolean', required: true },
    createdAt: { type: 'string', required: true },
    bucketKey: { type: 'string' },
    cappedBy: { type: 'string' },
    cappedByPoints: { type: 'number' },
    assetId: { type: 'string' },
    serviceKey: { type: 'string' },
    systemName: { type: 'string' },
    dataScale: { type: 'string' },
  },
} as const

/** One rule row of a board answer. */
const RULE_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ruleCode: { type: 'string', required: true },
    name: { type: 'string', required: true },
    countedHits: { type: 'number', required: true },
    points: { type: 'number', required: true },
    cappedHits: { type: 'number', required: true },
    groupName: { type: 'string' },
  },
} as const

/** One group row of a board answer. */
const GROUP_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    groupName: { type: 'string', required: true },
    countedHits: { type: 'number', required: true },
    points: { type: 'number', required: true },
  },
} as const

/** One cap row of a board answer. */
const CAP_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ruleCode: { type: 'string', required: true },
    cap: { type: 'number', required: true },
    used: { type: 'number', required: true },
    cappedHits: { type: 'number', required: true },
  },
} as const

/** One dedup bucket of a board answer. */
const BUCKET_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    key: { type: 'string', required: true },
    ruleCode: { type: 'string', required: true },
    scope: { type: 'string', required: true },
    hitIds: { type: 'array', items: { type: 'string' }, required: true },
    bestHitId: { type: 'string', required: true },
  },
} as const

/** One item a board leaves to a human. */
const REVIEW_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    code: { type: 'string', required: true },
    reason: { type: 'string', required: true },
    hitId: { type: 'string' },
    ruleCode: { type: 'string' },
  },
} as const

/** The guard's denial raised from inside a tool body; it carries the identity the session listener records. */
class SecurityScopeDeniedError extends HarnessError {
  /**
   * @param message - the guard's model-facing reason.
   * @param code - the guard's stable denial code.
   */
  constructor(message: string, code: string) {
    super(message, code)
    this.name = 'SecurityScopeDeniedError'
  }
}

/**
 * The failure one authorization decision means for the guarded score tool.
 * @param tool - the tool the model called.
 * @param decision - the decision the guard returned.
 * @returns the error the tool body throws.
 */
function refusal(tool: string, decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') return new SecurityScopeDeniedError(denialReason(tool, decision), decision.code)
  return new SecurityScoreError(
    `Tool "${tool}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_SCORE_NOT_GUARDED',
  )
}

/** The factory rule codes and their tiers, as the recording tool's description lists them. */
const RULE_LIST = DEFAULT_SCORE_POINTS
  .map(rule => `- ${rule.ruleCode} (${rule.name}): tiers ${tierLabel(rule.tiers)}; cap ${String(rule.cap)}; dedup ${rule.dedupScope}`)
  .join('\n')

/**
 * Define `security_score_record` for one context.
 * @param ctx - the context carrying `securityScore`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function scoreRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: RECORD_TOOL,
    description: 'Record one scored result of an authorized engagement in the local ledger. A hit names the score point it was '
      + 'scored against, the tier it reached, the host it is about, and the evidence that proves it; the evidence must hold at '
      + 'least one "observed" row of this engagement that is still active. "notes" states how the result meets the point\'s '
      + 'criterion, "proof" names the material that proves it, "replay" gives the entry that reproduces it, and "script" gives '
      + 'the action a reviewer can copy; a point whose rule lists a script requires one. "quantity" is how many units the hit '
      + 'covers and multiplies the tier, "dataScale" set to "large" doubles it, and a result reached over IPv6 triples it. '
      + '"selfCreated" marks an account or object you created yourself, which never scores. "serviceKey" is the service the '
      + 'hit belongs to, written as host:port or a URL; it decides which hits compete for the same service. Every call must be '
      + 'authorized: an active grant must cover the target and the action class. Recording does not decide whether the hit '
      + 'counts: read security_score_board for that. This writes to the local ledger only; it contacts no target.\n'
      + 'Score points:\n' + RULE_LIST,
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the hit belongs to.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work that produced this result: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the hit is about: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      ruleCode: { type: 'string', required: true, description: 'Rule code of the score point this result was scored against.' },
      points: { type: 'number', required: true, description: 'Tier this result reached; it must be one of the point\'s tiers.' },
      quantity: { type: 'number', description: 'How many units the hit covers; the tier is charged once per unit. One when omitted.' },
      assetId: { type: 'string', description: 'Id of the asset the hit belongs to, when the ledger holds one.' },
      serviceKey: { type: 'string', description: 'The service the hit belongs to, written as host:port or a URL.' },
      systemName: { type: 'string', description: 'Name of the system the hit belongs to, when one system runs on several services.' },
      dataScale: {
        type: 'string',
        enum: SCORE_DATA_SCALES,
        description: 'Set to "large" only when the system holds more than 100 million rows or 10 TB of important data, or is a knowledge base.',
      },
      ipv6: { type: 'boolean', description: 'True when the result was reached over IPv6.' },
      selfCreated: { type: 'boolean', description: 'True when you created the account or object yourself; such a hit never scores.' },
      evIds: {
        type: 'array',
        items: { type: 'string' },
        required: true,
        description: 'Ids of the evidence this hit rests on; at least one must be "observed" and active.',
      },
      proof: { type: 'string', description: 'The material that proves the hit.' },
      replay: { type: 'string', description: 'The entry a reviewer replays to reproduce the hit.' },
      script: { type: 'string', description: 'The action a reviewer can copy and run.' },
      notes: { type: 'string', description: 'How this result meets the score point\'s criterion, and anything else worth keeping.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          hitId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          ruleCode: { type: 'string', required: true },
          points: { type: 'number', required: true },
          quantity: { type: 'number', required: true },
          target: { type: 'string', required: true },
          status: { type: 'string', required: true },
          createdAt: { type: 'string', required: true },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `hit ${value.hitId} recorded: ${value.ruleCode} at ${String(value.points)} x ${String(value.quantity)} on ${value.target}`
          + '; read security_score_board to see whether it counts',
      }],
    },
    async execute(args, exec) {
      const invalid = scoreHitArgsError(args)
      if (invalid !== undefined) throw new SecurityScoreError(invalid, 'SECURITY_SCORE_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: RECORD_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(RECORD_TOOL, decision)

      const written = await ctx.securityScore.recordScoreHit({
        engagementId: args.engagementId,
        ruleCode: args.ruleCode,
        points: args.points,
        target: args.target,
        evIds: args.evIds,
        grantId: decision.grantId,
        ...args.quantity === undefined ? {} : { quantity: args.quantity },
        ...args.assetId === undefined ? {} : { assetId: args.assetId },
        ...args.serviceKey === undefined ? {} : { serviceKey: args.serviceKey },
        ...args.systemName === undefined ? {} : { systemName: args.systemName },
        ...args.dataScale === undefined ? {} : { dataScale: args.dataScale },
        ...args.ipv6 === undefined ? {} : { ipv6: args.ipv6 },
        ...args.selfCreated === undefined ? {} : { selfCreated: args.selfCreated },
        ...args.proof === undefined ? {} : { proof: args.proof },
        ...args.replay === undefined ? {} : { replay: args.replay },
        ...args.script === undefined ? {} : { script: args.script },
        ...args.notes === undefined ? {} : { notes: args.notes },
      })
      ctx.logger.info(
        'cinlan-security-score: tool=security_score_record engagement="%s" target="%s" action=%s rule=%s points=%d quantity=%d grant="%s"',
        written.engagementId, written.target, args.action, written.ruleCode, written.points, written.quantity, decision.grantId,
      )
      return {
        hitId: written.id,
        engagementId: written.engagementId,
        ruleCode: written.ruleCode,
        points: written.points,
        quantity: written.quantity,
        target: written.target,
        status: written.status,
        createdAt: written.createdAt,
        grantId: decision.grantId,
      }
    },
  })
}

/**
 * Define `security_score_board` for one context.
 * @param ctx - the context carrying `securityScore`.
 * @returns the registry-ready definition.
 */
export function scoreBoardTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_score_board',
    description: 'Read the machine score of one engagement from the local ledger: the total, every hit with the verdict the '
      + 'scoring rules gave it (counted, capped by a higher hit of the same service, capped by the point\'s cap, revoked, '
      + 'self-created, or belonging to a disabled point), the totals per score point and per group, how much of each cap is '
      + 'used, the buckets in which hits competed, how much evidence is still unverified, and what is left to a human. A hit '
      + 'whose evidence was contradicted is revoked here. This reads this machine\'s ledger only and never contacts a target, '
      + 'so it needs no authorization. It never carries the operator\'s human score.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement to read.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          total: { type: 'number', required: true },
          unverifiedEvidenceCount: { type: 'number', required: true },
          hits: { type: 'array', items: HIT_ROW, required: true },
          byRule: { type: 'array', items: RULE_ROW, required: true },
          byGroup: { type: 'array', items: GROUP_ROW, required: true },
          caps: { type: 'array', items: CAP_ROW, required: true },
          buckets: { type: 'array', items: BUCKET_ROW, required: true },
          manualReview: { type: 'array', items: REVIEW_ROW, required: true },
        },
      },
      render: (_args, value) => {
        const counted = value.hits.filter(hit => hit.verdict === 'counted').length
        return [{
          type: 'text',
          text: `machine score ${String(value.total)} from ${String(counted)} counted hit(s) of ${String(value.hits.length)}; `
            + `${String(value.unverifiedEvidenceCount)} evidence row(s) still unverified`,
        }]
      },
    },
    async execute(args) {
      const invalid = boardArgsError(args.engagementId)
      if (invalid !== undefined) throw new SecurityScoreError(invalid, 'SECURITY_SCORE_INVALID_ARGS')
      const board = await ctx.securityScore.board(args.engagementId)
      return {
        total: board.total,
        unverifiedEvidenceCount: board.unverifiedEvidenceCount,
        hits: board.hits.map(hit => ({ ...hit, evIds: [...hit.evIds], multiplierReasons: [...hit.multiplierReasons] })),
        byRule: board.byRule.map(rule => ({ ...rule })),
        byGroup: board.byGroup.map(group => ({ ...group })),
        caps: board.caps.map(cap => ({ ...cap })),
        buckets: board.buckets.map(bucket => ({ ...bucket, hitIds: [...bucket.hitIds] })),
        manualReview: board.manualReview.map(item => ({ ...item })),
      }
    },
  })
}
