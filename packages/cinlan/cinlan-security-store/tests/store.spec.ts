/**
 * The security ledger store over a real Cordis tree and a scratch Harness
 * home: the database file, the schema refusals and upgrade path, the
 * engagement-exists rule, the asset upsert, the bounded listings and their
 * cursors, the one-time import of the engagement files, and the disposer that
 * closes the connection.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import { brandString } from '@cinlan/clh-brand'
import CinlanSecurityStore from '../src/index.ts'
import { openDatabase } from '../src/database.ts'
import { encodeCursor } from '../src/cursor.ts'
import type { LedgerCursor, PageOptions } from '../src/types.ts'
import { SecurityStoreError } from '../src/errors.ts'
import { APPLICATION_ID, prepareSchema, SCHEMA_VERSION, TABLES, type MigrationStep } from '../src/schema.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** One Host whose Harness home is a scratch directory. */
async function harness(
  config: { maxPageSize?: number; maxBodyBytes?: number } = {},
  existing?: string,
): Promise<{ home: string; ctx: Context; service: CinlanSecurityStore }> {
  const home = existing ?? await mkdtemp(join(tmpdir(), 'clh-security-store-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize: 200, maxBodyBytes: 262_144, ...config })
  const service = ctx.get('securityStore')
  if (service === undefined) throw new Error('the service did not register')
  return { home, ctx, service }
}

/** Write one engagement record of the first milestone's file layout. */
async function engagementFile(home: string, id: string, record: unknown): Promise<void> {
  const directory = join(home, 'security', 'engagements', id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'engagement.json'), typeof record === 'string' ? record : JSON.stringify(record))
}

/** The code one failure carries. */
function codeOf(error: unknown): string | undefined {
  return error instanceof SecurityStoreError ? error.code : undefined
}

/** One observed evidence row of one engagement. */
async function observed(service: CinlanSecurityStore, operation: string, engagementId = 'lab'): Promise<string> {
  const written = await service.recordEvidence({
    engagementId,
    target: '10.0.0.5',
    operation,
    parameters: '-',
    result: operation + ' succeeded',
    confidence: 'observed',
    source: 'tool-output',
    verifiedResult: operation + ' confirmed',
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  return written.record.id
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('securityStore', () => {
  it('creates the ledger database and lists nothing before the first engagement', async () => {
    const { home, service } = await harness()
    expect(await service.listEngagements()).toEqual({ items: [] })
    expect(existsSync(join(home, 'security', 'ledger.db'))).toBe(true)
  })

  it('creates an engagement once and refuses the same id again', async () => {
    const { service } = await harness()
    const created = await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', scope: 'lab', createdAt: '2026-01-01T00:00:00.000Z' })
    expect(created).toEqual({
      id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', scope: 'lab',
    })
    await expect(service.createEngagement({ id: 'lab', name: 'Other', status: 'active', createdAt: '2026-01-02T00:00:00.000Z' }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_EXISTS' })
    expect(await service.getEngagement('missing')).toBeUndefined()
  })

  it('refuses every write and scoped read of an engagement the ledger does not hold', async () => {
    const { service } = await harness()
    await expect(service.recordAsset({ engagementId: 'ghost', target: '10.0.0.5', kind: 'host', seenAt: '2026-01-01T00:00:00.000Z' }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    await expect(service.recordFinding({
      engagementId: 'ghost', target: '10.0.0.5', title: 'Open port', severity: 'low', action: 'scan', createdAt: '2026-01-01T00:00:00.000Z',
    })).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    await expect(service.listAssets('ghost')).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    await expect(service.listFindings('ghost')).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
  })

  it('merges a repeated asset recording and keeps its first-seen instant', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const first = await service.recordAsset({
      engagementId: 'lab', target: '10.0.0.5', kind: 'host', ports: ['443/tcp'], fingerprint: 'nginx', seenAt: '2026-01-01T00:00:00.000Z',
    })
    const second = await service.recordAsset({
      engagementId: 'lab', target: '10.0.0.5', kind: 'host', ports: ['80/tcp', '443/tcp'], status: 'confirmed', seenAt: '2026-01-02T00:00:00.000Z',
    })
    expect(second.id).toBe(first.id)
    expect(second.firstSeen).toBe('2026-01-01T00:00:00.000Z')
    expect(second.lastSeen).toBe('2026-01-02T00:00:00.000Z')
    expect(second.ports).toEqual(['443/tcp', '80/tcp'])
    expect(second.fingerprint).toBe('nginx')
    expect(second.status).toBe('confirmed')
    expect((await service.listAssets('lab')).items).toEqual([second])
  })

  it('bounds a listing, continues it with a cursor, and refuses a cursor it did not issue', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    for (const target of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      await service.recordAsset({ engagementId: 'lab', target, kind: 'host', seenAt: '2026-01-01T00:00:00.000Z' })
    }

    // A limit that covers the whole listing answers one page without a cursor.
    const exact = await service.listAssets('lab', { limit: 3 })
    expect(exact.items.map(asset => asset.target)).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.3'])
    expect(exact.nextCursor).toBeUndefined()

    // One row more than the limit asks for answers a cursor that continues the listing.
    const first = await service.listAssets('lab', { limit: 2 })
    expect(first.items.map(asset => asset.target)).toEqual(['10.0.0.1', '10.0.0.2'])
    const cursor = first.nextCursor
    expect(cursor).toBeDefined()
    const next = await service.listAssets('lab', { limit: 2, ...cursor === undefined ? {} : { cursor } })
    expect(next.items.map(asset => asset.target)).toEqual(['10.0.0.3'])
    expect(next.nextCursor).toBeUndefined()

    await expect(service.listAssets('lab', { cursor: brandString<LedgerCursor>('not-a-cursor') }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })
    await expect(service.listFindings('lab', { ...cursor === undefined ? {} : { cursor } })).rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })
    await expect(service.listAssets('lab', { limit: 0 })).rejects.toMatchObject({ code: 'SECURITY_STORE_INVALID' })

    // The configured page size caps a request that asks for more.
    const { service: capped } = await harness({ maxPageSize: 2 }, (await harness()).home)
    await capped.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    for (const target of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      await capped.recordAsset({ engagementId: 'lab', target, kind: 'host', seenAt: '2026-01-01T00:00:00.000Z' })
    }
    const page = await capped.listAssets('lab', { limit: 50 })
    expect(page.items.map(asset => asset.target)).toEqual(['10.0.0.1', '10.0.0.2'])
    expect(page.nextCursor).toBeDefined()
  })

  it('lists findings newest first', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const older = await service.recordFinding({
      engagementId: 'lab', target: '10.0.0.5', title: 'Old', severity: 'low', action: 'scan', evidenceRefs: ['e-1'], createdAt: '2026-01-01T00:00:00.000Z',
    })
    const newer = await service.recordFinding({
      engagementId: 'lab', target: '10.0.0.5', title: 'New', severity: 'high', action: 'scan', createdAt: '2026-01-02T00:00:00.000Z',
    })
    expect(older.evidenceRefs).toEqual(['e-1'])
    expect((await service.listFindings('lab')).items.map(finding => finding.id)).toEqual([newer.id, older.id])
  })

  it('imports the engagement files once, skips a damaged record, and keeps the table authoritative', async () => {
    const { home, service } = await harness()
    await engagementFile(home, 'one', { id: 'one', name: 'One', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    await engagementFile(home, 'two', { id: 'two', name: 'Two', status: 'closed', createdAt: '2026-02-01T00:00:00.000Z' })
    await engagementFile(home, 'broken', '{ not json')
    await mkdir(join(home, 'security', 'engagements', 'bare'))

    const listed = await service.listEngagements()
    expect(listed.items.map(engagement => engagement.id)).toEqual(['two', 'one'])

    // A file that changes after the import never overwrites the row the table already holds.
    await engagementFile(home, 'one', { id: 'one', name: 'Renamed', status: 'closed', createdAt: '2026-03-01T00:00:00.000Z' })
    const reopened = await harness({}, home)
    const again = await reopened.service.listEngagements()
    expect(again.items.map(engagement => [engagement.id, engagement.name, engagement.status])).toEqual([
      ['two', 'Two', 'closed'],
      ['one', 'One', 'active'],
    ])
  })

  it('closes the database when the mounting fiber unloads', async () => {
    const { ctx, service } = await harness()
    await service.listEngagements()
    await ctx.fiber.dispose()
    await expect(service.listEngagements()).rejects.toMatchObject({ code: 'SECURITY_STORE_CLOSED' })
  })
})

describe('evidence ledger', () => {
  /** One claim of the lab engagement, as a subagent reported it. */
  function claim(overrides: Record<string, unknown> = {}): Parameters<CinlanSecurityStore['recordEvidence']>[0] {
    return {
      engagementId: 'lab',
      target: '10.0.0.5',
      operation: 'port_scan',
      parameters: '-p 22',
      result: '22/tcp open ssh',
      confidence: 'claimed',
      source: 'subagent-report',
      createdAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }
  }

  it('records evidence once per content, enforces its invariants, and proves integrity on every read', async () => {
    const { home, service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })

    const first = await service.recordEvidence(claim())
    expect(first.duplicate).toBe(false)
    expect(first.record.id).toMatch(/^ev_[0-9a-f]{64}$/)
    const again = await service.recordEvidence(claim({ createdAt: '2026-01-02T00:00:00.000Z' }))
    expect(again).toEqual({ record: first.record, duplicate: true })
    expect((await service.listEvidence('lab')).items).toHaveLength(1)

    // The supporting ids do not hash in the order they are passed.
    const support = await service.recordEvidence(claim({ operation: 'banner', supportingEvIds: [first.record.id] }))
    const reversed = await service.recordEvidence(claim({ operation: 'banner', supportingEvIds: [first.record.id], createdAt: '2026-01-03T00:00:00.000Z' }))
    expect(reversed.record.id).toBe(support.record.id)

    for (const [overrides, code] of [
      [{ operation: 'a', confidence: 'observed' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ operation: 'b', confidence: 'observed', source: 'subagent-report', verifiedResult: 'checked' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ operation: 'c', supportingEvIds: ['ev_missing'] }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ engagementId: 'ghost' }, 'SECURITY_STORE_ENGAGEMENT_UNKNOWN'],
      [{ target: '10.0.0.6' }, 'SECURITY_STORE_EVIDENCE_CONFLICT'],
    ] as const) {
      await expect(service.recordEvidence(claim(overrides))).rejects.toMatchObject({ code })
    }
    const observed = await service.recordEvidence(claim({ operation: 'curl', confidence: 'observed', source: 'tool-output', verifiedResult: 'HTTP 200' }))
    expect(observed.record.confidence).toBe('observed')

    // A row whose content changed outside the Harness is reported, never returned.
    const handle = await openDatabase(join(home, 'security', 'ledger.db'), 5000)
    handle.exec(`UPDATE evidence SET result = 'tampered' WHERE id = '${first.record.id}'`)
    handle.close()
    await expect(service.getEvidence(first.record.id)).rejects.toMatchObject({ code: 'SECURITY_STORE_EVIDENCE_INTEGRITY' })
    await expect(service.listEvidence('lab')).rejects.toMatchObject({ code: 'SECURITY_STORE_EVIDENCE_INTEGRITY' })
  })

  it('upgrades a claim through a confirmation, overturns a row, and refuses the verdicts that mean nothing', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const reported = await service.recordEvidence(claim())
    const at = '2026-01-02T00:00:00.000Z'

    const confirmed = await service.verifyEvidence({ evidenceId: reported.record.id, target: '10.0.0.5', verdict: 'confirm', verifiedResult: 'uid=0(root)', grantId: 'g-1', at })
    expect(confirmed.record.verifiedResult).toBe('uid=0(root)')
    expect(confirmed.observation?.confidence).toBe('observed')
    expect(confirmed.observation?.source).toBe('tool-output')
    expect(confirmed.observation?.supportingEvIds).toEqual([reported.record.id])
    expect(confirmed.observation?.grantId).toBe('g-1')
    expect(confirmed.verification).toMatchObject({ evidenceId: reported.record.id, verdict: 'confirm', verifiedResult: 'uid=0(root)', createdAt: at })

    for (const [input, code] of [
      [{ evidenceId: reported.record.id, target: '10.0.0.5', verdict: 'confirm', verifiedResult: 'again' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ evidenceId: confirmed.observation?.id ?? '', target: '10.0.0.5', verdict: 'confirm', verifiedResult: 'again' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ evidenceId: reported.record.id, target: '10.0.0.9', verdict: 'contradict', verifiedResult: 'x' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ evidenceId: reported.record.id, target: '10.0.0.5', verdict: 'contradict', verifiedResult: '  ' }, 'SECURITY_STORE_EVIDENCE_INVALID'],
      [{ evidenceId: 'ev_missing', target: '10.0.0.5', verdict: 'confirm', verifiedResult: 'x' }, 'SECURITY_STORE_EVIDENCE_UNKNOWN'],
    ] as const) {
      await expect(service.verifyEvidence({ ...input, at })).rejects.toMatchObject({ code })
    }

    const overturned = await service.verifyEvidence({ evidenceId: confirmed.observation?.id ?? '', target: '10.0.0.5', verdict: 'contradict', verifiedResult: 'connection refused', at })
    expect(overturned.record.status).toBe('contradicted')
    expect(overturned.record.verifiedResult).toBe('connection refused')
    expect(overturned.observation).toBeUndefined()
    expect((await service.listEvidence('lab', { status: 'contradicted' })).items.map(row => row.id)).toEqual([overturned.record.id])
    await expect(service.verifyEvidence({ evidenceId: overturned.record.id, target: '10.0.0.5', verdict: 'confirm', verifiedResult: 'x', at }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_EVIDENCE_INVALID' })
  })

  it('names a residual unknown by its normalized question, bounds its listing, and refuses to reopen a closed one', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const at = '2026-01-01T00:00:00.000Z'

    const first = await service.recordResidualUnknown({ engagementId: 'lab', question: 'a  b', domain: 'web', severity: 'high', createdAt: at })
    const spaced = await service.recordResidualUnknown({ engagementId: 'lab', question: '  a b ', domain: 'web', createdAt: '2026-01-02T00:00:00.000Z' })
    expect(spaced).toEqual({ record: first.record, duplicate: true })
    expect(first.record).toMatchObject({ question: 'a  b', status: 'open', severity: 'high' })
    await expect(service.recordResidualUnknown({ engagementId: 'lab', question: '   ', domain: 'web', createdAt: at })).rejects.toMatchObject({ code: 'SECURITY_STORE_RESIDUAL_INVALID' })
    await expect(service.recordResidualUnknown({ engagementId: 'ghost', question: 'q', domain: 'web', createdAt: at })).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })

    for (const question of ['q1', 'q2', 'q3']) {
      await service.recordResidualUnknown({ engagementId: 'lab', question, domain: 'web', createdAt: at })
    }
    const page = await service.listResidualUnknowns('lab', { limit: 2 })
    expect(page.items).toHaveLength(2)
    const cursor = page.nextCursor
    expect(cursor).toBeDefined()
    const next = await service.listResidualUnknowns('lab', { limit: 2, ...cursor === undefined ? {} : { cursor } })
    expect(next.items).toHaveLength(2)
    expect(next.nextCursor).toBeUndefined()
    // A cursor of one listing never continues another.
    await expect(service.listResidualUnknowns('lab', { limit: 2, status: 'open', ...cursor === undefined ? {} : { cursor } }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })
    await expect(service.listEvidence('lab', { ...cursor === undefined ? {} : { cursor } })).rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })

    expect((await service.updateResidualUnknown({ unkId: first.record.unkId, status: 'investigating', updatedAt: at })).status).toBe('investigating')
    expect(await service.updateResidualUnknown({ unkId: first.record.unkId, status: 'resolved', recommendedProbe: 'curl -I', updatedAt: at }))
      .toMatchObject({ status: 'resolved', recommendedProbe: 'curl -I' })
    await expect(service.updateResidualUnknown({ unkId: first.record.unkId, status: 'open', updatedAt: at })).rejects.toMatchObject({ code: 'SECURITY_STORE_RESIDUAL_INVALID' })
    await expect(service.updateResidualUnknown({ unkId: 'missing', status: 'open', updatedAt: at })).rejects.toMatchObject({ code: 'SECURITY_STORE_RESIDUAL_UNKNOWN' })
  })
})

