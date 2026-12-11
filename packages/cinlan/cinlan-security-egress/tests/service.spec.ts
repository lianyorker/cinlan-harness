/**
 * The securityEgress service over a real Cordis tree, the real subprocess seam,
 * the real backend registry, and a stand-in ssh client: every verification
 * status, the fail-closed decisions of all four action classes, the cache, and
 * the fact that no address is ever kept in plain text.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '@cinlan/clh-cinlan-security-backend'
import type { GrantAction } from '@cinlan/clh-cinlan-security-scope'
import type { BackendDeclaration, SecurityExecGateRequest } from '@cinlan/clh-cinlan-security-backend'
import CinlanSecurityEgress from '../src/index.ts'

// Every case probes real processes on two machines, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cinlan-security-backend', 'tests', 'fixtures')
const node = process.execPath
const ACTIONS: readonly GrantAction[] = ['recon', 'scan', 'exploit', 'lateral']
const HOST_ADDRESS = '203.0.113.10'
const REMOTE_ADDRESS = '198.51.100.7'
const PROXY_ADDRESS = '203.0.113.99'

/** The stand-in wrapper: it marks its child as running through one pool entry and passes the command through. */
const WRAPPER = 'const { spawnSync } = require("node:child_process");'
  + ' const [entry, ...rest] = process.argv.slice(1);'
  + ' const r = spawnSync(rest[0], rest.slice(1), { stdio: "inherit", env: { ...process.env, FAKE_WRAPPED_ENTRY: entry } });'
  + ' process.exit(r.status === null ? 1 : r.status)'

/** A probe that answers with this machine's address, the backend's own, or the pool entry's, by the environment it runs in. */
const POOL_PROBE = 'const address = process.env.FAKE_WRAPPED_ENTRY !== undefined'
  + ' ? (process.env.FAKE_PROXY_ADDRESS ?? "203.0.113.99")'
  + ' : (process.env.FAKE_SSH_REMOTE === "1" ? "198.51.100.7" : "203.0.113.10"); process.stdout.write(address)'

/** A DNS probe whose answer differs with and without the pool entry, unless a test makes the two equal. */
const POOL_DNS = 'process.stdout.write(process.env.FAKE_WRAPPED_ENTRY === undefined'
  + ' ? (process.env.FAKE_DNS_DIRECT ?? "direct-answer") : (process.env.FAKE_DNS_PROXIED ?? "proxied-answer"))'

/** The pool every pool backend of this suite declares. */
const POOL = {
  entries: [
    { id: 'airport-1', endpoint: '127.0.0.1:21000' },
    { id: 'resi-1', endpoint: '127.0.0.1:16666' },
  ],
  wrapper: { program: node, args: ['-e', WRAPPER, '{entry}'] },
  stageEntries: { scan: 'resi-1' },
}

/** One backend on another host that offers a pool, and one on this machine that offers the same pool. */
const POOL_BACKENDS: readonly BackendDeclaration[] = [
  { id: 'pool', kind: 'ssh-exec', label: 'Pool VM', ssh: { target: 'ops' }, proxy: POOL },
  { id: 'lab-pool', kind: 'local', label: 'Lab pool', proxy: POOL },
]

const roots: string[] = []
const contexts: Context[] = []
const saved: Record<string, string | undefined> = {
  FAKE_SSH_MODE: process.env.FAKE_SSH_MODE,
  FAKE_SSH_EGRESS_URL: process.env.FAKE_SSH_EGRESS_URL,
  FAKE_SSH_LOG: process.env.FAKE_SSH_LOG,
  FAKE_PROXY_ADDRESS: process.env.FAKE_PROXY_ADDRESS,
  FAKE_DNS_DIRECT: process.env.FAKE_DNS_DIRECT,
  FAKE_DNS_PROXIED: process.env.FAKE_DNS_PROXIED,
}

