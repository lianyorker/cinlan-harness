/**
 * The grant store's write path over a scratch directory and a real service: a
 * valid record lands and reads back, every invalid record is refused without
 * leaving a file, and one saved grant decides the next evaluation.
 */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import CinlanSecurityScope from '../src/index.ts'
import { MAX_GRANT_FILE_BYTES, readGrants, removeGrantFile, writeGrant } from '../src/grants.ts'
import type { Grant } from '../src/types.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** One scratch grants directory that does not exist yet. */
async function store(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-scope-writes-'))
  roots.push(root)
  return join(root, 'grants')
}

/** One Host whose Harness home is a scratch directory. */
async function harness(): Promise<{ home: string; service: CinlanSecurityScope }> {
  const home = await mkdtemp(join(tmpdir(), 'clh-security-scope-writes-home-'))
  roots.push(home)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityScope, { maxGrants: 200, authorization: 'strict' })
  const service = ctx.get('securityScope')
  if (service === undefined) throw new Error('the service did not register')
  return { home, service }
}

/** A valid record whose window surrounds the current instant. */
function grant(overrides: Record<string, unknown> = {}): Grant {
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

/** A valid record that declares no window, so it authorizes at every instant. */
function openGrant(overrides: Record<string, unknown> = {}): Grant {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['scan'],
    ...overrides,
  }
}

/** The file names one directory holds, or nothing when it does not exist. */
async function files(root: string): Promise<readonly string[]> {
  try {
    return (await readdir(root)).sort()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('writeGrant', () => {
  it('creates the directory and writes a record the read path validates', async () => {
    const root = await store()
    const record = grant({ backends: ['debian-ops'] })
    await writeGrant(root, record)

    expect(await files(root)).toEqual(['engagement-1.json'])
    expect(await readGrants(root, 200, () => {})).toEqual([record])
    // The file holds the validated record and nothing else, with one trailing newline.
    const text = await readFile(join(root, 'engagement-1.json'), 'utf8')
    expect(text.endsWith('}\n')).toBe(true)
    expect(JSON.parse(text)).toEqual(record)
  })

  it('writes a record that declares no window and reads it back without one', async () => {
    const root = await store()
    const record = openGrant()
    await writeGrant(root, record)

    expect(await files(root)).toEqual(['engagement-1.json'])
    expect(await readGrants(root, 200, () => {})).toEqual([record])
    expect(await readFile(join(root, 'engagement-1.json'), 'utf8')).not.toContain('window')
  })

  it('refuses a record without a window whose other fields are invalid', async () => {
    const root = await store()
    for (const overrides of [
      { targets: [] },
      { targets: ['not a host'] },
      { actions: [] },
      { actions: ['phish'] },
      { scope: 'dmz' },
      { name: '' },
    ]) {
      await expect(writeGrant(root, openGrant(overrides)))
        .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    }
    expect(await files(root)).toEqual([])
  })

  it('replaces the record of the same id and leaves no temporary file', async () => {
    const root = await store()
    await writeGrant(root, grant())
    await writeGrant(root, grant({ name: 'Renamed lab', actions: ['recon', 'scan'] }))

    expect(await files(root)).toEqual(['engagement-1.json'])
    expect((await readGrants(root, 200, () => {}))[0]).toMatchObject({ name: 'Renamed lab', actions: ['recon', 'scan'] })
  })

  it('refuses an invalid record without writing anything', async () => {
    const root = await store()
    const refused: [string, Record<string, unknown>][] = [
      ['targets', { targets: [] }],
      ['targets', { targets: ['10.0.0.0/24', 'not a host'] }],
      ['actions', { actions: [] }],
      ['actions', { actions: ['scan', 'phish'] }],
      ['window', { window: { from: 'Dec 8 2026', to: '2026-12-31T23:59:59Z' } }],
      ['window', { window: { from: '2026-12-31T23:59:59Z', to: '2026-01-01T00:00:00Z' } }],
      ['window', { window: { from: '2026-01-01T00:00:00Z' } }],
      ['window', { window: { to: '2026-12-31T23:59:59Z' } }],
      ['scope', { scope: 'dmz' }],
      ['name', { name: '' }],
      ['backends', { backends: ['debian-ops', 7] }],
    ]
    for (const [field, overrides] of refused) {
      await expect(writeGrant(root, grant(overrides)))
        .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
      await expect(writeGrant(root, grant(overrides))).rejects.toThrow(new RegExp('the field "' + field + '"'))
    }
    expect(await files(root)).toEqual([])
  })

  it('refuses an id that is not a record identity or would leave the directory', async () => {
    const root = await store()
    await mkdir(root, { recursive: true })
    for (const id of ['../evil', 'nested/grant', '..', '.hidden', 'Lab', '', 'x'.repeat(65), 'a b']) {
      await expect(writeGrant(root, grant({ id })))
        .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    }
    expect(await files(root)).toEqual([])
    expect(await files(join(root, '..'))).toEqual(['grants'])
  })

  it('refuses a record larger than the byte bound', async () => {
    const root = await store()
    await expect(writeGrant(root, grant({ name: 'x'.repeat(MAX_GRANT_FILE_BYTES) })))
      .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    expect(await files(root)).toEqual([])
  })

  it('reports a directory it cannot write into and leaves no temporary file', async () => {
    const root = await store()
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'not a directory'), 'x')
    await expect(writeGrant(join(root, 'not a directory'), grant())).rejects.toThrow()
    expect(await files(root)).toEqual(['not a directory'])
  })
})

