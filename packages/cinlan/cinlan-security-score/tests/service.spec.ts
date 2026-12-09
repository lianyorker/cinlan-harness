/**
 * The score service over a real Cordis tree, the real ledger store, and a
 * scratch Harness home: the seeding of the factory points, the rules a hit must
 * pass, the evidence gate, the board with its revocation on recomputation, the
 * human score, and the bounds of a board.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import CinlanSecurityEvidence from '@cinlan/clh-cinlan-security-evidence'
import CinlanSecurityScore, { DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS } from '../src/index.ts'
import type { HumanStageWeight, OpsecDeductionRule, ScoreHitWrite, ScorePointOverride } from '../src/index.ts'

/** What one boot varies in the score configuration. */
interface ScoreConfig {
  readonly maxBoardHits?: number
  readonly maxBoardBytes?: number
  readonly scorePoints?: readonly ScorePointOverride[]
  readonly humanWeights?: readonly HumanStageWeight[]
  readonly opsecDeductions?: readonly OpsecDeductionRule[]
}

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** One Host whose Harness home is a scratch directory. */
async function harness(score: ScoreConfig = {}, maxPageSize = 200): Promise<{ ctx: Context; score: CinlanSecurityScore }> {
  const home = await mkdtemp(join(tmpdir(), 'clh-security-score-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize, maxBodyBytes: 262_144 })
  await ctx.plugin(CinlanSecurityEvidence, { maxFieldBytes: 65_536, maxSupportingEvIds: 50, redactPatterns: [] })
  await ctx.plugin(CinlanSecurityScore, {
    maxBoardHits: 5000,
    maxBoardBytes: 4_194_304,
    scorePoints: [...(score.scorePoints ?? [])],
    humanWeights: [...(score.humanWeights ?? DEFAULT_HUMAN_STAGE_WEIGHTS)],
    opsecDeductions: [...(score.opsecDeductions ?? DEFAULT_OPSEC_DEDUCTIONS)],
    ...score.maxBoardHits === undefined ? {} : { maxBoardHits: score.maxBoardHits },
    ...score.maxBoardBytes === undefined ? {} : { maxBoardBytes: score.maxBoardBytes },
  })
  const service = ctx.get('securityScore')
  if (service === undefined) throw new Error('the score service did not register')
  return { ctx, score: service }
}

/** One observed evidence row of an engagement: a claim the recorder's own check confirmed. */
async function observed(ctx: Context, engagementId: string, target: string, operation: string): Promise<string> {
  const claimed = await ctx.securityEvidence.recordEvidence({
    engagementId,
    target,
    operation,
    parameters: '-',
    result: operation + ' succeeded',
    confidence: 'claimed',
    source: 'tool-output',
  })
  const verified = await ctx.securityEvidence.verifyEvidence({
    evidenceId: claimed.record.id,
    target,
    verdict: 'confirm',
    verifiedResult: operation + ' confirmed',
  })
  return verified.observation?.id ?? ''
}

/** One hit against the server-host point, with every acceptance field answered. */
function serverHit(overrides: Partial<ScoreHitWrite> = {}): ScoreHitWrite {
  return {
    engagementId: 'lab',
    ruleCode: 'server-host',
    points: 10,
    target: '10.0.0.5',
    evIds: ['ev_1'],
    notes: 'a command ran on the host and its output came back',
    proof: 'the command output',
    replay: 'the web-shell request',
    script: 'id; uname -a; hostname',
    ...overrides,
  }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the score points', () => {
  it('seeds the factory points on first use and never overwrites a row a deployment edited', async () => {
    const { ctx, score } = await harness({}, 2)
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const seeded = await score.listScorePoints()
    expect(seeded).toHaveLength(25)
    expect(seeded.every(point => point.builtin && point.enabled)).toBe(true)

    const edited = await score.saveScorePoint({ ruleCode: 'server-host', cap: 1000 })
    expect(edited).toMatchObject({ ruleCode: 'server-host', cap: 1000, tiers: [10, 50], builtin: true })
    const added = await score.saveScorePoint({ ruleCode: 'custom', name: 'Custom', tiers: [5], cap: 50, dedupScope: 'target' })
    expect(added).toMatchObject({ builtin: false, enabled: true })

    // Seeding again leaves both the edited row and the added row alone.
    await ctx.securityStore.seedScorePoints((await score.listScorePoints()).map(rule => ({ ...rule, updatedAt: '2026-02-01T00:00:00.000Z' })))
    const again = await score.listScorePoints()
    expect(again.find(point => point.ruleCode === 'server-host')?.cap).toBe(1000)
    expect(again.find(point => point.ruleCode === 'custom')?.name).toBe('Custom')
    expect(again).toHaveLength(26)
  })

  it('applies a deployment entry over the stored row and refuses an unusable definition', async () => {
    const { score } = await harness({ scorePoints: [{ ruleCode: 'netdev', enabled: false }] })
    expect((await score.listScorePoints()).find(point => point.ruleCode === 'netdev')?.enabled).toBe(false)
    await expect(score.saveScorePoint({ ruleCode: 'broken' })).rejects.toMatchObject({ code: 'SECURITY_SCORE_CONFIG_INVALID' })
  })

  it('fails the load of a configuration the rules reject', () => {
    const base = {
      maxBoardHits: 10,
      maxBoardBytes: 10,
      scorePoints: [],
      humanWeights: [...DEFAULT_HUMAN_STAGE_WEIGHTS],
      opsecDeductions: [...DEFAULT_OPSEC_DEDUCTIONS],
    }
    expect(() => new CinlanSecurityScore(new Context(), { ...base, scorePoints: [{ ruleCode: 'x' }] }))
      .toThrow(/name, tiers, cap, and dedup scope/)
    expect(() => new CinlanSecurityScore(new Context(), { ...base, humanWeights: [{ stage: 'r', max: 20 }] }))
      .toThrow(/exactly one weight per stage/)
    expect(() => new CinlanSecurityScore(new Context(), { ...base, opsecDeductions: [{ code: 'a', points: -1, description: 'x' }] }))
      .toThrow(/unique non-empty code/)
  })
})

describe('recording a score hit', () => {
  it('records a hit whose evidence holds an observed row, and refuses one that does not', async () => {
    const { ctx, score } = await harness()
    const store = ctx.securityStore
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    await store.createEngagement({ id: 'other', name: 'Other', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const good = await observed(ctx, 'lab', '10.0.0.5', 'shell')
    const claimed = await ctx.securityEvidence.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'report', parameters: '-', result: 'a subagent says so',
      confidence: 'claimed', source: 'subagent-report',
    })
    const foreign = await observed(ctx, 'other', '10.0.0.5', 'other-shell')

    const written = await score.recordScoreHit(serverHit({ evIds: [good] }))
    expect(written).toMatchObject({ ruleCode: 'server-host', points: 10, quantity: 1, status: 'active', evIds: [good] })

    for (const [evIds, reason] of [
      [[claimed.record.id], /unverified or was contradicted/],
      [[good, claimed.record.id, claimed.record.id].slice(1), /unverified or was contradicted/],
      [[foreign], /may only cite evidence of its own engagement/],
      [['ev_missing'], /is not in the ledger/],
    ] as const) {
      await expect(score.recordScoreHit(serverHit({ evIds: [...evIds] })))
        .rejects.toMatchObject({ code: 'SECURITY_STORE_SCORE_HIT_INVALID' })
      await expect(score.recordScoreHit(serverHit({ evIds: [...evIds] }))).rejects.toThrow(reason)
    }
    await expect(score.recordScoreHit(serverHit({ evIds: [] }))).rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    expect((await store.listScoreHits('lab')).items).toHaveLength(1)
  })

  it('refuses an unknown rule, a disabled rule, a value that is not a tier, an unusable quantity, and a target that is not a bare host', async () => {
    const { ctx, score } = await harness({ scorePoints: [{ ruleCode: 'netdev', enabled: false }] })
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')

    await expect(score.recordScoreHit(serverHit({ ruleCode: 'no-such-rule', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_RULE_UNKNOWN' })
    await expect(score.recordScoreHit(serverHit({ ruleCode: 'netdev', points: 200, evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_RULE_DISABLED' })
    await expect(score.recordScoreHit(serverHit({ points: 25, evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_TIER_UNKNOWN' })
    await expect(score.recordScoreHit(serverHit({ quantity: 0, evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ quantity: 1.5, evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ target: 'https://10.0.0.5/', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ ruleCode: '   ', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ engagementId: '', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ dataScale: 'huge', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
    await expect(score.recordScoreHit(serverHit({ engagementId: 'ghost', evIds: [evidence] })))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
  })

  it('refuses a hit that leaves one of the acceptance fields its point requires unanswered, and names it', async () => {
    const { ctx, score } = await harness()
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')

    for (const [field, overrides] of [
      ['need', { notes: '   ' }],
      ['proof', { proof: '   ' }],
      ['replay', { replay: '   ' }],
      ['script', { script: '   ' }],
    ] as const) {
      const refused = score.recordScoreHit(serverHit({ evIds: [evidence], ...overrides }))
      await expect(refused).rejects.toMatchObject({ code: 'SECURITY_SCORE_CONFIRM_MISSING' })
      await expect(refused).rejects.toThrow(new RegExp('"' + field + '"'))
    }
    // A point whose wording lists no script does not ask for one.
    const written = await score.recordScoreHit(serverHit({
      ruleCode: 'secdev', points: 200, script: '   ', evIds: [evidence], serviceKey: '10.0.0.5:443',
    }))
    expect(written.ruleCode).toBe('secdev')
  })
})

describe('the board', () => {
  it('counts, deduplicates, caps, and reports what it left out', async () => {
    const { ctx, score } = await harness()
    const store = ctx.securityStore
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')
    await ctx.securityEvidence.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'rumour', parameters: '-', result: 'someone said so',
      confidence: 'claimed', source: 'subagent-report',
    })

    // The deployment lowers the cap of the point, so the second administrator hit no longer fits.
    await score.saveScorePoint({ ruleCode: 'server-host', cap: 60 })
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 10, serviceKey: '10.0.0.5:22' }))
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 50, serviceKey: '10.0.0.5:22' }))
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 50, target: '10.0.0.6', serviceKey: '10.0.0.6:22' }))
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 10, target: '10.0.0.7', serviceKey: '10.0.0.7:22' }))
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 50, target: '10.0.0.8', selfCreated: true }))

    const board = await score.board('lab')
    const byHit = new Map(board.hits.map(hit => [hit.target + ':' + String(hit.points), hit]))
    expect(board.total).toBe(60)
    const verdicts = new Map([...byHit].map(([key, hit]) => [key, hit.verdict]))
    expect(verdicts.get('10.0.0.5:10')).toBe('capped-dedup')
    expect(verdicts.get('10.0.0.7:10')).toBe('counted')
    expect(verdicts.get('10.0.0.8:50')).toBe('self-created')
    // The two administrator hits tie on points, so the smaller id counts and the cap refuses the other.
    expect([verdicts.get('10.0.0.5:50'), verdicts.get('10.0.0.6:50')].sort()).toEqual(['capped-cap', 'counted'])
    expect(byHit.get('10.0.0.5:10')?.cappedBy).toBe(byHit.get('10.0.0.5:50')?.id)
    expect(board.caps).toEqual([{ ruleCode: 'server-host', cap: 60, used: 60, cappedHits: 1 }])
    expect(board.buckets).toHaveLength(1)
    // The claim the confirmation upgraded keeps its own claimed row, so two rows are still unverified.
    expect(board.unverifiedEvidenceCount).toBe(2)
    expect(board.byRule.find(rule => rule.ruleCode === 'server-host')).toMatchObject({ countedHits: 2, points: 60, cappedHits: 2 })
    expect(board.byGroup.find(group => group.groupName === 'GENERAL')?.points).toBe(60)
    expect(board.manualReview).toEqual([])
  })

  it('revokes a hit whose evidence was contradicted, on the recomputation, and keeps it revoked', async () => {
    const { ctx, score } = await harness()
    const store = ctx.securityStore
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')
    await score.recordScoreHit(serverHit({ evIds: [evidence] }))
    expect((await score.board('lab')).total).toBe(10)

    await ctx.securityEvidence.verifyEvidence({ evidenceId: evidence, target: '10.0.0.5', verdict: 'contradict', verifiedResult: 'the port was closed' })
    const board = await score.board('lab')
    expect(board.total).toBe(0)
    expect(board.hits[0]?.verdict).toBe('revoked')
    expect((await store.listScoreHits('lab', { status: 'revoked' })).items).toHaveLength(1)
    expect((await score.board('lab')).hits[0]?.verdict).toBe('revoked')
  })

  it('refuses an unknown engagement and an unusable request', async () => {
    const { score } = await harness()
    await expect(score.board('ghost')).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    await expect(score.board('')).rejects.toMatchObject({ code: 'SECURITY_SCORE_INVALID_ARGS' })
  })

  it('refuses a board that is larger than the configured bounds instead of cutting it', async () => {
    const { ctx, score } = await harness({ maxBoardHits: 1 })
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')
    await score.recordScoreHit(serverHit({ evIds: [evidence], target: '10.0.0.5' }))
    await score.recordScoreHit(serverHit({ evIds: [evidence], target: '10.0.0.6' }))
    await expect(score.board('lab')).rejects.toMatchObject({ code: 'SECURITY_SCORE_BOARD_TOO_LARGE' })

    const tight = await harness({ maxBoardBytes: 10 })
    await tight.ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const other = await observed(tight.ctx, 'lab', '10.0.0.5', 'shell')
    await tight.score.recordScoreHit(serverHit({ evIds: [other] }))
    await expect(tight.score.board('lab')).rejects.toMatchObject({ code: 'SECURITY_SCORE_BOARD_TOO_LARGE' })
    await expect(tight.score.board('lab')).rejects.toThrow(/bytes of JSON/)
  })
})