describe('score ledger', () => {
  /** One score-point definition the ledger seeds. */
  function point(overrides: Partial<Parameters<CinlanSecurityStore['saveScorePoint']>[0]> = {}): Parameters<CinlanSecurityStore['saveScorePoint']>[0] {
    return {
      ruleCode: 'server-host',
      name: 'Server host access',
      groupName: 'GENERAL',
      tiers: [10, 50],
      cap: 600,
      dedupScope: 'system',
      confirm: { need: 'ran a command', proof: 'the output', replay: 'the request', script: 'id' },
      enabled: true,
      builtin: true,
      updatedAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }
  }

  /** One hit against the lab engagement. */
  function hit(overrides: Partial<Parameters<CinlanSecurityStore['recordScoreHit']>[0]> = {}): Parameters<CinlanSecurityStore['recordScoreHit']>[0] {
    return {
      engagementId: 'lab',
      ruleCode: 'server-host',
      points: 10,
      quantity: 1,
      target: '10.0.0.5',
      ipv6: false,
      selfCreated: false,
      evIds: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }
  }

  it('seeds a score point once and never overwrites a row the ledger already holds', async () => {
    const { service } = await harness()
    expect(await service.seedScorePoints([point()])).toBe(1)
    expect(await service.seedScorePoints([point(), point({ ruleCode: 'netdev', name: 'Network', dedupScope: 'service' })])).toBe(1)

    // A row a deployment edited survives a later seeding with the factory values.
    await service.saveScorePoint(point({ cap: 1000, updatedAt: '2026-02-01T00:00:00.000Z' }))
    expect(await service.seedScorePoints([point()])).toBe(0)
    const page = await service.listScorePoints()
    expect(page.items.map(row => [row.ruleCode, row.cap, row.builtin, row.tiers, row.dedupScope])).toEqual([
      ['netdev', 600, true, [10, 50], 'service'],
      ['server-host', 1000, true, [10, 50], 'system'],
    ])
    expect(page.items[1]?.confirm).toEqual({ need: 'ran a command', proof: 'the output', replay: 'the request', script: 'id' })

    for (const [overrides, code] of [
      [{ ruleCode: '' }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ name: ' ' }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ tiers: [] }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ tiers: [1.5] }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ cap: -1 }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ dedupScope: 'host' as never }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
      [{ confirm: { need: 'x' } as never }, 'SECURITY_STORE_SCORE_POINT_INVALID'],
    ] as const) {
      await expect(service.saveScorePoint(point(overrides))).rejects.toMatchObject({ code })
    }
  })

  it('records a hit only when one cited evidence is observed and active', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    await service.createEngagement({ id: 'other', name: 'Other', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const good = await observed(service, 'shell')
    const claimed = await service.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'rumour', parameters: '-', result: 'someone said so',
      confidence: 'claimed', source: 'subagent-report', createdAt: '2026-01-01T00:00:00.000Z',
    })
    const foreign = await observed(service, 'other-shell', 'other')

    const written = await service.recordScoreHit(hit({ evIds: [good], serviceKey: '10.0.0.5:22', systemName: 'web', proof: 'p', grantId: 'g-1' }))
    expect(written).toMatchObject({
      ruleCode: 'server-host', points: 10, quantity: 1, status: 'active', evIds: [good], ipv6: false, selfCreated: false,
      serviceKey: '10.0.0.5:22', systemName: 'web', proof: 'p', grantId: 'g-1',
    })

    for (const [overrides, reason] of [
      [{ evIds: [] }, /without evidence/],
      [{ evIds: [claimed.record.id] }, /unverified or was contradicted/],
      [{ evIds: [foreign] }, /own engagement/],
      [{ evIds: ['ev_missing'] }, /not in the ledger/],
      [{ points: 0 }, /positive whole number/],
      [{ quantity: 0 }, /at least one unit/],
      [{ ruleCode: ' ' }, /rule code/],
    ] as const) {
      const refusal = service.recordScoreHit(hit({ evIds: [good], ...overrides }))
      await expect(refusal).rejects.toMatchObject({ code: 'SECURITY_STORE_SCORE_HIT_INVALID' })
      await expect(refusal).rejects.toThrow(reason)
    }
    await expect(service.recordScoreHit(hit({ engagementId: 'ghost', evIds: [good] })))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
    expect((await service.listScoreHits('lab')).items).toHaveLength(1)
  })

  it('bounds the hit listing, continues it with a cursor, and revokes a hit', async () => {
    const { service } = await harness({ maxPageSize: 2 })
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const evidence = await observed(service, 'shell')
    for (const target of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
      await service.recordScoreHit(hit({ evIds: [evidence], target, createdAt: '2026-01-0' + target.slice(-1) + 'T00:00:00.000Z' }))
    }
    const first = await service.listScoreHits('lab')
    expect(first.items.map(row => row.target)).toEqual(['10.0.0.1', '10.0.0.2'])
    const cursor = first.nextCursor
    expect(cursor).toBeDefined()
    const second = await service.listScoreHits('lab', { ...cursor === undefined ? {} : { cursor } })
    expect(second.items.map(row => row.target)).toEqual(['10.0.0.3'])
    expect(second.nextCursor).toBeUndefined()
    await expect(service.listScoreHits('lab', { ...cursor === undefined ? {} : { cursor }, status: 'active' }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })
    await expect(service.listScorePoints({ ...cursor === undefined ? {} : { cursor } }))
      .rejects.toMatchObject({ code: 'SECURITY_STORE_CURSOR_INVALID' })
    await expect(service.listScoreHits('lab', { limit: 0 })).rejects.toMatchObject({ code: 'SECURITY_STORE_INVALID' })

    const [revoked] = first.items
    expect(await service.revokeScoreHits('lab', [revoked?.id ?? ''], '2026-02-01T00:00:00.000Z')).toBe(1)
    expect(await service.revokeScoreHits('lab', [revoked?.id ?? ''], '2026-02-02T00:00:00.000Z')).toBe(0)
    expect((await service.listScoreHits('lab', { status: 'revoked' })).items.map(row => row.id)).toEqual([revoked?.id])
    expect((await service.listScoreHits('lab', { status: 'active' })).items).toHaveLength(2)
  })

  it('keeps the human score in its own table and refuses an unusable one', async () => {
    const { service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    expect(await service.getHumanScore('lab')).toBeUndefined()
    const recorded = await service.recordHumanScore({
      engagementId: 'lab', r: 20, s: 25, e: 30, p: 15, o: 10, opsec: [{ code: 'channel-mixed', points: 10 }],
      total: 90, notes: 'one switch', recordedAt: '2026-01-01T00:00:00.000Z',
    })
    expect(recorded).toEqual({
      engagementId: 'lab', r: 20, s: 25, e: 30, p: 15, o: 10, opsec: [{ code: 'channel-mixed', points: 10 }],
      total: 90, notes: 'one switch', recordedAt: '2026-01-01T00:00:00.000Z',
    })
    const replaced = await service.recordHumanScore({
      engagementId: 'lab', r: 0, s: 0, e: 0, p: 0, o: 0, opsec: [], total: -40, recordedAt: '2026-02-01T00:00:00.000Z',
    })
    expect(replaced).toMatchObject({ total: -40, opsec: [] })
    expect(replaced.notes).toBeUndefined()
    expect(await service.getHumanScore('lab')).toEqual(replaced)

    for (const overrides of [
      { r: 1.5 }, { total: 0.5 }, { opsec: [{ code: ' ', points: 1 }] }, { opsec: [{ code: 'x', points: -1 }] },
    ]) {
      await expect(service.recordHumanScore({
        engagementId: 'lab', r: 0, s: 0, e: 0, p: 0, o: 0, opsec: [], total: 0, recordedAt: '2026-03-01T00:00:00.000Z', ...overrides,
      })).rejects.toMatchObject({ code: 'SECURITY_STORE_HUMAN_SCORE_INVALID' })
    }
    await expect(service.recordHumanScore({
      engagementId: 'ghost', r: 0, s: 0, e: 0, p: 0, o: 0, opsec: [], total: 0, recordedAt: '2026-03-01T00:00:00.000Z',
    })).rejects.toMatchObject({ code: 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' })
  })
})

describe('poc ledger', () => {
  /** One POC record of the lab engagement. */
  function poc(overrides: Partial<Parameters<CinlanSecurityStore['recordPoc']>[0]> = {}): Parameters<CinlanSecurityStore['recordPoc']>[0] {
    return {
      engagementId: 'lab',
      title: 'SSH banner command injection',
      body: 'send a crafted banner to the ssh service and read the command output',
      kind: 'exp',
      fingerprint: 'openssh 8.2 banner',
      tags: ['ssh', 'rce'],
      createdAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }
  }

  it('binds a record to its fingerprint, lists that binding before a text match, and keeps the index in step', async () => {
    const { home, service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const bound = await service.recordPoc(poc())
    const textOnly = await service.recordPoc(poc({
      title: 'Banner parser notes', body: 'the ssh banner is parsed by a shell', fingerprint: 'openssh 8.9 banner',
      kind: 'poc', createdAt: '2026-01-02T00:00:00.000Z',
    }))
    const reusable = await service.recordPoc({
      title: 'Generic banner probe', body: 'probe the banner of any ssh service', kind: 'template',
      fingerprint: 'openssh 8.2 banner', createdAt: '2026-01-03T00:00:00.000Z',
    })
    expect(reusable.engagementId).toBeUndefined()

    // The fingerprint binding wins: its hits come before the full-text hit that also matches the query.
    const hits = await service.searchPocs({ fingerprint: 'openssh 8.2 banner', query: 'banner' })
    expect(hits.map(hit => [hit.record.id, hit.match])).toEqual([
      [reusable.id, 'fingerprint'], [bound.id, 'fingerprint'], [textOnly.id, 'text'],
    ])
    expect((await service.searchPocs({ query: 'shell' })).map(hit => hit.record.id)).toEqual([textOnly.id])
    expect((await service.searchPocs({})).map(hit => [hit.record.id, hit.match])).toEqual([
      [reusable.id, 'recent'], [textOnly.id, 'recent'], [bound.id, 'recent'],
    ])

    // The index row count equals the table row count, so the two cannot drift apart.
    const handle = await openDatabase(join(home, 'security', 'ledger.db'), 5000)
    expect(handle.prepare('SELECT COUNT(*) AS total FROM poc').get()).toEqual({ total: 3 })
    expect(handle.prepare('SELECT COUNT(*) AS total FROM poc_fts').get()).toEqual({ total: 3 })
    handle.close()
  })

  it('bounds the body, the kind, and the number of hits', async () => {
    const { service } = await harness({ maxBodyBytes: 64 })
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const stored = await service.recordPoc(poc({ body: 'x'.repeat(64) }))
    expect(stored.body).toHaveLength(64)

    for (const [overrides, code] of [
      [{ body: 'x'.repeat(65) }, 'SECURITY_STORE_POC_INVALID'],
      [{ body: '   ' }, 'SECURITY_STORE_POC_INVALID'],
      [{ title: ' ' }, 'SECURITY_STORE_POC_INVALID'],
      [{ fingerprint: ' ' }, 'SECURITY_STORE_POC_INVALID'],
      [{ fingerprint: 'f'.repeat(513) }, 'SECURITY_STORE_POC_INVALID'],
      [{ tags: [''] }, 'SECURITY_STORE_POC_INVALID'],
      [{ engagementId: 'ghost' }, 'SECURITY_STORE_ENGAGEMENT_UNKNOWN'],
    ] as const) {
      await expect(service.recordPoc(poc(overrides))).rejects.toMatchObject({ code })
    }
    await expect(service.searchPocs({ kind: 'nope' as never })).rejects.toMatchObject({ code: 'SECURITY_STORE_POC_INVALID' })
    await expect(service.listPocs({ kind: 'nope' as never })).rejects.toMatchObject({ code: 'SECURITY_STORE_POC_INVALID' })

    for (let index = 0; index < 3; index += 1) {
      await service.recordPoc(poc({ title: 'Record ' + String(index), body: 'banner ' + String(index), fingerprint: 'f' + String(index) }))
    }
    expect(await service.searchPocs({ limit: 2 })).toHaveLength(2)
    expect(await service.searchPocs({ query: 'banner', limit: 2 })).toHaveLength(2)
    expect((await service.searchPocs({ kind: 'exp' })).every(hit => hit.record.kind === 'exp')).toBe(true)
    expect((await service.listPocs({ kind: 'exp' })).items.every(row => row.kind === 'exp')).toBe(true)
    expect((await service.listPocs({ fingerprint: 'f1' })).items.map(row => row.title)).toEqual(['Record 1'])
  })

  it('records a use only when one cited evidence is observed and active', async () => {
    const { home, service } = await harness()
    await service.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    await service.createEngagement({ id: 'other', name: 'Other', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const record = await service.recordPoc(poc())
    const evidence = await observed(service, 'shell')
    const foreign = await observed(service, 'shell-other', 'other')
    const claimed = await service.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'banner', parameters: '-', result: 'banner seen',
      confidence: 'claimed', source: 'subagent-report', createdAt: '2026-01-01T00:00:00.000Z',
    })

    /** One backfill against the stored record. */
    const use = (overrides: Partial<Parameters<CinlanSecurityStore['recordPocUse']>[0]> = {}): Parameters<CinlanSecurityStore['recordPocUse']>[0] => ({
      pocId: record.id,
      engagementId: 'lab',
      target: '10.0.0.5',
      outcome: 'worked',
      evIds: [evidence],
      createdAt: '2026-01-02T00:00:00.000Z',
      ...overrides,
    })

    for (const [overrides, code] of [
      [{ evIds: [claimed.record.id] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ evIds: [] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ evIds: [foreign] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ evIds: ['ev_missing'] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ outcome: 'maybe' as never }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ pocId: 'poc_missing' }, 'SECURITY_STORE_POC_UNKNOWN'],
      [{ engagementId: 'ghost' }, 'SECURITY_STORE_ENGAGEMENT_UNKNOWN'],
    ] as const) {
      await expect(service.recordPocUse(use(overrides))).rejects.toMatchObject({ code })
    }
    expect((await service.getPoc(record.id))?.workedCount).toBe(0)

    const worked = await service.recordPocUse(use({ grantId: 'g-1' }))
    expect(worked.use).toMatchObject({ pocId: record.id, outcome: 'worked', evIds: [evidence], grantId: 'g-1' })
    expect(worked.poc).toMatchObject({ workedCount: 1, failedCount: 0, lastUsedAt: '2026-01-02T00:00:00.000Z' })
    const failed = await service.recordPocUse(use({ outcome: 'failed', createdAt: '2026-01-03T00:00:00.000Z' }))
    expect(failed.poc).toMatchObject({ workedCount: 1, failedCount: 1, lastUsedAt: '2026-01-03T00:00:00.000Z' })
    const partial = await service.recordPocUse(use({ outcome: 'partial', createdAt: '2026-01-04T00:00:00.000Z' }))
    expect(partial.poc).toMatchObject({ workedCount: 1, failedCount: 1, lastUsedAt: '2026-01-04T00:00:00.000Z' })

    const handle = await openDatabase(join(home, 'security', 'ledger.db'), 5000)
    expect(handle.prepare('SELECT COUNT(*) AS total FROM poc_use').get()).toEqual({ total: 3 })
    handle.close()
  })
})

describe('ledger schema', () => {
  /** One database file in a scratch directory. */
  async function database(): Promise<{ path: string; handle: Awaited<ReturnType<typeof openDatabase>> }> {
    const root = await mkdtemp(join(tmpdir(), 'clh-security-store-schema-'))
    roots.push(root)
    const path = join(root, 'ledger.db')
    return { path, handle: await openDatabase(path, 5000) }
  }

  it('stamps a fresh database and refuses a newer one', async () => {
    const { path, handle } = await database()
    prepareSchema(handle, { path })
    expect(handle.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
    expect(handle.prepare('PRAGMA application_id').get()).toEqual({ application_id: APPLICATION_ID })
    handle.close()

    const reopened = await openDatabase(path, 5000)
    reopened.exec(`PRAGMA user_version = ${String(SCHEMA_VERSION + 1)}`)
    expect(() => { prepareSchema(reopened, { path }) }).toThrow(/newer than version/)
    reopened.close()
  })

  it('refuses a database without its tables', async () => {
    const { path, handle } = await database()
    prepareSchema(handle, { path })
    handle.exec('DROP TABLE finding')
    handle.close()

    const reopened = await openDatabase(path, 5000)
    expect(() => { prepareSchema(reopened, { path }) }).toThrow(/without its tables/)
    reopened.close()
  })

  it('refuses a version no step reads', async () => {
    const { path, handle } = await database()
    handle.exec(`PRAGMA application_id = ${String(APPLICATION_ID)}`)
    expect(() => { prepareSchema(handle, { path }) }).toThrow(/cannot upgrade/)
    handle.close()
  })

  it('upgrades a version 1 database to the current schema through its own step', async () => {
    const { path, handle } = await database()
    prepareSchema(handle, { path })
    // A version 1 database: the three tables of the first milestone and the version they were stamped with.
    handle.exec('DROP TABLE evidence_verification; DROP TABLE evidence; DROP TABLE residual_unknown; DROP TABLE score_hit; DROP TABLE score_point; DROP TABLE human_score; DROP TABLE poc_use; DROP TABLE poc; DROP TABLE poc_fts; PRAGMA user_version = 1')
    handle.close()

    const reopened = await openDatabase(path, 5000)
    const seen: MigrationStep[] = []
    prepareSchema(reopened, { path, onStep: (step) => { seen.push(step) } })
    expect(seen.map(step => [step.from, step.to])).toEqual([[1, 2], [2, 3], [3, 4]])
    expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
    const tables = new Set(reopened.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => (row as { name: string }).name))
    expect([...TABLES].every(name => tables.has(name))).toBe(true)
    reopened.close()
  })

  it('upgrades a version 2 database to the current schema through its own step', async () => {
    const { path, handle } = await database()
    prepareSchema(handle, { path })
    // A version 2 database: the evidence tables of the second milestone and the version they were stamped with.
    handle.exec('DROP TABLE score_hit; DROP TABLE score_point; DROP TABLE human_score; DROP TABLE poc_use; DROP TABLE poc; DROP TABLE poc_fts; PRAGMA user_version = 2')
    handle.close()

    const reopened = await openDatabase(path, 5000)
    const seen: MigrationStep[] = []
    prepareSchema(reopened, { path, onStep: (step) => { seen.push(step) } })
    expect(seen.map(step => [step.from, step.to])).toEqual([[2, 3], [3, 4]])
    expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
    const tables = new Set(reopened.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => (row as { name: string }).name))
    expect([...TABLES].every(name => tables.has(name))).toBe(true)
    reopened.close()
  })

  it('upgrades a version 3 database to the current schema through its own step', async () => {
    const { path, handle } = await database()
    prepareSchema(handle, { path })
    // A version 3 database: the score tables of the fifth milestone and the version they were stamped with.
    handle.exec('DROP TABLE poc_use; DROP TABLE poc; DROP TABLE poc_fts; PRAGMA user_version = 3')
    handle.close()

    const reopened = await openDatabase(path, 5000)
    const seen: MigrationStep[] = []
    prepareSchema(reopened, { path, onStep: (step) => { seen.push(step) } })
    expect(seen.map(step => [step.from, step.to])).toEqual([[3, 4]])
    expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION })
    const tables = new Set(reopened.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => (row as { name: string }).name))
    expect([...TABLES].every(name => tables.has(name))).toBe(true)
    // The index the POC search reads is a real FTS5 table, not a plain one.
    const created = reopened.prepare("SELECT sql FROM sqlite_master WHERE name = 'poc_fts'").get()
    expect((created as { sql: string }).sql).toContain('USING fts5')
    reopened.close()
  })

  it('keeps the listing cursor a branded value', () => {
    // @ts-expect-error a plain string is not a ledger cursor
    const wrong: PageOptions = { cursor: 'not-a-cursor' }
    expect(wrong.cursor).toBe('not-a-cursor')
    expect(encodeCursor('assets:lab', 0)).toBe(encodeCursor('assets:lab', 0))
  })

  it('reports its own code on every refusal', () => {
    const error = new SecurityStoreError('nope', 'SECURITY_STORE_SCHEMA')
    expect(codeOf(error)).toBe('SECURITY_STORE_SCHEMA')
    expect(codeOf(new Error('other'))).toBeUndefined()
  })
})
