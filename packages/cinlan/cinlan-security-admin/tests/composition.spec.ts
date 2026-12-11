/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real grant store, and the namespace is proved on the booted service: the
 * Remote binding names `securityAdmin`, a write really lands in the Harness
 * home, a composition without the other owners answers `service-unavailable`,
 * and the row unloads with its fiber.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import Loader, { type ModuleLoaderV2 } from '@cinlan/cordis-plugin-loader'
import Include from '@cinlan/cordis-plugin-include'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import type { Grant } from '@cinlan/clh-cinlan-security-scope'
import CinlanSecurityAdmin from '../src/index.ts'

/** The cordis.yml rows one boot mounts. */
const CONFIG_LINES = [
  "- name: '@cinlan/clh-cinlan-security-scope'",
  "- name: '@cinlan/clh-cinlan-security-admin'",
]

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined

/** Boot the composition and return the Host context with its scratch home. */
async function boot(): Promise<{ ctx: Context; home: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-admin-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  const configPath = join(directory, 'cordis.yml')
  await writeFile(configPath, [...CONFIG_LINES, ''].join('\n'))
  const ctx = new Context()
  context = ctx
  ctx.baseUrl = pathToFileURL(directory).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@cinlan/clh-cinlan-security-scope', CinlanSecurityScope],
    ['@cinlan/clh-cinlan-security-admin', CinlanSecurityAdmin],
  ])
  const internal: ModuleLoaderV2 = {
    version: 'v2',
    loadCache: new Map(),
    async import(specifier) {
      const found = modules.get(specifier)
      if (found === undefined) throw new Error(`unexpected Loader import: ${specifier}`)
      return found
    },
    register(): never { throw new Error('the composition only imports rows') },
    getOrCreateModuleJob(): never { throw new Error('the composition only imports rows') },
    resolveSync(): never { throw new Error('the composition only imports rows') },
    load(): never { throw new Error('the composition only imports rows') },
  }
  ctx.loader.internal = internal
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  const unloaded = [...ctx.loader.entries()].filter(entry => entry.fiber === undefined && !entry.disabled)
  expect(unloaded.map(entry => entry.options.name)).toEqual([])
  return { ctx, home: directory }
}

/** A valid record whose window surrounds the current instant. */
function grant(): Grant {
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
  }
}

/** What one synchronous call refused with, or undefined when it answered. */
function refused(call: () => unknown): unknown {
  try {
    call()
  } catch (error) {
    return error
  }
  return undefined
}

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the securityAdmin namespace on a booted composition', () => {
  it('binds the namespace, writes a grant into the Harness home, and reads it back', async () => {
    const { ctx, home } = await boot()
    const admin = ctx.get('securityAdmin')
    if (admin === undefined) throw new Error('the service did not register')
    expect(admin.typertRemote.namespace).toBe('securityAdmin')
    expect(admin.typertRemote.serviceKey).toBe('securityAdmin')

    const record = grant()
    await admin.saveGrant(record)
    const stored = await readFile(join(home, 'security', 'grants', 'engagement-1.json'), 'utf8')
    expect(stored).toBe(JSON.stringify(record, null, 2) + '\n')
    expect((await admin.listGrants()).grants).toEqual([record])

    await admin.removeGrant('engagement-1')
    expect(await admin.listGrants()).toEqual({ grants: [], skipped: [], authorization: 'open' })
  })

  it('answers service-unavailable for an owner the composition does not mount', async () => {
    const { ctx } = await boot()
    const admin = ctx.get('securityAdmin')
    if (admin === undefined) throw new Error('the service did not register')
    await expect(admin.listBackends())
      .rejects.toMatchObject({ code: 'security-admin/service-unavailable', details: { service: 'securityBackend' } })
    await expect(admin.listScorePoints())
      .rejects.toMatchObject({ code: 'security-admin/service-unavailable', details: { service: 'securityScore' } })
  })

  it('answers service-unavailable for every declared-configuration read the composition does not mount', async () => {
    const { ctx } = await boot()
    const admin = ctx.get('securityAdmin')
    if (admin === undefined) throw new Error('the service did not register')
    const synchronous: [string, () => unknown][] = [
      ['securityBackend', () => admin.describeBackendConfig()],
      ['securityEgress', () => admin.describeEgressConfig()],
      ['securityEgress', () => { admin.invalidateEgress() }],
      ['securityToolkit', () => admin.describeToolkitConfig()],
    ]
    for (const [service, call] of synchronous) {
      expect(refused(call)).toMatchObject({ code: 'security-admin/service-unavailable', details: { service } })
    }
    await expect(admin.preflight('lab', { force: true }))
      .rejects.toMatchObject({ code: 'security-admin/service-unavailable', details: { service: 'securityToolkit' } })
  })

  it('unloads with its row', async () => {
    const { ctx } = await boot()
    const entry = [...ctx.loader.entries()].find(candidate => candidate.options.name === '@cinlan/clh-cinlan-security-admin')
    expect(entry?.fiber).toBeDefined()
    await entry?.fiber?.dispose()
    expect(ctx.get('securityAdmin')).toBeUndefined()
    // The grant store the other row owns is untouched by the unload.
    expect(ctx.get('securityScope')).toBeDefined()
  })
})