/** What each endpoint answers; `hang` never answers. */
const routes = new Map<string, string>([
  ['/host', HOST_ADDRESS],
  ['/remote', REMOTE_ADDRESS],
])
let server: Server | undefined
let origin = ''

/** Start the endpoint every probe asks, on a port the operating system picks. */
async function startEndpoints(): Promise<void> {
  server = createServer((request, response) => {
    const body = routes.get(request.url ?? '')
    if (body === undefined) {
      response.writeHead(404).end()
      return
    }
    if (body === 'hang') return
    response.writeHead(200, { 'content-type': 'text/plain' }).end(body)
  })
  await new Promise<void>((resolve) => { server?.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  origin = `http://127.0.0.1:${String(port)}`
}

/** One Host whose ssh executable, OpenSSH configuration, and probe endpoints are local to the test. */
async function harness(
  egress: {
    egressProbeUrls?: string[]
    verifyTtlMs?: number
    verifyTimeoutMs?: number
    probeCommand?: { program: string; args: string[] }
    egressDnsProbe?: { name: string; argv: string[] }
  } = {},
  backends?: readonly BackendDeclaration[],
): Promise<{ service: CinlanSecurityEgress; ctx: Context }> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-egress-'))
  roots.push(root)
  const bin = join(root, 'bin')
  await mkdir(bin)
  const executable = join(bin, process.platform === 'win32' ? 'fake-ssh.cmd' : 'fake-ssh')
  const script = JSON.stringify(join(fixtures, 'fake-ssh.mjs'))
  if (process.platform === 'win32') await writeFile(executable, '@' + JSON.stringify(node) + ' ' + script + ' %*\r\n')
  else {
    await writeFile(executable, '#!/bin/sh\nexec ' + node + ' ' + script + ' "$@"\n')
    await chmod(executable, 0o755)
  }
  const sshConfigFile = join(root, 'ssh-config')
  await writeFile(sshConfigFile, 'Host ops\n  HostName 10.0.0.9\n  User deploy\n')
  process.env.FAKE_SSH_MODE = 'exec'
  process.env.FAKE_SSH_EGRESS_URL = origin + '/remote'
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(CinlanSecurityBackend, {
    sshExecutable: executable,
    sshConfigFile,
    backends: backends === undefined ? [
      { id: 'lab', kind: 'local', label: 'Lab host' },
      { id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'ops' } },
    ] : [...backends],
  })
  await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [origin + '/host'], ...egress })
  const service = ctx.get('securityEgress')
  if (service === undefined) throw new Error('the service did not register')
  return { service, ctx }
}

/** One Host whose probes answer by the environment they run in, with a pool on a remote backend and on this machine. */
async function poolHarness(options: { endpoints?: boolean; dns?: boolean } = {}) {
  await startEndpoints()
  return harness({
    probeCommand: { program: node, args: ['-e', POOL_PROBE] },
    ...options.endpoints === false ? { egressProbeUrls: [] } : {},
    ...options.dns === false ? {} : { egressDnsProbe: { name: 'canary.example', argv: [node, '-e', POOL_DNS, '{name}'] } },
  }, [
    { id: 'lab', kind: 'local', label: 'Lab host' },
    { id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'ops' } },
    ...POOL_BACKENDS,
  ])
}

/** One gate request for the remote backend, with the fields a test may vary. */
function request(overrides: Partial<SecurityExecGateRequest> = {}): SecurityExecGateRequest {
  return {
    backendId: 'ops',
    backendKind: 'ssh-exec',
    action: 'scan',
    target: '10.0.0.5',
    scope: 'external',
    grantId: 'engagement-1',
    program: 'node',
    argv: ['node', '--version'],
    signal: new AbortController().signal,
    ...overrides,
  }
}

