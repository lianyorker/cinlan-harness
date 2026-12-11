/**
 * The securityAdmin service over a real Cordis tree and a scratch Harness
 * home: every method forwards to the real service that owns its data, a
 * composition without an owner answers `service-unavailable` instead of
 * failing at load, and a refusal of the owner becomes the namespace's own
 * Remote error.
 */
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import { brandString } from '@cinlan/clh-brand'
import SessionStore, { SESSION_FORMAT_VERSION } from '@cinlan/clh-session'
import type { SessionEvent, SessionHeader, SessionId } from '@cinlan/clh-session/types'
import { SessionSeq } from '@cinlan/clh-session/types'
import * as JsonlSessionPersistence from '@cinlan/clh-session-persistence-jsonl'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '@cinlan/clh-cinlan-security-backend'
import CinlanSecurityEgress from '@cinlan/clh-cinlan-security-egress'
import type { VerifyOptions } from '@cinlan/clh-cinlan-security-egress/types'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import type { Grant } from '@cinlan/clh-cinlan-security-scope'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import CinlanSecurityScore, { DEFAULT_HUMAN_STAGE_WEIGHTS, DEFAULT_OPSEC_DEDUCTIONS } from '@cinlan/clh-cinlan-security-score'
import CinlanSecurityToolkit from '@cinlan/clh-cinlan-security-toolkit'
import CinlanSecurityAdmin from '../src/index.ts'

// The full composition probes real commands on this machine, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

/** A tool that is installed on this machine. */
const NODE_TOOL = {
  name: 'node',
  probeArgv: ['{locator}', 'node'],
  versionArgv: ['node', '--version'],
  requiredFor: ['recon' as const, 'scan' as const],
}

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** One Host whose Harness home is a scratch directory, with the services the case names. */
async function harness(
  services: readonly string[] = [],
  adminConfig: { maxPresetSelections?: number } = {},
  egressConfig: { egressProbeUrls?: string[]; egressDnsProbe?: { name: string; argv: string[] } } = {},
  scopeConfig: { authorization?: 'open' | 'strict' } = {},
): Promise<{ home: string; ctx: Context; admin: CinlanSecurityAdmin }> {
  const home = await mkdtemp(join(tmpdir(), 'clh-security-admin-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  if (services.includes('execution')) {
    await ctx.plugin(LocalSubprocessRuntime)
    await ctx.plugin(CinlanSecurityBackend, { backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }] })
    await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [], ...egressConfig })
    await ctx.plugin(CinlanSecurityToolkit, { tools: [NODE_TOOL] })
  }
  if (services.includes('score')) {
    await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize: 200, maxBodyBytes: 262_144 })
    await ctx.plugin(CinlanSecurityScore, {
      maxBoardHits: 5000,
      maxBoardBytes: 4_194_304,
      scorePoints: [],
      humanWeights: [...DEFAULT_HUMAN_STAGE_WEIGHTS],
      opsecDeductions: [...DEFAULT_OPSEC_DEDUCTIONS],
    })
  }
  if (services.includes('sessions')) {
    await ctx.plugin(SessionStore)
    await ctx.plugin(JsonlSessionPersistence, { root: join(home, 'sessions'), compression: 'none' })
  }
  await ctx.plugin(CinlanSecurityScope, { maxGrants: 200, authorization: scopeConfig.authorization ?? 'open' })
  await ctx.plugin(CinlanSecurityAdmin, { maxPresetSelections: adminConfig.maxPresetSelections ?? 16 })
  const admin = ctx.get('securityAdmin')
  if (admin === undefined) throw new Error('the service did not register')
  return { home, ctx, admin }
}

/** A valid record whose window surrounds the current instant. */
function grant(overrides: Partial<Grant> = {}): Grant {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['scan'],
    window: {
      from: new Date(Date.now() - 3_600_000).toISOString(),
      to: new Date(Date.now() + 3_600_000).toISOString(),
    },
    ...overrides,
  }
}

/** One stored session whose log holds exactly the given preset selections, in order. */
async function storedSession(
  ctx: Context, id: string, headerPreset: string | undefined, presets: readonly string[],
): Promise<void> {
  const header: SessionHeader = {
    version: SESSION_FORMAT_VERSION,
    id: brandString<SessionId>(id),
    createdAt: 1,
    isSeeded: false,
    ...headerPreset === undefined ? {} : { agentPreset: headerPreset },
  }
  const events: SessionEvent[] = presets.map((agentPreset, index) => ({
    type: 'agent-preset/selected', seq: SessionSeq(index), time: index, data: { agentPreset },
  }))
  const handle = await ctx.sessionPersistence.create(header)
  try {
    if (events.length > 0) await handle.append(events)
    await handle.flush()
  } finally {
    await handle.close()
  }
}