describe('the human score', () => {
  it('records the operator\'s score with its grade and leaves the machine score alone', async () => {
    const { ctx, score } = await harness()
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(ctx, 'lab', '10.0.0.5', 'shell')
    await score.recordScoreHit(serverHit({ evIds: [evidence], points: 50 }))
    const before = await score.board('lab')

    const human = await score.recordHumanScore('lab', { r: 20, s: 25, e: 30, p: 15, o: 10, opsecDeductions: ['channel-mixed'], notes: 'one channel switch' })
    expect(human).toMatchObject({ engagementId: 'lab', total: 90, grade: 'pass', opsec: [{ code: 'channel-mixed', points: 10 }], notes: 'one channel switch' })
    expect(await score.getHumanScore('lab')).toEqual(human)

    const after = await score.board('lab')
    expect(after.total).toBe(before.total)
    expect(JSON.stringify(after)).not.toContain('channel-mixed')
    expect(await score.getHumanScore('ghost')).toBeUndefined()
  })

  it('refuses a stage score outside its weight and a violation it does not know', async () => {
    const { ctx, score } = await harness()
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    for (const [input, reason] of [
      [{ r: 21, s: 0, e: 0, p: 0, o: 0, opsecDeductions: [] }, /between 0 and 20/],
      [{ r: 0, s: 0, e: -1, p: 0, o: 0, opsecDeductions: [] }, /between 0 and 30/],
      [{ r: 0, s: 0, e: 0, p: 0, o: 1.5, opsecDeductions: [] }, /between 0 and 10/],
      [{ r: 0, s: 0, e: 0, p: 0, o: 0, opsecDeductions: ['nonsense'] }, /not a violation this deployment recognizes/],
    ] as const) {
      await expect(score.recordHumanScore('lab', input)).rejects.toMatchObject({ code: 'SECURITY_SCORE_HUMAN_INVALID' })
      await expect(score.recordHumanScore('lab', input)).rejects.toThrow(reason)
    }
    await expect(score.recordHumanScore('', { r: 0, s: 0, e: 0, p: 0, o: 0, opsecDeductions: [] }))
      .rejects.toMatchObject({ code: 'SECURITY_SCORE_HUMAN_INVALID' })
  })
})