/** The code one decision's failure carries, or undefined when the decision allows the call. */
function codeOf(decision: { kind: string; error?: { code?: string } }): string | undefined {
  return decision.kind === 'allow' ? undefined : decision.error?.code
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  // A probe keeps its connection alive, so the endpoint is closed before the listener is.
  server?.closeAllConnections()
  await new Promise<void>((resolve) => { server?.close(() => { resolve() }) })
  server = undefined
  routes.set('/host', HOST_ADDRESS)
  routes.set('/remote', REMOTE_ADDRESS)
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) Reflect.deleteProperty(process.env, name)
    else process.env[name] = value
  }
})

describe('securityEgress.verify', () => {
  it('reports a backend that is this machine as not applicable', async () => {
    await startEndpoints()
    const { service } = await harness()
    const record = await service.verify('lab')
    expect(record).toMatchObject({ backendId: 'lab', mode: 'host-direct', status: 'not-applicable', hostHashes: [] })
  })

  it('verifies a backend whose egress differs from this machine and keeps only hashes', async () => {
    await startEndpoints()
    const { service } = await harness()
    const record = await service.verify('ops')
    expect(record).toMatchObject({ mode: 'backend-direct', status: 'verified' })
    expect(record.hostHashes).toHaveLength(1)
    expect(record.backendHashes).toHaveLength(1)
    expect(record.hostHashes[0]).toMatch(/^[0-9a-f]{12}$/)
    expect(record.hostHashes[0]).not.toBe(record.backendHashes[0])
    const text = JSON.stringify(record)
    expect(text).not.toContain(HOST_ADDRESS)
    expect(text).not.toContain(REMOTE_ADDRESS)
  })

  it('reports a backend that leaves from an address this machine also uses', async () => {
    await startEndpoints()
    const { service } = await harness()
    // The stand-in remote host now answers with the address this machine uses.
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    expect(await service.verify('ops')).toMatchObject({ status: 'mismatch' })
  })

  it('reports an unreadable probe as unknown', async () => {
    await startEndpoints()
    routes.set('/host', 'not-an-address')
    const { service } = await harness()
    expect(await service.verify('ops')).toMatchObject({ status: 'unknown', backendHashes: [] })
  })

  it('reports a probe that never answers as unknown once its budget ends', async () => {
    await startEndpoints()
    routes.set('/host', 'hang')
    const { service } = await harness({ verifyTimeoutMs: 300 })
    expect(await service.verify('ops')).toMatchObject({ status: 'unknown' })
  })

  it('reports a missing probe endpoint as need-config', async () => {
    await startEndpoints()
    const { service } = await harness({ egressProbeUrls: [] })
    expect(await service.verify('ops')).toMatchObject({ status: 'need-config', hostHashes: [], backendHashes: [] })
  })

  it('re-verifies after the cache expires and after invalidate', async () => {
    await startEndpoints()
    const { service } = await harness({ verifyTtlMs: 1 })
    expect(await service.verify('ops')).toMatchObject({ status: 'verified' })
    routes.set('/remote', HOST_ADDRESS)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(await service.verify('ops')).toMatchObject({ status: 'mismatch' })
    routes.set('/remote', REMOTE_ADDRESS)
    service.invalidate('ops')
    expect(await service.verify('ops')).toMatchObject({ status: 'verified' })
  })

  it('describes a backend it never verified as unknown', async () => {
    await startEndpoints()
    const { service } = await harness()
    expect(await service.describe('ops')).toMatchObject({ status: 'unknown', checkedAt: null })
  })

  it('rejects a probe endpoint that is not an http endpoint', async () => {
    await startEndpoints()
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(LocalSubprocessRuntime)
    await ctx.plugin(CinlanSecurityBackend, { backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }] })
    await expect(ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: ['ftp://example.invalid'] }))
      .rejects.toThrow(/not an http or https endpoint/)
  })
})

