/**
 * The POC knowledge base over a real Cordis tree, the real ledger store, and
 * scratch corpora: the FTS5 probe and its refusal, the library layer's ordering
 * and bounds, the read-only playbook and nuclei layers with their bounds and
 * their refusal to follow a link out of the configured directory, and the
 * evidence-gated backfill.
 */
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import CinlanSecurityStore from '@cinlan/clh-cinlan-security-store'
import CinlanSecurityPocKb from '../src/index.ts'
import type { Config } from '../src/index.ts'
import { SecurityPocKbError } from '../src/errors.ts'
import { assertFts5 } from '../src/fts-probe.ts'

const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** The bounds every case runs under unless it overrides one. */
const DEFAULTS: Config = {
  playbookPaths: [],
  maxPlaybookFiles: 100,
  maxCorpusFileBytes: 4096,
  maxResults: 10,
  corpusTtlMs: 600_000,
  fts5: 'probe',
  redactPatterns: [],
}

/** One scratch directory the case owns. */
async function scratch(prefix: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), prefix))
  roots.push(directory)
  return directory
}

/** One Host whose Harness home is a scratch directory, with the store and the POC service mounted. */
async function harness(
  config: Partial<Config> = {},
  store: Record<string, unknown> = {},
): Promise<{ home: string; ctx: Context; service: CinlanSecurityPocKb }> {
  const home = await scratch('clh-security-poc-home-')
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = home
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(CinlanSecurityStore, { busyTimeoutMs: 5000, maxPageSize: 200, maxBodyBytes: 262_144, ...store })
  await ctx.plugin(CinlanSecurityPocKb, { ...DEFAULTS, ...config })
  const service = ctx.get('securityPocKb')
  if (service === undefined) throw new Error('the service did not register')
  await ctx.securityStore.createEngagement({ id: 'lab', name: 'Lab', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
  return { home, ctx, service }
}

/** One observed evidence row of the lab engagement, or of another one. */
async function observed(ctx: Context, operation: string, engagementId = 'lab'): Promise<string> {
  const written = await ctx.securityStore.recordEvidence({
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

/** The code one failure carries. */
function codeOf(error: unknown): string | undefined {
  return error instanceof SecurityPocKbError ? error.code : undefined
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('the FTS5 probe', () => {
  it('creates an FTS5 table on this runtime and refuses a runtime that cannot', async () => {
    expect(() => { assertFts5('probe') }).not.toThrow()

    const ctx = new Context()
    contexts.push(ctx)
    let thrown: unknown
    try {
      new CinlanSecurityPocKb(ctx, { ...DEFAULTS, fts5: 'unavailable' })
    } catch (error: unknown) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(SecurityPocKbError)
    expect(codeOf(thrown)).toBe('SECURITY_POC_FTS_UNAVAILABLE')
  })

  it('refuses a relative corpus path and an unknown full-text mode at load', () => {
    const cases: readonly { readonly config: Config; readonly code: string }[] = [
      { config: { ...DEFAULTS, playbookPaths: ['relative/playbooks'] }, code: 'SECURITY_POC_INVALID_ARGS' },
      { config: { ...DEFAULTS, nucleiTemplatesPath: 'templates' }, code: 'SECURITY_POC_INVALID_ARGS' },
      { config: { ...DEFAULTS, fts5: 'maybe' }, code: 'SECURITY_POC_INVALID_ARGS' },
    ]
    for (const { config, code } of cases) {
      // One context per case: a constructor that refuses has already registered its service name.
      const ctx = new Context()
      contexts.push(ctx)
      let thrown: unknown
      try {
        new CinlanSecurityPocKb(ctx, config)
      } catch (error: unknown) {
        thrown = error
      }
      expect(codeOf(thrown)).toBe(code)
    }
  })
})

describe('the library layer', () => {
  it('lists the fingerprint binding before the text match, exposes the counts, and bounds the hits', async () => {
    const { service } = await harness()
    const bound = await service.recordPoc({
      target: '10.0.0.5',
      title: 'SSH banner injection', body: 'craft a banner and read the output', kind: 'exp',
      fingerprint: 'openssh 8.2 banner', tags: ['ssh'],
    })
    const textOnly = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Banner notes', body: 'the ssh banner is parsed by a shell', kind: 'poc',
      fingerprint: 'openssh 8.9 banner',
    })
    const reusable = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Generic banner probe', body: 'probe the banner of any ssh service', kind: 'template',
      fingerprint: 'openssh 8.2 banner', engagementId: 'lab',
    })

    const hits = await service.search({ fingerprint: 'openssh 8.2 banner', query: 'banner' })
    // Two records share the fingerprint and were written in the same instant, so their own order is not promised.
    expect(hits.results.map(hit => hit.layer === 'library' ? hit.match : hit.layer)).toEqual(['fingerprint', 'fingerprint', 'text'])
    const bound2 = hits.results.slice(0, 2).map(hit => hit.layer === 'library' ? hit.pocId : '').sort()
    expect(bound2).toEqual([bound.id, reusable.id].sort())
    const third = hits.results[2]
    expect(third?.layer === 'library' ? third.pocId : '').toBe(textOnly.id)
    const first = hits.results[0]
    expect(first?.layer === 'library' ? first.reliability : undefined).toEqual({ workedCount: 0, failedCount: 0 })
    expect(hits.skipped.map(note => note.layer)).toEqual(['playbook', 'nuclei'])
    expect(hits.truncated).toEqual([])

    expect((await service.search({ query: 'shell' })).results.map(hit => hit.layer === 'library' ? hit.pocId : '')).toEqual([textOnly.id])
    expect((await service.search({ kind: 'template' })).results.map(hit => hit.layer === 'library' ? hit.pocId : '')).toEqual([reusable.id])
    expect((await service.search({ limit: 2 })).results).toHaveLength(2)

    for (const [input, code] of [
      [{ limit: 0 }, 'SECURITY_POC_INVALID_ARGS'],
      [{ limit: 11 }, 'SECURITY_POC_INVALID_ARGS'],
      [{ kind: 'nope' as never }, 'SECURITY_POC_INVALID_ARGS'],
      [{ fingerprint: '  ' }, 'SECURITY_POC_INVALID_ARGS'],
    ] as const) {
      await expect(service.search(input)).rejects.toMatchObject({ code })
    }
    expect(bound.tags).toEqual(['ssh'])
  })
})

describe('the playbook layer', () => {
  /** A corpus directory with two readable files and a link that leads outside it. */
  async function corpus(): Promise<{ directory: string; outside: string }> {
    const directory = await scratch('clh-security-poc-playbook-')
    const outside = await scratch('clh-security-poc-outside-')
    await writeFile(join(directory, 'banner.md'), '# Banner injection\n\ncraft the ssh banner payload and read the reply\n')
    await writeFile(join(directory, 'notes.yml'), 'name: Banner notes\nbody: the banner is parsed by a shell\n')
    await writeFile(join(outside, 'secret.md'), '# Outside\n\nthe banner payload lives outside the configured directory\n')
    await symlink(outside, join(directory, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
    return { directory, outside }
  }

  it('indexes the configured files, never follows a link out of the directory, and writes nothing', async () => {
    const { directory } = await corpus()
    const before = await Promise.all(['banner.md', 'notes.yml'].map(async (name) => {
      const path = join(directory, name)
      const info = await stat(path)
      return { path, mtime: info.mtimeMs, text: await readFile(path, 'utf8') }
    }))
    const { service } = await harness({ playbookPaths: [directory] })

    const found = await service.search({ query: 'banner payload' })
    const paths = found.results.map(hit => hit.layer === 'playbook' ? hit.path : '')
    expect(paths).toEqual([join(directory, 'banner.md')])
    const hit = found.results[0]
    expect(hit?.layer === 'playbook' ? hit.title : '').toBe('Banner injection')
    expect(hit?.layer === 'playbook' ? hit.snippet : '').toContain('craft the ssh banner payload')
    expect(found.results.some(entry => entry.layer === 'playbook' && entry.path.includes('secret.md'))).toBe(false)
    expect(found.skipped.map(note => note.layer)).toEqual(['nuclei'])

    const after = await Promise.all(before.map(async (entry) => {
      const info = await stat(entry.path)
      return { path: entry.path, mtime: info.mtimeMs, text: await readFile(entry.path, 'utf8') }
    }))
    expect(after).toEqual(before)
  })

  it('skips a layer whose directory does not exist and leaves the other layers answering', async () => {
    const missing = join(await scratch('clh-security-poc-missing-'), 'nope')
    const { service } = await harness({ playbookPaths: [missing] })
    await service.recordPoc({ target: '10.0.0.5', title: 'Banner injection', body: 'craft the banner payload', kind: 'exp', fingerprint: 'openssh 8.2' })

    const found = await service.search({ query: 'banner payload' })
    expect(found.results.map(hit => hit.layer)).toEqual(['library'])
    expect(found.skipped.map(note => note.layer)).toEqual(['playbook', 'nuclei'])
    expect(found.skipped[0]?.reason ?? '').toContain('could not be read')
    expect(found.skipped[1]?.reason ?? '').toContain('no nuclei templates path is configured')
  })

  it('cuts the corpus at its file and byte bounds and says so', async () => {
    const directory = await scratch('clh-security-poc-bounds-')
    await writeFile(join(directory, 'a.md'), '# A\nbanner payload\n')
    await writeFile(join(directory, 'b.md'), '# B\nbanner payload in a much longer file that the bound cuts\n')
    const { service } = await harness({ playbookPaths: [directory], maxPlaybookFiles: 1, maxCorpusFileBytes: 16 })

    const found = await service.search({ query: 'banner' })
    expect(found.results).toHaveLength(1)
    expect(found.results[0]).toMatchObject({ layer: 'playbook', path: join(directory, 'a.md'), truncated: true })
    expect(found.truncated.map(note => note.layer)).toEqual(['playbook'])
  })

  it('rebuilds the index after it is invalidated and after its lifetime', async () => {
    const directory = await scratch('clh-security-poc-ttl-')
    await writeFile(join(directory, 'a.md'), '# A\n\nbanner payload\n')
    const { service } = await harness({ playbookPaths: [directory], corpusTtlMs: 0 })
    expect((await service.search({ query: 'banner' })).results).toHaveLength(1)

    await writeFile(join(directory, 'b.md'), '# B\n\nbanner payload\n')
    expect((await service.search({ query: 'banner' })).results).toHaveLength(2)

    const cached = await harness({ playbookPaths: [directory] })
    expect((await cached.service.search({ query: 'banner' })).results).toHaveLength(2)
    await writeFile(join(directory, 'c.md'), '# C\n\nbanner payload\n')
    expect((await cached.service.search({ query: 'banner' })).results).toHaveLength(2)
    cached.service.invalidateCorpus()
    expect((await cached.service.search({ query: 'banner' })).results).toHaveLength(3)
  })
})

describe('the nuclei layer', () => {
  it('indexes a template by its id and leaves a file it cannot read out of the index', async () => {
    const directory = await scratch('clh-security-poc-nuclei-')
    await writeFile(join(directory, 'cve.yaml'), [
      'id: CVE-2026-0001',
      'info:',
      '  name: Banner injection in the ssh service',
      '  author: someone',
      '  severity: critical',
      '  tags: cve, ssh, rce',
      'requests:',
      '  - method: GET',
      '',
    ].join('\n'))
    await writeFile(join(directory, 'broken.yaml'), 'requests:\n  - method: GET\n')
    const { service } = await harness({ nucleiTemplatesPath: directory })

    const found = await service.search({ query: 'banner' })
    expect(found.results).toEqual([{
      layer: 'nuclei',
      id: 'CVE-2026-0001',
      name: 'Banner injection in the ssh service',
      severity: 'critical',
      tags: ['cve', 'ssh', 'rce'],
      path: join(directory, 'cve.yaml'),
    }])
    expect(found.skipped.map(note => note.layer)).toEqual(['playbook'])
    expect(found.results.some(hit => hit.layer === 'nuclei' && hit.id === 'CVE-2026-0001')).toBe(true)
  })
})

describe('redaction before the write', () => {
  it('stores the placeholders instead of the hosts, accounts, tokens, and hashes a record carries', async () => {
    const { service } = await harness()
    const record = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Banner injection on 10.0.0.5:2222',
      body: 'curl https://admin:hunter2@shop.example.com:8443/ -H "Authorization: Bearer abcdefgh12345678"',
      kind: 'exp',
      fingerprint: 'openssh 8.2 banner',
      tags: ['ssh 10.0.0.5', 'shop.example.com'],
      source: 'https://intranet.example.com/poc',
    })
    expect(record.title).toBe('Banner injection on {target_ip}:{port}')
    expect(record.body).toContain('https://{username}:{password}@{target_domain}:{port}/')
    expect(record.body).toContain('Bearer {token}')
    expect(record.body).not.toContain('hunter2')
    expect(record.body).not.toContain('abcdefgh12345678')
    expect(record.body).not.toContain('shop.example.com')
    expect(record.tags).toEqual(['ssh {target_ip}', '{target_domain}'])
    // The fingerprint is stored as written, so a search still matches it exactly.
    expect(record.fingerprint).toBe('openssh 8.2 banner')
    expect((await service.search({ fingerprint: 'openssh 8.2 banner' })).results).toHaveLength(1)
  })

  it('withholds a value that still looks like a credential, and applies the deployment rules', async () => {
    const { service } = await harness({
      redactPatterns: [{ pattern: 'INTERNAL-\\d+', placeholder: '{internal_id}' }],
    })
    const key = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Key material',
      body: '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAKj3GZ0h\n-----END RSA PRIVATE KEY-----',
      kind: 'exp',
      fingerprint: 'openssh 8.2 banner',
    })
    expect(key.body).toBe('{redacted}')

    const custom = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Ticket INTERNAL-4711',
      body: 'use ticket INTERNAL-4711 against the portal',
      kind: 'poc',
      fingerprint: 'openssh 8.2 banner',
    })
    expect(custom.title).toBe('Ticket {internal_id}')
    expect(custom.body).toBe('use ticket {internal_id} against the portal')
  })

  it('leaves a text with spaces and quotes intact and refuses a fingerprint that carries a credential', async () => {
    const { service } = await harness()
    const plain = await service.recordPoc({
      target: '10.0.0.5',
      title: 'Quoted steps',
      body: 'send "GET /a b" with header \'X-Custom: y\' and a trailing space ',
      kind: 'poc',
      fingerprint: 'openssh 8.2 banner',
    })
    expect(plain.body).toBe('send "GET /a b" with header \'X-Custom: y\' and a trailing space ')

    for (const fingerprint of ['password=hunter2secret', '-----BEGIN OPENSSH PRIVATE KEY-----']) {
      await expect(service.recordPoc({
        target: '10.0.0.5', title: 'Banner', body: 'payload', kind: 'exp', fingerprint,
      })).rejects.toMatchObject({ code: 'SECURITY_POC_INVALID_ARGS' })
    }
  })
})