describe('removeGrantFile', () => {
  it('removes one record', async () => {
    const root = await store()
    await writeGrant(root, grant())
    await writeGrant(root, grant({ id: 'engagement-2' }))
    await removeGrantFile(root, 'engagement-1')

    expect(await files(root)).toEqual(['engagement-2.json'])
  })

  it('reports a record the store does not hold and refuses an id that is not one', async () => {
    const root = await store()
    await expect(removeGrantFile(root, 'ghost')).rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_NOT_FOUND' })
    await expect(removeGrantFile(root, 'ghost')).rejects.toThrow(HarnessError)
    for (const id of ['../evil', 'nested/grant', '']) {
      await expect(removeGrantFile(root, id)).rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    }
  })

  it('reports a record it cannot remove', async () => {
    const root = await store()
    await mkdir(join(root, 'folder.json'), { recursive: true })
    await expect(removeGrantFile(root, 'folder')).rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_WRITE_FAILED' })
    expect(await files(root)).toEqual(['folder.json'])
  })
})

describe('the grant store of the service', () => {
  it('lists the records and the files that carry none, with the reason', async () => {
    const { home, service } = await harness()
    const root = join(home, 'security', 'grants')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'broken.json'), '{ not json')
    await writeFile(join(root, 'mismatch.json'), JSON.stringify(grant({ id: 'other' })))
    await service.saveGrant(grant())

    const listing = await service.listGrants()
    expect(listing.grants.map(stored => stored.id)).toEqual(['engagement-1'])
    expect([...listing.skipped].sort((left, right) => left.file.localeCompare(right.file))).toEqual([
      { file: 'broken.json', reason: 'the record is not valid JSON' },
      { file: 'mismatch.json', reason: 'the field "id" does not match the file name' },
    ])
  })

  it('saves a record into an absent directory and refuses an invalid one without writing', async () => {
    const { home, service } = await harness()
    await service.saveGrant(grant())
    expect(await files(join(home, 'security', 'grants'))).toEqual(['engagement-1.json'])

    await expect(service.saveGrant(grant({ id: 'bad', targets: ['not a host'] })))
      .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    await expect(service.saveGrant(grant({ id: '../evil' })))
      .rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
    expect(await files(join(home, 'security', 'grants'))).toEqual(['engagement-1.json'])
  })

  it('saves a grant that declares no window and authorizes at every instant', async () => {
    const { service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    await service.saveGrant(openGrant())

    for (const now of [new Date('1999-01-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z'), new Date('2999-12-31T23:59:59Z')]) {
      expect(await service.evaluate({ tool: 'probe', args: { target: '10.0.0.5' }, now }))
        .toMatchObject({ kind: 'allow', grantId: 'engagement-1', scope: 'lab' })
    }
  })

  it('removes a record and reports one the store does not hold', async () => {
    const { home, service } = await harness()
    await service.saveGrant(grant())
    await service.removeGrant('engagement-1')
    expect(await files(join(home, 'security', 'grants'))).toEqual([])

    await expect(service.removeGrant('engagement-1')).rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_NOT_FOUND' })
    await expect(service.removeGrant('../evil')).rejects.toMatchObject({ code: 'SECURITY_SCOPE_GRANT_INVALID' })
  })

  it('authorizes a call while the saved grant is in the store and denies it once it is removed', async () => {
    const { service } = await harness()
    service.registerTool({ name: 'probe', action: 'scan', targetArg: 'target' })
    const request = { tool: 'probe', args: { target: '10.0.0.5' } }
    expect(await service.evaluate(request)).toMatchObject({ kind: 'deny', code: 'SECURITY_SCOPE_NO_GRANT' })

    await service.saveGrant(grant())
    expect(await service.evaluate(request)).toMatchObject({ kind: 'allow', grantId: 'engagement-1', scope: 'lab' })

    await service.removeGrant('engagement-1')
    expect(await service.evaluate(request)).toMatchObject({ kind: 'deny', code: 'SECURITY_SCOPE_NO_GRANT' })
  })
})