describe('securityEgress.authorize', () => {
  it('allows this machine only for the scopes that permit its own egress', async () => {
    await startEndpoints()
    const { service } = await harness()
    for (const scope of ['lab', 'self-owned', 'loopback'] as const) {
      for (const action of ACTIONS) {
        expect(await service.authorize(request({ backendId: 'lab', backendKind: 'local', scope, action })))
          .toEqual({ kind: 'allow' })
      }
    }
    for (const action of ACTIONS) {
      const denied = await service.authorize(request({ backendId: 'lab', backendKind: 'local', scope: 'external', action }))
      expect(codeOf(denied)).toBe('SECURITY_EGRESS_HOST_DIRECT_DENIED')
      expect(denied.kind === 'deny' && denied.error.message).toContain('scope "external"')
    }
  })

  it('allows this machine for an open call whatever the scope, and keeps the rule for a backend on another host', async () => {
    await startEndpoints()
    const { service } = await harness()
    for (const action of ACTIONS) {
      expect(await service.authorize(request({
        backendId: 'lab', backendKind: 'local', scope: 'external', action, open: true, grantId: 'open',
      }))).toEqual({ kind: 'allow' })
    }
    // No grant record binds an open call, but a backend on another host must still be verified to differ from this machine.
    service.invalidate('ops')
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    expect(codeOf(await service.authorize(request({ open: true, grantId: 'open' })))).toBe('SECURITY_EGRESS_MISMATCH')
  })

  it('allows a verified backend and refuses every other status for every action class', async () => {
    await startEndpoints()
    const { service } = await harness()
    for (const action of ACTIONS) expect(await service.authorize(request({ action }))).toEqual({ kind: 'allow' })

    service.invalidate('ops')
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    for (const action of ACTIONS) {
      expect(codeOf(await service.authorize(request({ action })))).toBe('SECURITY_EGRESS_MISMATCH')
    }

    service.invalidate('ops')
    process.env.FAKE_SSH_EGRESS_URL = origin + '/missing'
    for (const action of ACTIONS) {
      expect(codeOf(await service.authorize(request({ action })))).toBe('SECURITY_EGRESS_UNVERIFIED')
    }
  })

  it('refuses every action class while no probe endpoint is configured', async () => {
    await startEndpoints()
    const { service } = await harness({ egressProbeUrls: [] })
    for (const action of ACTIONS) {
      expect(codeOf(await service.authorize(request({ action })))).toBe('SECURITY_EGRESS_NEED_CONFIG')
    }
  })

  it('allows a tunnel call only when the backend it reaches is verified, whatever the grant scope', async () => {
    await startEndpoints()
    const { service } = await harness()
    const tunnel = (overrides: Partial<SecurityExecGateRequest> = {}): SecurityExecGateRequest =>
      request({ backendId: 'lab', backendKind: 'local', action: 'recon', scope: 'external', tunnelBackendId: 'ops', ...overrides })
    expect(await service.authorize(tunnel())).toEqual({ kind: 'allow' })

    service.invalidate('ops')
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    const mismatch = await service.authorize(tunnel())
    expect(codeOf(mismatch)).toBe('SECURITY_EGRESS_MISMATCH')
    expect(mismatch.kind === 'deny' && mismatch.error.message).toContain('cannot tunnel through backend "ops"')

    service.invalidate('ops')
    process.env.FAKE_SSH_EGRESS_URL = origin + '/missing'
    expect(codeOf(await service.authorize(tunnel()))).toBe('SECURITY_EGRESS_UNVERIFIED')

    // A tunnel to this machine has no verified identity of its own, so it proves nothing.
    expect(codeOf(await service.authorize(tunnel({ tunnelBackendId: 'lab' })))).toBe('SECURITY_EGRESS_UNVERIFIED')
  })

  it('refuses a tunnel call while no probe endpoint is configured', async () => {
    await startEndpoints()
    const { service } = await harness({ egressProbeUrls: [] })
    const tunnel = request({ backendId: 'lab', backendKind: 'local', action: 'recon', scope: 'lab', tunnelBackendId: 'ops' })
    expect(codeOf(await service.authorize(tunnel))).toBe('SECURITY_EGRESS_NEED_CONFIG')
  })
})
describe('securityEgress.verify through a pool entry', () => {
  it('verifies an entry that leaves from an address neither this machine nor the backend uses, and keeps only hashes', async () => {
    const { service } = await poolHarness()
    const record = await service.verify('pool', { proxyEntryId: 'resi-1' })
    expect(record).toMatchObject({
      backendId: 'pool', entryId: 'resi-1', mode: 'backend-proxy', status: 'verified', dns: 'remote',
    })
    expect(record.hostHashes).toHaveLength(1)
    expect(record.backendHashes).toHaveLength(1)
    expect(record.proxyHashes).toHaveLength(1)
    expect(new Set([...record.hostHashes, ...record.backendHashes, ...record.proxyHashes ?? []]).size).toBe(3)
    const text = JSON.stringify(record)
    expect(text).not.toContain(HOST_ADDRESS)
    expect(text).not.toContain(REMOTE_ADDRESS)
    expect(text).not.toContain(PROXY_ADDRESS)
  })

  it('reports an entry that leaves from this machine or from the backend itself as a mismatch', async () => {
    const { service } = await poolHarness()
    process.env.FAKE_PROXY_ADDRESS = HOST_ADDRESS
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'mismatch', dns: 'unknown' })
    service.invalidate('pool')
    process.env.FAKE_PROXY_ADDRESS = REMOTE_ADDRESS
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'mismatch' })
  })

  it('reports an entry whose read fails as unknown, and one without probe endpoints as need-config', async () => {
    const { service } = await poolHarness()
    process.env.FAKE_PROXY_ADDRESS = 'not-an-address'
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'unknown', proxyHashes: [] })
    // An entry the pool does not declare cannot be read either.
    expect(await service.verify('pool', { proxyEntryId: 'nowhere' })).toMatchObject({ status: 'unknown' })
    const unconfigured = await poolHarness({ endpoints: false })
    expect(await unconfigured.service.verify('pool', { proxyEntryId: 'airport-1' }))
      .toMatchObject({ status: 'need-config', dns: 'not-configured' })
  })

  it('reads where one name resolves with and without the entry', async () => {
    const { service } = await poolHarness()
    expect((await service.verify('pool', { proxyEntryId: 'airport-1' })).dns).toBe('remote')
    service.invalidate('pool')
    process.env.FAKE_DNS_DIRECT = 'same-answer'
    process.env.FAKE_DNS_PROXIED = 'same-answer'
    expect((await service.verify('pool', { proxyEntryId: 'airport-1' })).dns).toBe('local')
    service.invalidate('pool')
    process.env.FAKE_DNS_PROXIED = ''
    expect((await service.verify('pool', { proxyEntryId: 'airport-1' })).dns).toBe('unknown')
    const unconfigured = await poolHarness({ dns: false })
    expect((await unconfigured.service.verify('pool', { proxyEntryId: 'airport-1' })).dns).toBe('not-configured')
  })

  it('keeps one record per entry, reuses it while it is fresh, and drops every entry on invalidate', async () => {
    const { service } = await poolHarness({ dns: false })
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'verified' })
    expect(await service.verify('pool', { proxyEntryId: 'resi-1' })).toMatchObject({ status: 'verified' })
    process.env.FAKE_PROXY_ADDRESS = HOST_ADDRESS
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'verified' })
    expect(await service.verify('pool', { proxyEntryId: 'resi-1' })).toMatchObject({ status: 'verified' })
    service.invalidate('pool')
    expect(await service.verify('pool', { proxyEntryId: 'airport-1' })).toMatchObject({ status: 'mismatch' })
    expect(await service.verify('pool', { proxyEntryId: 'resi-1' })).toMatchObject({ status: 'mismatch' })
    // The backend's own record is a different one and is untouched by an entry's record.
    expect(await service.verify('pool')).toMatchObject({ mode: 'backend-direct', status: 'verified' })
  })

  it('probes the entry on the backend with the wrapper the declaration states', async () => {
    const root = await mkdtemp(join(tmpdir(), 'clh-security-egress-pool-'))
    roots.push(root)
    const log = join(root, 'ssh-invocations.log')
    process.env.FAKE_SSH_LOG = log
    const { service } = await poolHarness({ dns: false })
    await service.verify('pool', { proxyEntryId: 'resi-1' })
    const runs = (await readFile(log, 'utf8')).split('\n').filter(line => line !== '')
      .map(line => JSON.parse(line) as string[])
    const executions = runs.filter(run => !run.includes('-v') && !run.includes('-G'))
      .map(run => run.slice(run.indexOf('--') + 2))
    const wrapped = executions.filter(words => words.some(word => word.includes('127.0.0.1:16666')))
    expect(wrapped.length).toBeGreaterThan(0)
    // The endpoint replaced the placeholder in the wrapper's own argument.
    expect(wrapped[0]?.some(word => word === "'127.0.0.1:16666'")).toBe(true)
  })
})