describe('the backfill', () => {
  it('records a use only with observed evidence of the same engagement, and exposes the counts', async () => {
    const { ctx, service } = await harness()
    await ctx.securityStore.createEngagement({ id: 'other', name: 'Other', status: 'active', createdAt: '2026-01-01T00:00:00.000Z' })
    const record = await service.recordPoc({ target: '10.0.0.5', title: 'Banner injection', body: 'craft the banner payload', kind: 'exp', fingerprint: 'openssh 8.2' })
    const evidence = await observed(ctx, 'shell')
    const foreign = await observed(ctx, 'shell-other', 'other')
    const claimed = await ctx.securityStore.recordEvidence({
      engagementId: 'lab', target: '10.0.0.5', operation: 'banner', parameters: '-', result: 'banner seen',
      confidence: 'claimed', source: 'subagent-report', createdAt: '2026-01-01T00:00:00.000Z',
    })

    /** One backfill against the stored record. */
    const use = (overrides: Record<string, unknown> = {}) => ({
      pocId: record.id, engagementId: 'lab', target: '10.0.0.5', outcome: 'worked' as const, evIds: [evidence], ...overrides,
    })

    for (const [overrides, code] of [
      [{ evIds: [claimed.record.id] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ evIds: [] }, 'SECURITY_POC_INVALID_ARGS'],
      [{ evIds: [foreign] }, 'SECURITY_STORE_POC_USE_INVALID'],
      [{ outcome: 'maybe' }, 'SECURITY_POC_INVALID_ARGS'],
      [{ target: 'https://10.0.0.5/' }, 'SECURITY_POC_INVALID_ARGS'],
      [{ pocId: 'poc_missing' }, 'SECURITY_STORE_POC_UNKNOWN'],
    ] as const) {
      await expect(service.backfill(use(overrides))).rejects.toMatchObject({ code })
    }

    const worked = await service.backfill(use({ grantId: 'g-1' }))
    expect(worked.use).toMatchObject({ pocId: record.id, outcome: 'worked', grantId: 'g-1' })
    expect(worked.poc).toMatchObject({ workedCount: 1, failedCount: 0 })
    await service.backfill(use({ outcome: 'failed' }))
    const partial = await service.backfill(use({ outcome: 'partial' }))
    expect(partial.poc).toMatchObject({ workedCount: 1, failedCount: 1 })

    const found = await service.search({ fingerprint: 'openssh 8.2' })
    const hit = found.results[0]
    expect(hit?.layer === 'library' ? hit.reliability : undefined).toEqual({
      workedCount: 1, failedCount: 1, lastUsedAt: partial.poc.lastUsedAt,
    })
  })
})
