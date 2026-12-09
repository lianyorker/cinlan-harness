/**
 * The securityRange service over a real Cordis tree and a scratch Harness
 * home: the engagement listing keeps its contract while it reads the ledger
 * store, the asset and finding listings answer one bounded page, and a store
 * refusal becomes the namespace's own Remote error.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import { brandString } from '@cinlan/clh-brand'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import type { LedgerCursor } from '@cinlan/clh-cinlan-security-store/types'
import CinlanSecurityRange from '../src/index.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** One Host whose Harness home is a scratch directory. */
async function harness(
  config: { maxEngagements?: number; maxReportBytes?: number } = {},
): Promise<{ home: string; service: CinlanSecurityRange; store: CinlanSecurityStore }> {
  const home = await mkdtemp(join(tmpdir(), 'clh-security-range-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize: 200, maxBodyBytes: 262_144 })
  await ctx.plugin(CinlanSecurityRange, {
    maxEngagements: config.maxEngagements ?? 500,
    maxReportBytes: config.maxReportBytes ?? 1_048_576,
  })
  const service = ctx.get('securityRange')
  const store = ctx.get('securityStore')
  if (service === undefined || store === undefined) throw new Error('a service did not register')
  return { home, service, store }
}

/** Write the report file the ledger's export tool writes for one engagement. */
async function reportFile(home: string, id: string, markdown: string): Promise<void> {
  const directory = join(home, 'security', 'reports', id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'report.md'), markdown, 'utf8')
}

/** Write one engagement record of the first milestone's file layout. */
async function engagementFile(home: string, id: string, record: unknown): Promise<void> {
  const directory = join(home, 'security', 'engagements', id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'engagement.json'), JSON.stringify(record))
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('securityRange', () => {
  it('lists nothing before the first engagement exists', async () => {
    const { service } = await harness()
    expect(await service.listEngagements()).toEqual([])
  })

  it('lists the engagements of the Harness home, newest first', async () => {
    const { home, service } = await harness()
    await engagementFile(home, 'one', { id: 'one', name: 'Internal lab', status: 'active', createdAt: '2026-02-01T00:00:00.000Z' })
    await engagementFile(home, 'two', { id: 'two', name: 'CTF run', status: 'closed', createdAt: '2026-03-01T00:00:00.000Z' })

    expect(await service.listEngagements()).toEqual([
      { id: 'two', name: 'CTF run', status: 'closed', createdAt: '2026-03-01T00:00:00.000Z' },
      { id: 'one', name: 'Internal lab', status: 'active', createdAt: '2026-02-01T00:00:00.000Z' },
    ])
  })

  it('applies the configured listing cap', async () => {
    const { home, service } = await harness({ maxEngagements: 1 })
    for (const [index, id] of ['a', 'b'].entries()) {
      await engagementFile(home, id, { id, name: id, status: 'active', createdAt: '2026-01-0' + String(index + 1) + 'T00:00:00.000Z' })
    }

    expect((await service.listEngagements()).map(summary => summary.id)).toEqual(['b'])
  })

  it('lists the assets and findings the ledger holds', async () => {
    const { service, store } = await harness()
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    await store.recordAsset({ engagementId: 'lab', target: '10.0.0.5', kind: 'host', ports: ['443/tcp'], seenAt: '2026-01-01T00:00:00.000Z' })
    await store.recordFinding({
      engagementId: 'lab', target: '10.0.0.5', title: 'Open port', severity: 'low', action: 'scan', createdAt: '2026-01-01T00:00:00.000Z',
    })

    const assets = await service.listAssets('lab')
    expect(assets.items.map(asset => [asset.target, asset.kind, asset.ports])).toEqual([['10.0.0.5', 'host', ['443/tcp']]])
    expect(assets.nextCursor).toBeUndefined()
    const findings = await service.listFindings('lab', { limit: 10 })
    expect(findings.items.map(finding => [finding.title, finding.severity])).toEqual([['Open port', 'low']])
  })

  it('lists the score hits the ledger holds and reports a composition without the score service', async () => {
    const { service, store } = await harness()
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const observed = await store.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'shell', parameters: '-', result: 'uid=0(root)',
      confidence: 'observed', source: 'tool-output', verifiedResult: 'uid=0(root)', createdAt: '2026-01-01T00:00:00.000Z',
    })
    await store.recordScoreHit({
      engagementId: 'lab', ruleCode: 'server-host', points: 50, quantity: 1, target: '10.0.0.5',
      ipv6: false, selfCreated: false, evIds: [observed.record.id], createdAt: '2026-01-01T00:00:00.000Z',
    })

    const page = await service.listScoreHits('lab')
    expect(page.items.map(hit => [hit.ruleCode, hit.points, hit.status])).toEqual([['server-host', 50, 'active']])
    expect(page.nextCursor).toBeUndefined()
    await expect(service.getScoreBoard('lab')).rejects.toMatchObject({
      code: 'security-range/score-unavailable', details: { engagementId: 'lab' },
    })
    await expect(service.listScoreHits('ghost')).rejects.toMatchObject({ code: 'security-range/unknown-engagement' })
  })

  it('reads the exported report of one engagement', async () => {
    const { home, service } = await harness()
    const markdown = '# Security research report: Lab\n'
    await reportFile(home, 'lab', markdown)

    const report = await service.getReport('lab')
    expect(report.path).toBe(join(home, 'security', 'reports', 'lab', 'report.md'))
    expect(report.bytes).toBe(Buffer.byteLength(markdown, 'utf8'))
    expect(report.truncated).toBe(false)
    expect(report.markdown).toBe(markdown)
  })

  it('reports a missing report and refuses an id that names no report directory', async () => {
    const { service } = await harness()

    await expect(service.getReport('lab')).rejects.toMatchObject({
      code: 'security-range/report-missing', details: { engagementId: 'lab' },
    })
    for (const id of ['../ledger', 'lab/report', 'Lab', '', '.lab', 'lab'.repeat(33)]) {
      await expect(service.getReport(id)).rejects.toMatchObject({ code: 'security-range/invalid-request' })
    }
  })

  it('cuts a report larger than the configured bound at a character boundary', async () => {
    const { home, service } = await harness({ maxReportBytes: 5 })
    // Three two-byte characters: the fifth byte ends the middle of the third one.
    await reportFile(home, 'lab', '\u00e9\u00e9\u00e9\n')

    const report = await service.getReport('lab')
    expect(report.bytes).toBe(7)
    expect(report.truncated).toBe(true)
    expect(report.markdown).toBe('\u00e9\u00e9')
  })

  it('answers an unknown engagement and an unusable cursor with its own Remote errors', async () => {
    const { service, store } = await harness()
    await store.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })

    await expect(service.listAssets('ghost')).rejects.toMatchObject({
      code: 'security-range/unknown-engagement', details: { engagementId: 'ghost' },
    })
    await expect(service.listFindings('lab', { cursor: brandString<LedgerCursor>('not-a-cursor') }))
      .rejects.toMatchObject({ code: 'security-range/invalid-request' })
  })
})