describe('securityEgress.authorize through a pool entry', () => {
  it('allows an entry whose address is verified and whose name resolution is remote, whatever the grant scope', async () => {
    const { service } = await poolHarness()
    // This machine's own backend leaves from this machine, so the scope rule governs it...
    expect(codeOf(await service.authorize(request({ backendId: 'lab-pool', backendKind: 'local', scope: 'external' }))))
      .toBe('SECURITY_EGRESS_HOST_DIRECT_DENIED')
    // ...but a call that leaves through a verified entry of that machine's pool does not.
    expect(await service.authorize(request({
      backendId: 'lab-pool', backendKind: 'local', scope: 'external', proxyEntryId: 'airport-1',
    }))).toEqual({ kind: 'allow' })
    for (const action of ACTIONS) {
      expect(await service.authorize(request({ backendId: 'pool', action, proxyEntryId: 'resi-1' })))
        .toEqual({ kind: 'allow' })
    }
  })

  it('refuses every other address state and every DNS state that is not remote', async () => {
    const { service } = await poolHarness()
    const call = request({ backendId: 'pool', proxyEntryId: 'airport-1' })
    process.env.FAKE_PROXY_ADDRESS = HOST_ADDRESS
    expect(codeOf(await service.authorize(call))).toBe('SECURITY_EGRESS_MISMATCH')
    service.invalidate('pool')
    process.env.FAKE_PROXY_ADDRESS = 'not-an-address'
    expect(codeOf(await service.authorize(call))).toBe('SECURITY_EGRESS_UNVERIFIED')
    service.invalidate('pool')
    Reflect.deleteProperty(process.env, 'FAKE_PROXY_ADDRESS')
    process.env.FAKE_DNS_DIRECT = 'same-answer'
    process.env.FAKE_DNS_PROXIED = 'same-answer'
    const local = await service.authorize(call)
    expect(codeOf(local)).toBe('SECURITY_EGRESS_DNS_NOT_REMOTE')
    expect(local.kind === 'deny' && local.error.message).toContain('resolved the same way')
    service.invalidate('pool')
    process.env.FAKE_DNS_PROXIED = ''
    expect(codeOf(await service.authorize(call))).toBe('SECURITY_EGRESS_DNS_NOT_REMOTE')
  })

  it('refuses an entry while no probe endpoint and while no DNS probe is configured', async () => {
    const noEndpoints = await poolHarness({ endpoints: false })
    expect(codeOf(await noEndpoints.service.authorize(request({ backendId: 'pool', proxyEntryId: 'airport-1' }))))
      .toBe('SECURITY_EGRESS_NEED_CONFIG')
    const noDns = await poolHarness({ dns: false })
    expect(codeOf(await noDns.service.authorize(request({ backendId: 'pool', proxyEntryId: 'airport-1' }))))
      .toBe('SECURITY_EGRESS_DNS_NOT_REMOTE')
  })
})
