/**
 * The grant store over a scratch directory: every rejection reason, the
 * newest-first cap, and the fact that one damaged record never removes the
 * others.
 */
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MAX_GRANT_FILE_BYTES, readGrants } from '../src/grants.ts'

const roots: string[] = []

/** One scratch grants directory. */
async function store(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-scope-grants-'))
  roots.push(root)
  return join(root, 'grants')
}

/** Write one record file under its id. */
async function write(root: string, record: unknown, fileName?: string): Promise<void> {
  await mkdir(root, { recursive: true })
  const name = fileName ?? (typeof record === 'object' && record !== null && 'id' in record
    ? String(record.id) + '.json'
    : 'unnamed.json')
  await writeFile(join(root, name), typeof record === 'string' ? record : JSON.stringify(record))
}

/** A valid record with the given fields replaced. */
function grant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'engagement-1',
    name: 'Internal lab',
    scope: 'lab',
    targets: ['10.0.0.0/24'],
    actions: ['scan'],
    window: { from: '2026-01-01T00:00:00Z', to: '2026-12-31T23:59:59Z' },
    ...overrides,
  }
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

describe('readGrants', () => {
  it('reads nothing from an absent directory', async () => {
    const skipped: string[] = []
    expect(await readGrants(await store(), 200, (file) => { skipped.push(file) })).toEqual([])
    expect(skipped).toEqual([])
  })

  it('returns a valid record with its passed-through fields', async () => {
    const root = await store()
    await write(root, grant({
      backends: ['debian-ops'],
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'full',
    }))
    expect(await readGrants(root, 200, () => {})).toEqual([{
      id: 'engagement-1',
      name: 'Internal lab',
      scope: 'lab',
      targets: ['10.0.0.0/24'],
      actions: ['scan'],
      window: { from: '2026-01-01T00:00:00Z', to: '2026-12-31T23:59:59Z' },
      backends: ['debian-ops'],
      egressPolicy: { requireNonHostEgress: true },
      evidencePolicy: 'full',
    }])
  })

  it('reads a stage-to-entry mapping and rejects one that names an unknown action or an empty entry', async () => {
    const root = await store()
    await write(root, grant({ proxyEntries: { recon: 'airport-1', exploit: 'resi-2' } }))
    expect((await readGrants(root, 200, () => {}))[0]?.proxyEntries).toEqual({ recon: 'airport-1', exploit: 'resi-2' })

    const bad = await store()
    await write(bad, grant({ id: 'a', proxyEntries: { enumerate: 'airport-1' } }))
    await write(bad, grant({ id: 'b', proxyEntries: { recon: '' } }))
    await write(bad, grant({ id: 'c', proxyEntries: ['recon'] }))
    const reasons: string[] = []
    expect(await readGrants(bad, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect(reasons).toHaveLength(3)
    expect(reasons.some(reason => reason.includes('the field "proxyEntries" holds a key that is not one of recon, scan, exploit, lateral'))).toBe(true)
    expect(reasons.some(reason => reason.includes('the field "proxyEntries.recon" is not a non-empty string'))).toBe(true)
    expect(reasons.some(reason => reason.includes('the field "proxyEntries" is not an object'))).toBe(true)
  })

  it('skips a file that is not JSON, an object, or whose id differs from its name', async () => {
    const root = await store()
    await write(root, '{ not json', 'broken.json')
    await write(root, ['array'], 'array.json')
    await write(root, grant({ id: 'other' }), 'engagement-1.json')
    const reasons: string[] = []
    expect(await readGrants(root, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect([...reasons].sort()).toEqual([
      'the field "id" does not match the file name',
      'the record is not a JSON object',
      'the record is not valid JSON',
    ].sort())
  })

  it('rejects a record with one malformed target entry as a whole', async () => {
    const root = await store()
    await write(root, grant({ targets: ['10.0.0.0/24', 'not a host'] }))
    const reasons: string[] = []
    expect(await readGrants(root, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect(reasons[0]).toContain('the field "targets" holds an entry that is not an IP address, a CIDR block, or a domain name')
  })

  it('rejects a record whose window is malformed, half-declared, impossible, or inverted', async () => {
    const root = await store()
    await write(root, grant({ id: 'b', window: { from: 'Dec 8 2026', to: '2026-12-31T23:59:59Z' } }))
    await write(root, grant({ id: 'c', window: { from: '2026-02-31T00:00:00Z', to: '2026-12-31T23:59:59Z' } }))
    await write(root, grant({ id: 'd', window: { from: '2026-12-31T23:59:59Z', to: '2026-01-01T00:00:00Z' } }))
    await write(root, grant({ id: 'e', window: { from: '2026-01-01T00:00:00Z' } }))
    await write(root, grant({ id: 'f', window: { to: '2026-12-31T23:59:59Z' } }))
    await write(root, grant({ id: 'g', window: {} }))
    await write(root, grant({ id: 'h', window: '2026-01-01T00:00:00Z' }))
    await write(root, grant({ id: 'i', window: null }))
    await write(root, grant({ id: 'j', window: ['2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z'] }))
    const reasons: string[] = []
    expect(await readGrants(root, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect([...reasons].sort()).toEqual([
      'the field "window" does not hold two ISO-8601 instants',
      'the field "window" does not hold two ISO-8601 instants',
      'the field "window" does not hold two ISO-8601 instants',
      'the field "window" does not hold two ISO-8601 instants',
      'the field "window" does not hold two ISO-8601 instants',
      'the field "window" does not start before it ends',
      'the field "window" is not an object',
      'the field "window" is not an object',
      'the field "window" is not an object',
    ].sort())
  })

  it('reads a record that declares no window', async () => {
    const root = await store()
    await write(root, grant({ id: 'open', window: undefined }))
    expect(await readGrants(root, 200, () => {})).toEqual([{
      id: 'open',
      name: 'Internal lab',
      scope: 'lab',
      targets: ['10.0.0.0/24'],
      actions: ['scan'],
    }])
  })

  it('rejects a record with an unknown scope, an empty action list, or an unknown action', async () => {
    const root = await store()
    await write(root, grant({ id: 'a', scope: 'dmz' }))
    await write(root, grant({ id: 'b', actions: [] }))
    await write(root, grant({ id: 'c', actions: ['scan', 'phish'] }))
    const reasons: string[] = []
    expect(await readGrants(root, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect(reasons).toHaveLength(3)
    expect(reasons.filter(reason => reason.startsWith('the field "scope"'))).toHaveLength(1)
    expect(reasons.filter(reason => reason === 'the field "actions" is not a non-empty array of recon, scan, exploit, lateral')).toHaveLength(2)
  })

  it('rejects a record whose passed-through fields have the wrong type', async () => {
    const root = await store()
    await write(root, grant({ id: 'a', backends: ['debian-ops', 7] }))
    await write(root, grant({ id: 'b', egressPolicy: { requireNonHostEgress: 'yes' } }))
    await write(root, grant({ id: 'c', evidencePolicy: 3 }))
    const reasons: string[] = []
    expect(await readGrants(root, 200, (_file, reason) => { reasons.push(reason) })).toEqual([])
    expect([...reasons].sort()).toEqual([
      'the field "backends" is not an array of non-empty strings',
      'the field "egressPolicy.requireNonHostEgress" is not a boolean',
      'the field "evidencePolicy" is not a string',
    ].sort())
  })

  it('keeps the valid records when another record is rejected', async () => {
    const root = await store()
    await write(root, grant({ id: 'good' }))
    await write(root, grant({ id: 'bad', targets: [] }))
    const skipped: string[] = []
    const grants = await readGrants(root, 200, (file) => { skipped.push(file) })
    expect(grants.map(grant => grant.id)).toEqual(['good'])
    expect(skipped).toEqual(['bad.json'])
  })

  it('ignores files that are not grant records', async () => {
    const root = await store()
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'notes.txt'), 'not a grant')
    await writeFile(join(root, '.json'), '{}')
    await mkdir(join(root, 'folder.json'))
    expect(await readGrants(root, 200, () => {})).toEqual([])
  })

  it('caps the result at the newest files and reports the cap', async () => {
    const root = await store()
    await mkdir(root, { recursive: true })
    for (const [index, id] of ['oldest', 'middle', 'newest'].entries()) {
      const file = join(root, id + '.json')
      await writeFile(file, JSON.stringify(grant({ id })))
      const at = new Date(Date.UTC(2026, 0, 1 + index))
      await utimes(file, at, at)
    }
    const skipped: string[] = []
    const grants = await readGrants(root, 2, (file) => { skipped.push(file) })
    expect(grants.map(grant => grant.id)).toEqual(['newest', 'middle'])
    expect(skipped).toEqual(['*'])
  })

  it('skips an oversized record without reading it', async () => {
    const root = await store()
    await write(root, grant({ id: 'small' }))
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'huge.json'), JSON.stringify(grant({ id: 'huge', name: 'x'.repeat(MAX_GRANT_FILE_BYTES) })))
    const reasons: string[] = []
    const grants = await readGrants(root, 200, (file, reason) => { reasons.push(file + ': ' + reason) })
    expect(grants.map(grant => grant.id)).toEqual(['small'])
    expect(reasons).toEqual(['huge.json: the record is larger than ' + String(MAX_GRANT_FILE_BYTES) + ' bytes'])
  })
})