/** What one call refused with, whether it threw synchronously or rejected. */
async function refusal(call: () => unknown): Promise<unknown> {
  try {
    await call()
  } catch (error) {
    return error
  }
  return undefined
}

/** The file names the grant store holds. */
async function grantFiles(home: string): Promise<readonly string[]> {
  try {
    return (await readdir(join(home, 'security', 'grants'))).sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

afterEach(async () => {
  vi.restoreAllMocks()
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the grant store', () => {
  it('lists the records and the files the store skipped', async () => {
    const { admin } = await harness()
    expect(await admin.listGrants()).toEqual({ grants: [], skipped: [], authorization: 'open' })
    await admin.saveGrant(grant())
    const listing = await admin.listGrants()
    expect(listing.grants.map(stored => stored.id)).toEqual(['engagement-1'])
    expect(listing.skipped).toEqual([])
  })

  it('reports the authorization mode the grant store runs with', async () => {
    const open = (await harness()).admin
    expect((await open.listGrants()).authorization).toBe('open')
    const strict = (await harness([], {}, {}, { authorization: 'strict' })).admin
    expect((await strict.listGrants()).authorization).toBe('strict')
  })

  it('saves a record to disk and refuses an invalid one with its reason', async () => {
    const { home, admin } = await harness()
    await admin.saveGrant(grant())
    expect(await grantFiles(home)).toEqual(['engagement-1.json'])

    const refused = await admin.saveGrant(grant({ id: 'bad', targets: ['not a host'] }))
      .then(() => undefined, (error: unknown) => error)
    expect(refused).toMatchObject({ code: 'security-admin/invalid-request' })
    expect(refused).toHaveProperty('details.detail', expect.stringContaining('the field "targets"'))
    await expect(admin.saveGrant(grant({ id: '../evil' })))
      .rejects.toMatchObject({ code: 'security-admin/invalid-request' })
    expect(await grantFiles(home)).toEqual(['engagement-1.json'])
  })

  it('removes a record and names the one the store does not hold', async () => {
    const { home, admin } = await harness()
    await admin.saveGrant(grant())
    await admin.removeGrant('engagement-1')
    expect(await grantFiles(home)).toEqual([])

    await expect(admin.removeGrant('engagement-1'))
      .rejects.toMatchObject({ code: 'security-admin/grant-missing', details: { grantId: 'engagement-1' } })
    await expect(admin.removeGrant('../evil'))
      .rejects.toMatchObject({ code: 'security-admin/invalid-request' })
  })
})

describe('the execution facts', () => {
  it('lists every declared backend with its resolved facts', async () => {
    const { admin } = await harness(['execution'])
    const views = await admin.listBackends()
    expect(views.map(view => [view.id, view.kind, view.label, view.chain])).toEqual([['lab', 'local', 'Lab host', 'direct']])
  })

  it('reads the egress record of every backend without probing', async () => {
    const { admin } = await harness(['execution'])
    const records = await admin.describeEgress()
    expect(records.map(record => [record.backendId, record.mode, record.status])).toEqual([['lab', 'host-direct', 'not-applicable']])
  })

  it('verifies one backend, or every backend, and refuses an undeclared one', async () => {
    const { admin } = await harness(['execution'])
    expect((await admin.verifyEgress('lab')).map(record => [record.backendId, record.status]))
      .toEqual([['lab', 'not-applicable']])
    expect((await admin.verifyEgress()).map(record => record.backendId)).toEqual(['lab'])
    // The verification is cached now, so the read answers what the verification proved.
    expect((await admin.describeEgress()).map(record => record.status)).toEqual(['not-applicable'])
    await expect(admin.verifyEgress('ghost'))
      .rejects.toMatchObject({ code: 'security-admin/unknown-backend', details: { backendId: 'ghost' } })
  })

  it('reads the toolchain findings without probing, then after a preflight, and after an invalidation', async () => {
    const { admin } = await harness(['execution'])
    expect(admin.describeToolkit()).toEqual([{ backendId: 'lab', toolchain: null }])

    const reports = await admin.preflight('lab')
    expect(reports.map(report => report.backendId)).toEqual(['lab'])
    expect(reports[0]?.checks.map(check => check.check)).toContain('toolchain')
    const probed = admin.describeToolkit()
    expect(probed[0]?.toolchain?.tools.map(tool => [tool.name, tool.state])).toEqual([['node', 'present']])

    admin.invalidateToolkit()
    expect(admin.describeToolkit()).toEqual([{ backendId: 'lab', toolchain: null }])
    expect((await admin.preflight()).map(report => report.backendId)).toEqual(['lab'])
    await expect(admin.preflight('ghost'))
      .rejects.toMatchObject({ code: 'security-admin/unknown-backend', details: { backendId: 'ghost' } })
  })

  it('reads what the toolchain, egress, and backend services declare, without probing', async () => {
    const { ctx, admin } = await harness(['execution'], {}, {
      egressProbeUrls: ['https://probe.example.com/address'],
      egressDnsProbe: { name: 'canary.example.com', argv: ['getent', 'hosts', '{name}'] },
    })
    expect(admin.describeToolkitConfig()).toEqual({
      tools: [{ name: 'node', requiredFor: ['recon', 'scan'], versionDeclared: true, proxyDeclared: false }],
      probeTtlMs: ctx.securityToolkit.config.probeTtlMs,
      probeTimeoutMs: ctx.securityToolkit.config.probeTimeoutMs,
    })
    expect(admin.describeEgressConfig()).toEqual({
      egressProbeUrls: ['https://probe.example.com/address'],
      probeProgram: ctx.securityEgress.config.probeCommand.program,
      dnsProbe: { name: 'canary.example.com', argv: ['getent', 'hosts', '{name}'] },
      verifyTtlMs: ctx.securityEgress.config.verifyTtlMs,
    })
    expect(admin.describeBackendConfig()).toEqual({
      maxConcurrentPerBackend: ctx.securityBackend.config.maxConcurrentPerBackend,
      maxTimeoutMs: ctx.securityBackend.config.maxTimeoutMs,
      maxOutputBytes: ctx.securityBackend.config.maxOutputBytes,
      tunnelTimeoutMs: ctx.securityBackend.config.tunnelTimeoutMs,
    })
    // The reads probe nothing, so no backend answered them.
    expect(admin.describeToolkit()).toEqual([{ backendId: 'lab', toolchain: null }])
    expect((await admin.describeEgress())[0]?.checkedAt).toBeNull()
  })

  it('drops the cached egress record of one backend, or of every backend, and names an undeclared one', async () => {
    const { admin } = await harness(['execution'])
    await admin.verifyEgress('lab')
    expect((await admin.describeEgress())[0]?.checkedAt).toEqual(expect.any(Number))

    admin.invalidateEgress('lab')
    expect((await admin.describeEgress())[0]?.checkedAt).toBeNull()

    await admin.verifyEgress()
    admin.invalidateEgress()
    expect((await admin.describeEgress())[0]?.checkedAt).toBeNull()

    expect(await refusal(() => { admin.invalidateEgress('ghost') }))
      .toMatchObject({ code: 'security-admin/unknown-backend', details: { backendId: 'ghost' } })
  })

  it('verifies egress again when the preflight is forced, and reuses the cached record otherwise', async () => {
    const { ctx, admin } = await harness(['execution'])
    const verify = ctx.securityEgress.verify.bind(ctx.securityEgress)
    const seen: (VerifyOptions | undefined)[] = []
    vi.spyOn(ctx.securityEgress, 'verify').mockImplementation((backendId, options) => {
      seen.push(options)
      return verify(backendId, options)
    })

    expect((await admin.preflight('lab')).map(report => report.backendId)).toEqual(['lab'])
    expect((await admin.preflight('lab', { force: true })).map(report => report.backendId)).toEqual(['lab'])
    expect(seen.map(options => options?.force)).toEqual([undefined, true])
  })
})

describe('the score points and the human score', () => {
  it('lists the score points the deployment runs with', async () => {
    const { admin } = await harness(['score'])
    const points = await admin.listScorePoints()
    expect(points.length).toBeGreaterThan(0)
    expect(points.every(point => point.builtin)).toBe(true)
  })

  it('saves one score point and refuses an unusable definition', async () => {
    const { admin } = await harness(['score'])
    const saved = await admin.saveScorePoint({ ruleCode: 'server-host', cap: 1000 })
    expect(saved).toMatchObject({ ruleCode: 'server-host', cap: 1000 })
    expect((await admin.listScorePoints()).find(point => point.ruleCode === 'server-host')?.cap).toBe(1000)

    await expect(admin.saveScorePoint({ ruleCode: 'custom' }))
      .rejects.toMatchObject({ code: 'security-admin/invalid-request' })
  })

  it('reads the human score of one engagement and records one', async () => {
    const { ctx, admin } = await harness(['score'])
    await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    expect(await admin.getHumanScore('lab')).toBeNull()

    const recorded = await admin.recordHumanScore('lab', {
      r: 20, s: 25, e: 30, p: 15, o: 10, opsecDeductions: ['channel-mixed'], notes: 'one channel switch',
    })
    expect(recorded).toMatchObject({ engagementId: 'lab', total: 90, grade: 'pass' })
    expect(await admin.getHumanScore('lab')).toEqual(recorded)

    await expect(admin.recordHumanScore('lab', { r: 999, s: 0, e: 0, p: 0, o: 0, opsecDeductions: [] }))
      .rejects.toMatchObject({ code: 'security-admin/invalid-request' })
  })
})


describe('the preset a session runs', () => {
  it('answers the last selection and the recent ones of a session that fell back', async () => {
    const { ctx, admin } = await harness(['sessions'])
    await storedSession(ctx, 'drifted', 'standard', ['security-research', 'standard'])

    expect(await admin.describeSessionPreset('drifted')).toEqual({
      current: 'standard',
      header: 'standard',
      selections: [{ preset: 'security-research', seq: 0 }, { preset: 'standard', seq: 1 }],
    })
  })

  it('answers the creation preset of a session that never selected one, and caps the selections', async () => {
    const { ctx, admin } = await harness(['sessions'], { maxPresetSelections: 1 })
    await storedSession(ctx, 'never', 'security-research', [])
    await storedSession(ctx, 'capped', undefined, ['security-research', 'standard', 'security-research'])

    expect(await admin.describeSessionPreset('never')).toEqual({ current: 'security-research', header: 'security-research', selections: [] })
    expect(await admin.describeSessionPreset('capped')).toEqual({
      current: 'security-research',
      header: '',
      selections: [{ preset: 'security-research', seq: 2 }],
    })
  })

  it('answers the creation preset of a session that started under it and selected another', async () => {
    const { ctx, admin } = await harness(['sessions'])
    await storedSession(ctx, 'created-security', 'security-research', ['standard'])

    expect(await admin.describeSessionPreset('created-security')).toEqual({
      current: 'standard',
      header: 'security-research',
      selections: [{ preset: 'standard', seq: 0 }],
    })
  })

  it('names a session the store does not hold and reports one that is live without a stored log', async () => {
    const { ctx, admin } = await harness(['sessions'])
    await expect(admin.describeSessionPreset('ghost'))
      .rejects.toMatchObject({ code: 'security-admin/unknown-session', details: { sessionId: 'ghost' } })

    ctx.sessions.create(brandString<SessionId>('live-only'))
    await expect(admin.describeSessionPreset('live-only')).rejects.toMatchObject({ code: 'security-admin/failed' })
  })
})

describe('a composition without an owner', () => {
  it('loads with the grant store alone and names the service each other method needs', async () => {
    const { admin } = await harness()
    const unavailable: [string, () => unknown][] = [
      ['securityBackend', () => admin.listBackends()],
      ['securityBackend', () => admin.describeBackendConfig()],
      ['securityEgress', () => admin.describeEgress()],
      ['securityEgress', () => admin.describeEgressConfig()],
      ['securityEgress', () => admin.verifyEgress()],
      ['securityEgress', () => { admin.invalidateEgress() }],
      ['securityToolkit', () => admin.describeToolkit()],
      ['securityToolkit', () => admin.describeToolkitConfig()],
      ['securityToolkit', () => admin.preflight()],
      ['securityToolkit', () => admin.preflight('lab', { force: true })],
      ['securityToolkit', () => { admin.invalidateToolkit() }],
      ['securityScore', () => admin.listScorePoints()],
      ['securityScore', () => admin.saveScorePoint({ ruleCode: 'server-host', cap: 1 })],
      ['securityScore', () => admin.getHumanScore('lab')],
      ['securityScore', () => admin.recordHumanScore('lab', { r: 0, s: 0, e: 0, p: 0, o: 0, opsecDeductions: [] })],
      ['sessionPersistence', () => admin.describeSessionPreset('lab')],
    ]
    for (const [service, call] of unavailable) {
      expect(await refusal(call)).toMatchObject({
        code: 'security-admin/service-unavailable', details: { service },
      })
    }
    // The grant store the composition does mount still answers.
    expect(await admin.listGrants()).toEqual({ grants: [], skipped: [], authorization: 'open' })
  })
})
