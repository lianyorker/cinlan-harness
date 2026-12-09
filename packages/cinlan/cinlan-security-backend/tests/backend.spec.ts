/**
 * The securityBackend service over a real Cordis tree, the real subprocess seam,
 * and a stand-in ssh client: the registry, the bounds of one run, and the
 * ssh-exec connection facts.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import { quoteRemote } from '@cinlan/clh-cinlan-mcp-ssh/ssh-command'
import CinlanSecurityBackend from '../src/index.ts'
import type { BackendDeclaration, ProxyPool } from '../src/types.ts'
import { execArgv, forwardSpec, hopProbeArgv, probeArgv, resolveSshTarget, scpArgv } from '../src/ssh.ts'

// Every case starts real processes for each hop of a chain, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const node = process.execPath
const roots: string[] = []
const contexts: Context[] = []

/** The OpenSSH configuration the connection tests resolve aliases from. */
const SSH_CONFIG = [
  'Host ops',
  '  HostName 10.0.0.9',
  '  User deploy',
  '  Port 2222',
  '  ProxyJump bastion',
  '  IdentityFile ~/.ssh/id_ops',
  '',
].join('\n')

/** A configuration whose final alias stands behind two jump hosts. */
const CHAIN_CONFIG = [
  'Host jump-a',
  '  HostName 10.0.0.1',
  '  User jumper',
  '',
  'Host jump-b',
  '  HostName 10.0.0.2',
  '  Port 2222',
  '',
  'Host deep',
  '  HostName 10.0.0.3',
  '  User deploy',
  '  ProxyJump jump-a,jump-b',
  '',
].join('\n')

/** A configuration whose final alias is direct and whose jump alias carries its own key. */
const JUMP_CONFIG = [
  'Host bastion',
  '  HostName 10.0.0.1',
  '  User jumper',
  '  IdentityFile ~/.ssh/id_bastion',
  '',
  'Host inner',
  '  HostName 10.0.0.9',
  '  User deploy',
  '',
].join('\n')

/** The fingerprint the stand-in ssh client offers for one host. */
function fingerprintOf(host: string): string {
  return 'SHA256:' + createHash('sha256').update(host).digest('base64').slice(0, 43)
}

/** The invocations that neither probed a hop nor read a configuration: the ones that executed something. */
function executions(runs: readonly string[][]): string[][] {
  return runs.filter(run => !run.includes('-v') && !run.includes('-G'))
}

/** The remote words one invocation ran, still quoted. */
function remoteWords(run: readonly string[]): string[] {
  const separator = run.indexOf('--')
  return separator < 0 ? [] : [...run.slice(separator + 2)]
}

/** Every connection this package starts itself must refuse agent forwarding and prompts. */
function expectNoAgentForwarding(runs: readonly string[][]): void {
  for (const run of runs) {
    if (run.includes('-G')) continue
    expect(run).toContain('BatchMode=yes')
    expect(run).toContain('ForwardAgent=no')
    expect(run).not.toContain('-A')
    expect(run.some(word => word.toLowerCase() === 'forwardagent=yes')).toBe(false)
  }
}

/** The code one synchronous call throws, or undefined when it does not throw. */
function codeOf(run: () => unknown): string | undefined {
  try {
    run()
  } catch (error) {
    return error instanceof Error ? (error as { code?: string }).code : undefined
  }
  return undefined
}

/** One command that runs a Node program. */
function nodeArgv(script: string): string[] {
  return [node, '-e', script]
}

/** One stand-in executable that runs one fixture script with the arguments it receives. */
async function standIn(bin: string, name: string, script: string): Promise<string> {
  const executable = join(bin, process.platform === 'win32' ? name + '.cmd' : name)
  if (process.platform === 'win32') await writeFile(executable, '@' + JSON.stringify(node) + ' ' + JSON.stringify(script) + ' %*\r\n')
  else {
    await writeFile(executable, '#!/bin/sh\nexec ' + node + ' ' + script + ' "$@"\n')
    await chmod(executable, 0o755)
  }
  return executable
}

/** One Host whose ssh executable and OpenSSH configuration live in a temporary directory. */
async function harness(
  config: {
    maxOutputBytes?: number
    maxConcurrentPerBackend?: number
    maxFileBytes?: number
    backends?: BackendDeclaration[]
    sshConfig?: string
  } = {},
): Promise<{ service: CinlanSecurityBackend; root: string; log: string }> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-backend-'))
  roots.push(root)
  const bin = join(root, 'bin')
  await mkdir(bin)
  const executable = await standIn(bin, 'fake-ssh', join(fixtures, 'fake-ssh.mjs'))
  const scp = await standIn(bin, 'fake-scp', join(fixtures, 'fake-scp.mjs'))
  const sshConfigFile = join(root, 'ssh-config')
  await writeFile(sshConfigFile, config.sshConfig ?? SSH_CONFIG)
  const log = join(root, 'ssh-invocations.log')
  process.env.FAKE_SSH_LOG = log
  process.env.FAKE_SCP_LOG = join(root, 'scp-invocations.log')
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(CinlanSecurityBackend, {
    sshExecutable: executable,
    scpExecutable: scp,
    sshConfigFile,
    backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }],
    ...config,
  })
  const service = ctx.get('securityBackend')
  if (service === undefined) throw new Error('the service did not register')
  return { service, root, log }
}

/** One run request with a fresh signal. */
function request(argv: readonly string[], timeoutMs = 30_000) {
  return { argv, timeoutMs, signal: new AbortController().signal }
}

/** The invocations the stand-in ssh recorded. */
async function invocations(log: string): Promise<string[][]> {
  if (!existsSync(log)) return []
  return (await readFile(log, 'utf8')).split('\n').filter(line => line !== '').map(line => JSON.parse(line) as string[])
}

/** One stand-in wrapper: it names the entry it was given on standard error and then runs the command it wraps. */
const WRAPPER = 'const { spawnSync } = require("node:child_process");'
  + ' const [entry, ...rest] = process.argv.slice(1);'
  + ' process.stderr.write("wrapped:" + entry + "\\n");'
  + ' const r = spawnSync(rest[0], rest.slice(1), { stdio: "inherit" });'
  + ' process.exit(r.status === null ? 1 : r.status)'

/** One pool whose wrapper is a program no machine has, so only the command line is asserted. */
function pool(overrides: Partial<ProxyPool> = {}): ProxyPool {
  return {
    entries: [
      { id: 'airport-1', endpoint: '127.0.0.1:21000' },
      { id: 'resi-1', endpoint: '127.0.0.1:16666', label: 'Residential' },
    ],
    wrapper: { program: 'proxychains4', args: ['-f', '/etc/pc/{entry}.conf'] },
    ...overrides,
  }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  for (const name of ['FAKE_SSH_LOG', 'FAKE_SCP_LOG', 'FAKE_SSH_MODE', 'FAKE_SSH_G_FAIL', 'FAKE_SSH_G_STRICT', 'FAKE_SSH_G_FORWARD_AGENT', 'FAKE_SSH_NESTED_SHELL', 'FAKE_SCP_FAIL']) {
    Reflect.deleteProperty(process.env, name)
  }
})

describe('the backend registry', () => {
  it('registers the configured backends and refuses a second declaration of one id', async () => {
    const { service } = await harness()
    expect(await service.describe('lab')).toEqual({
      id: 'lab', kind: 'local', label: 'Lab host', hops: [], chain: 'direct', trust: 'high', concurrency: null,
    })
    const withdraw = service.register({ id: 'spare', kind: 'local', label: 'Spare' })
    expect((await service.describe('spare')).kind).toBe('local')
    expect(codeOf(() => service.register({ id: 'spare', kind: 'local', label: 'Other' })))
      .toBe('SECURITY_BACKEND_ALREADY_REGISTERED')
    await withdraw()
    await expect(service.describe('spare')).rejects.toMatchObject({ code: 'SECURITY_BACKEND_UNKNOWN' })
  })

  it('answers the concurrency limit a backend declares for itself, and null when it declares none', async () => {
    const { service } = await harness({
      backends: [
        { id: 'lab', kind: 'local', label: 'Lab host' },
        { id: 'narrow', kind: 'local', label: 'Narrow host', concurrency: 1 },
      ],
    })
    expect((await service.describe('lab')).concurrency).toBeNull()
    expect((await service.describe('narrow')).concurrency).toBe(1)
  })

  it('refuses a declaration it cannot act on', async () => {
    const { service } = await harness()
    const invalid: BackendDeclaration[] = [
      { id: '', kind: 'local', label: 'No id' },
      { id: 'a', kind: 'local', label: '' },
      { id: 'b', kind: 'local', label: 'Local with ssh', ssh: { target: 'ops' } },
      { id: 'c', kind: 'ssh-exec', label: 'No connection' },
      { id: 'd', kind: 'ssh-exec', label: 'Option as target', ssh: { target: '-oProxyCommand=x' } },
      { id: 'e', kind: 'ssh-exec', label: 'Bad port', ssh: { target: 'ops', port: 70000 } },
      { id: 'f', kind: 'local', label: 'Bad concurrency', concurrency: 0 },
      { id: 'g', kind: 'ssh-exec', label: 'Bad pin', ssh: { target: 'ops', pin: 'SHA256:short' } },
      { id: 'h', kind: 'ssh-exec', label: 'Nested without a jump', ssh: { target: 'ops', nested: true } },
      { id: 'i', kind: 'ssh-exec', label: 'Jump as option', ssh: { target: 'ops', jump: { target: '-J' } } },
      { id: 'j', kind: 'ssh-exec', label: 'Jump bad port', ssh: { target: 'ops', jump: { target: 'bastion', port: 0 } } },
      { id: 'k', kind: 'ssh-exec', label: 'Jump bad pin', ssh: { target: 'ops', jump: { target: 'bastion', pin: 'nope' } } },
    ]
    for (const declaration of invalid) {
      expect(codeOf(() => service.register(declaration))).toBe('SECURITY_BACKEND_INVALID')
    }
  })

  it('refuses a run request without a program and a backend it does not hold', async () => {
    const { service } = await harness()
    await expect(service.run('lab', request([]))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    await expect(service.run('lab', request([node, '-e', ''], 0))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    await expect(service.run('missing', request(nodeArgv('0')))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_UNKNOWN' })
  })
})

describe('the local provider', () => {
  it('runs argv without a shell and returns its exit code and output', async () => {
    const { service } = await harness()
    const result = await service.run('lab', request([
      node, '-e', 'process.stdout.write("out"); process.stderr.write("err"); process.exit(3)',
    ]))
    expect(result).toMatchObject({ exitCode: 3, stdout: 'out', stderr: 'err', truncated: false })
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('keeps output that ends exactly at the limit and cuts a stream that exceeds it', async () => {
    const { service } = await harness({ maxOutputBytes: 64 })
    const exact = await service.run('lab', request(nodeArgv('process.stdout.write("a".repeat(64))')))
    expect(exact).toMatchObject({ exitCode: 0, truncated: false, stdout: 'a'.repeat(64) })
    const over = await service.run('lab', request(nodeArgv('process.stdout.write("a".repeat(4096))')))
    expect(over).toMatchObject({ exitCode: 0, truncated: true, stdout: 'a'.repeat(64) })
    const err = await service.run('lab', request(nodeArgv('process.stderr.write("b".repeat(4096))')))
    expect(err).toMatchObject({ truncated: true, stderr: 'b'.repeat(64), stdout: '' })
  })

  it('drops a multi-byte character the limit cuts instead of emitting half of it', async () => {
    // Three characters are nine bytes, so a five-byte limit lands inside the second one.
    const { service } = await harness({ maxOutputBytes: 5 })
    const cut = await service.run('lab', request(nodeArgv('process.stdout.write("\u4e2d\u6587\u5b57")')))
    expect(cut).toMatchObject({ truncated: true, stdout: '\u4e2d' })
    const whole = await service.run('lab', request(nodeArgv('process.stdout.write("\u4e2d")')))
    expect(whole).toMatchObject({ truncated: false, stdout: '\u4e2d' })
    // Two characters are exactly six bytes, so a six-byte limit keeps both whole.
    const wide = await harness({ maxOutputBytes: 6 })
    const exact = await wide.service.run('lab', request(nodeArgv('process.stdout.write("\u4e2d\u6587")')))
    expect(exact).toMatchObject({ truncated: false, stdout: '\u4e2d\u6587' })
  })

  it('terminates a command that exceeds its budget, with its whole process range', async () => {
    const { service, root } = await harness()
    const marker = join(root, 'survivor.txt')
    const child = join(root, 'child.mjs')
    await writeFile(child, 'import { writeFileSync } from "node:fs"\n'
      + 'setTimeout(() => writeFileSync(' + JSON.stringify(marker) + ', "alive"), 1500)\n')
    const script = 'require("node:child_process").spawn(process.execPath, [' + JSON.stringify(child) + '], '
      + '{ stdio: "ignore" }); setTimeout(() => {}, 10000)'
    const startedAt = Date.now()
    await expect(service.run('lab', request(nodeArgv(script), 500))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_TIMEOUT' })
    expect(Date.now() - startedAt).toBeLessThan(8000)
    await new Promise(resolve => setTimeout(resolve, 2500))
    expect(existsSync(marker)).toBe(false)
  })

  it('refuses the command that exceeds a backend concurrency limit and admits the next one', async () => {
    const { service } = await harness({ maxConcurrentPerBackend: 1 })
    const slow = (): Promise<unknown> => service.run('lab', request(nodeArgv('setTimeout(() => {}, 400)')))
    const [first, second] = await Promise.allSettled([slow(), slow()])
    expect([first.status, second.status].sort()).toEqual(['fulfilled', 'rejected'])
    const rejected = [first, second].filter(result => result.status === 'rejected')
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({ status: 'rejected', reason: { code: 'SECURITY_BACKEND_BUSY' } })
    await expect(slow()).resolves.toMatchObject({ exitCode: 0 })
  })

  it('reports a program that cannot be started', async () => {
    const { service } = await harness()
    await expect(service.run('lab', request(['clh-security-backend-missing-program'])))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_SPAWN_FAILED' })
  })
})

describe('the ssh-exec connection facts', () => {
  /** One temporary OpenSSH configuration declaring the `ops` alias. */
  async function configFile(): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'clh-security-backend-config-'))
    roots.push(root)
    const file = join(root, 'ssh-config')
    await writeFile(file, SSH_CONFIG)
    return file
  }

  it('lets ssh apply an alias and shows what it will use', async () => {
    const resolved = await resolveSshTarget({ target: 'ops' }, await configFile(), 10)
    expect(resolved).toMatchObject({
      options: ['-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10', '-o', 'StrictHostKeyChecking=yes'],
      destination: 'ops',
      view: { alias: 'ops', target: 'deploy@10.0.0.9:2222', proxyJump: 'bastion', identityFile: '~/.ssh/id_ops', source: 'config' },
      chain: 'jump',
      trust: 'high',
    })
    // The alias's own jump host becomes a hop of its own, so a probe can reach it before the final host.
    expect(resolved.hops.map(hop => hop.role + ':' + hop.destination + ':' + hop.spec)).toEqual([
      'jump:bastion:bastion', 'final:ops:ops',
    ])
  })

  it('writes out a target no alias names and applies the declared overrides', async () => {
    const absent = await configFile()
    expect(await resolveSshTarget({ target: 'dev@10.0.0.5:2222' }, absent, 5)).toMatchObject({
      options: ['-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=5', '-o', 'StrictHostKeyChecking=yes', '-p', '2222'],
      destination: 'dev@10.0.0.5',
      view: { alias: 'dev@10.0.0.5:2222', target: 'dev@10.0.0.5:2222', source: 'manual' },
    })
    expect(await resolveSshTarget({
      target: 'ops', user: 'root', port: 2200, identityFile: '/keys/id', hostKeyPolicy: 'accept-new',
    }, absent, 10)).toMatchObject({
      options: ['-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
        '-o', 'StrictHostKeyChecking=accept-new', '-i', '/keys/id', '-p', '2200'],
      destination: 'root@ops',
    })
    await expect(resolveSshTarget({ target: 'not a host' }, absent, 10))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
  })

  it('ends option parsing before the destination and quotes every remote word', async () => {
    const resolved = await resolveSshTarget({ target: 'ops' }, await configFile(), 10)
    expect(probeArgv('ssh', resolved)).toEqual([
      'ssh', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '-J', 'bastion', '-v', '--', 'ops', "'true'",
    ])
    expect(execArgv('ssh', resolved, ['nmap', '-sV', 'a b'])).toEqual([
      'ssh', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '-J', 'bastion', '--', 'ops', "'nmap'", "'-sV'", "'a b'",
    ])
  })
})

describe('the ssh-exec provider', () => {
  it('runs a command on a host it reaches', async () => {
    const { service, log } = await harness({
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'ops' } }],
    })
    const result = await service.run('ops', request(['nmap', '-sV']))
    expect(result).toMatchObject({ exitCode: 0, stdout: "ran:'nmap' '-sV'", truncated: false })
    const runs = await invocations(log)
    // The jump host's effective configuration is read, both hops are probed, and then the command runs.
    expect(runs).toHaveLength(4)
    expect(runs[0]?.slice(-2)).toEqual(['-G', 'bastion'])
    expect(runs[1]).toContain('-v')
    expect(runs[1]?.slice(-3)).toEqual(['--', 'bastion', "'true'"])
    expect(runs[2]?.slice(-6)).toEqual(['-J', 'bastion', '-v', '--', 'ops', "'true'"])
    expect(runs[3]?.slice(-4)).toEqual(['--', 'ops', "'nmap'", "'-sV'"])
    for (const run of runs.filter(entry => !entry.includes('-G'))) {
      expect(run).toContain('BatchMode=yes')
      expect(run).toContain('ForwardAgent=no')
      expect(run).not.toContain('-A')
    }
  })

  it('refuses an unreachable host, an unrecorded key, and a changed key without executing anything', async () => {
    const { service, log } = await harness({
      backends: [
        { id: 'down', kind: 'ssh-exec', label: 'Down', ssh: { target: 'down' } },
        { id: 'unknown', kind: 'ssh-exec', label: 'Unknown key', ssh: { target: 'unknown' } },
        { id: 'changed', kind: 'ssh-exec', label: 'Changed key', ssh: { target: 'changed' } },
      ],
    })
    const startedAt = Date.now()
    await expect(service.run('down', request(['nmap']))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_UNREACHABLE' })
    expect(Date.now() - startedAt).toBeLessThan(8000)
    await expect(service.run('unknown', request(['nmap']))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_HOST_KEY_UNKNOWN' })
    await expect(service.run('changed', request(['nmap']))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_HOST_KEY_CHANGED' })
    // One probe per host and no execution: the command never reached a host.
    expect(await invocations(log)).toHaveLength(3)
  })

  it('records an unrecorded key only when the declaration asks for it', async () => {
    const { service } = await harness({
      backends: [{ id: 'fresh', kind: 'ssh-exec', label: 'Fresh', ssh: { target: 'unknown', hostKeyPolicy: 'accept-new' } }],
    })
    await expect(service.run('fresh', request(['nmap']))).resolves.toMatchObject({ exitCode: 0 })
  })

  it('bounds a stalled connection by the run budget', async () => {
    const { service } = await harness({
      backends: [{ id: 'slow', kind: 'ssh-exec', label: 'Slow', ssh: { target: 'ops' } }],
    })
    const startedAt = Date.now()
    await expect(service.run('slow', request(['nmap'], 1))).rejects.toMatchObject({ code: 'SECURITY_BACKEND_TIMEOUT' })
    expect(Date.now() - startedAt).toBeLessThan(8000)
  })
})

describe('the ssh chain', () => {
  /** One temporary OpenSSH configuration holding one text. */
  async function configFile(text: string): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'clh-security-backend-chain-'))
    roots.push(root)
    const file = join(root, 'ssh-config')
    await writeFile(file, text)
    return file
  }

  it('expands an alias ProxyJump list into one hop per entry, each probed through the hops in front of it', async () => {
    const resolved = await resolveSshTarget({ target: 'deep' }, await configFile(CHAIN_CONFIG), 10)
    expect(resolved.chain).toBe('jump')
    expect(resolved.trust).toBe('high')
    expect(resolved.hops.map(hop => hop.role + ':' + hop.spec)).toEqual(['jump:jump-a', 'jump:jump-b', 'final:deep'])
    expect(hopProbeArgv('ssh', resolved, 0).slice(-3)).toEqual(['--', 'jump-a', "'true'"])
    expect(hopProbeArgv('ssh', resolved, 1).slice(-6)).toEqual(['-J', 'jump-a', '-v', '--', 'jump-b', "'true'"])
    expect(hopProbeArgv('ssh', resolved, 2).slice(-6)).toEqual(['-J', 'jump-a,jump-b', '-v', '--', 'deep', "'true'"])
    expect(execArgv('ssh', resolved, ['id'])).toEqual([
      'ssh', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '-J', 'jump-a,jump-b', '--', 'deep', "'id'",
    ])
  })

  it('treats ProxyJump none as a direct connection', async () => {
    const resolved = await resolveSshTarget({ target: 'plain' }, await configFile('Host plain\n  ProxyJump none\n'), 10)
    expect(resolved.chain).toBe('direct')
    expect(resolved.hops).toHaveLength(1)
    expect(resolved.hops[0]?.proxied).toBe(false)
  })

  it('refuses a declaration that states both a jump and the alias chain, and a jump key -J cannot carry', async () => {
    const file = await configFile(JUMP_CONFIG)
    await expect(resolveSshTarget({ target: 'inner', jump: { target: 'bastion' } }, file, 10))
      .resolves.toMatchObject({ chain: 'jump' })
    const both = await configFile('Host inner\n  HostName 10.0.0.9\n  ProxyJump bastion\nHost bastion\n  HostName 10.0.0.1\n')
    await expect(resolveSshTarget({ target: 'inner', jump: { target: 'bastion' } }, both, 10))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    await expect(resolveSshTarget({ target: 'inner', jump: { target: 'bastion', identityFile: '/keys/other' } }, file, 10))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    // The alias's own key is what the jump connection uses, so stating that key is accepted.
    await expect(resolveSshTarget({ target: 'inner', jump: { target: 'bastion', identityFile: '~/.ssh/id_bastion' } }, file, 10))
      .resolves.toMatchObject({ chain: 'jump' })
  })

  it('builds a nested chain that quotes every inner word a second time', async () => {
    const resolved = await resolveSshTarget({ target: 'inner', jump: { target: 'bastion' }, nested: true }, await configFile(JUMP_CONFIG), 10)
    expect(resolved).toMatchObject({ chain: 'nested', trust: 'low' })
    expect(resolved.hops.map(hop => hop.role + ':' + hop.destination)).toEqual(['jump:bastion', 'final:inner'])
    const argv = execArgv('ssh', resolved, ['nmap', 'a b'])
    const inner = ['ssh', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '--', 'inner', "'nmap'", "'a b'"]
    expect(remoteWords(argv)).toEqual(inner.map(quoteRemote))
    expect(argv.slice(0, 2)).toEqual(['ssh', '-o'])
    expect(argv[argv.indexOf('--') + 1]).toBe('bastion')
    expect(remoteWords(hopProbeArgv('ssh', resolved, 1))).toEqual(
      ['ssh', ...resolved.hops[1]?.options ?? [], '-v', '--', 'inner', "'true'"].map(quoteRemote),
    )
  })

  it('states the scp command line with an uppercase port, a quoted remote path, and the chain', async () => {
    const file = await configFile(JUMP_CONFIG)
    const direct = await resolveSshTarget({ target: 'ops@10.0.0.5:2222' }, file, 7)
    expect(scpArgv('scp', direct, 'put', 'C:/local.txt', '/srv/a b.txt')).toEqual([
      'scp', '-O', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=7',
      '-o', 'StrictHostKeyChecking=yes', '-P', '2222', '--', 'C:/local.txt', "ops@10.0.0.5:'/srv/a b.txt'",
    ])
    const jumped = await resolveSshTarget({ target: 'inner', jump: { target: 'bastion' } }, file, 7)
    expect(scpArgv('scp', jumped, 'get', 'C:/local.txt', "/srv/it's.txt").slice(-5)).toEqual([
      '-o', 'ProxyJump=bastion', '--', "inner:'/srv/it'\\''s.txt'", 'C:/local.txt',
    ])
  })

  it('validates a reverse forward before any connection is opened', () => {
    expect(forwardSpec({ remotePort: 9000, localHost: '127.0.0.1', localPort: 8080 })).toBe('9000:127.0.0.1:8080')
    expect(forwardSpec({ remotePort: 9000, localHost: '::1', localPort: 8080 })).toBe('9000:[::1]:8080')
    for (const forward of [
      { remotePort: 0, localHost: '127.0.0.1', localPort: 8080 },
      { remotePort: 9000, localHost: '127.0.0.1', localPort: 70000 },
      { remotePort: 1.5, localHost: '127.0.0.1', localPort: 8080 },
      { remotePort: 9000, localHost: 'http://127.0.0.1', localPort: 8080 },
      { remotePort: 9000, localHost: '127.0.0.1:80', localPort: 8080 },
    ]) {
      expect(codeOf(() => forwardSpec(forward))).toBe('SECURITY_BACKEND_INVALID')
    }
  })
})

describe('the jump chain on the stand-in ssh', () => {
  it('walks a two-jump chain one hop at a time and shows every hop', async () => {
    const { service, log } = await harness({
      sshConfig: CHAIN_CONFIG,
      backends: [{ id: 'deep', kind: 'ssh-exec', label: 'Deep', ssh: { target: 'deep' } }],
    })
    const view = await service.describe('deep')
    expect(view.chain).toBe('jump')
    expect(view.trust).toBe('high')
    expect(view.hops.map(hop => hop.role + ':' + hop.destination + ':' + hop.source)).toEqual([
      'jump:jump-a:config', 'jump:jump-b:config', 'final:deep:config',
    ])
    await expect(service.run('deep', request(['id']))).resolves.toMatchObject({ exitCode: 0 })
    const runs = await invocations(log)
    expect(runs.map((run) => {
      const last = String(run.at(-1))
      if (run.includes('-G')) return 'config ' + last
      return last + ' via ' + (run.includes('-J') ? String(run[run.indexOf('-J') + 1]) : 'direct')
    })).toEqual([
      'config jump-a', "'true' via direct", 'config jump-b', "'true' via jump-a", "'true' via jump-a,jump-b", "'id' via jump-a,jump-b",
    ])
    expectNoAgentForwarding(runs)
  })

  it('probes a declared jump host and the final host separately, then executes with -J', async () => {
    const { service, log } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion' } } }],
    })
    await expect(service.run('ops', request(['nmap', '-sV']))).resolves.toMatchObject({ exitCode: 0 })
    const runs = await invocations(log)
    expect(runs.map(run => run.includes('-G') ? 'config' : run.includes('-v') ? 'probe' : 'exec')).toEqual([
      'config', 'probe', 'probe', 'exec',
    ])
    expect(runs[1]?.slice(-3)).toEqual(['--', 'bastion', "'true'"])
    expect(runs[2]?.slice(-6)).toEqual(['-J', 'bastion', '-v', '--', 'inner', "'true'"])
    expect(runs[3]).toEqual([
      '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '-J', 'bastion', '--', 'inner', "'nmap'", "'-sV'",
    ])
    expectNoAgentForwarding(runs)
  })

  it('refuses every jump hop that cannot be trusted, names it, and executes nothing', async () => {
    const cases = [
      { jump: { target: 'down' }, code: 'SECURITY_BACKEND_HOP_UNREACHABLE', hop: 'jump host "down"' },
      { jump: { target: 'changed' }, code: 'SECURITY_BACKEND_HOP_UNTRUSTED', hop: 'jump host "changed"' },
      { jump: { target: 'unknown' }, code: 'SECURITY_BACKEND_HOP_UNTRUSTED', hop: 'jump host "unknown"' },
      { jump: { target: 'bastion', pin: fingerprintOf('another-host') }, code: 'SECURITY_BACKEND_HOP_UNTRUSTED', hop: 'jump host "bastion"' },
    ]
    for (const entry of cases) {
      const { service, log } = await harness({
        sshConfig: JUMP_CONFIG,
        backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: entry.jump } }],
      })
      const failure = await service.run('ops', request(['nmap'])).then(() => undefined, (error: unknown) => error)
      expect(failure).toMatchObject({ code: entry.code })
      expect((failure as Error).message).toContain('hop 1 of 2')
      expect((failure as Error).message).toContain(entry.hop)
      expect(executions(await invocations(log))).toEqual([])
    }
  })

  it('accepts a pinned jump key and refuses a changed final key behind the jump host', async () => {
    const pinned = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion', pin: fingerprintOf('bastion') } } }],
    })
    await expect(pinned.service.run('ops', request(['nmap']))).resolves.toMatchObject({ exitCode: 0 })

    const changed = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'changed', jump: { target: 'bastion' } } }],
    })
    const failure = await changed.service.run('ops', request(['nmap'])).then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ code: 'SECURITY_BACKEND_HOP_UNTRUSTED' })
    expect((failure as Error).message).toContain('hop 2 of 2')
    expect((failure as Error).message).toContain('final host "changed"')
    expect(executions(await invocations(changed.log))).toEqual([])
  })

  it('refuses a jump host whose own ssh configuration forwards the agent or accepts an unrecorded key', async () => {
    for (const [name, value] of [['FAKE_SSH_G_FORWARD_AGENT', 'yes'], ['FAKE_SSH_G_STRICT', 'no'], ['FAKE_SSH_G_FAIL', '1']] as const) {
      process.env[name] = value
      const { service, log } = await harness({
        sshConfig: JUMP_CONFIG,
        backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion' } } }],
      })
      const failure = await service.run('ops', request(['nmap'])).then(() => undefined, (error: unknown) => error)
      expect(failure).toMatchObject({ code: 'SECURITY_BACKEND_HOP_UNTRUSTED' })
      expect((failure as Error).message).toContain('hop 1 of 2')
      expect(executions(await invocations(log))).toEqual([])
      Reflect.deleteProperty(process.env, name)
    }
  })
})

describe('the nested chain on the stand-in ssh', () => {
  /** One backend that reaches its host by starting a second ssh on the jump host. */
  const nested = (pin?: string): BackendDeclaration => ({
    id: 'ops',
    kind: 'ssh-exec',
    label: 'Ops VM',
    ssh: { target: 'inner', jump: { target: 'bastion' }, nested: true, ...pin === undefined ? {} : { pin } },
  })

  it('hands the inner ssh the argv a direct execution receives, word for word, and runs nothing else on the jump host', async () => {
    process.env.FAKE_SSH_MODE = 'exec'
    const tricky = ['node', '-e', 'process.stdout.write("a b")', "it's", '$HOME', '`id`', 'semi;colon']
    const chain = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [nested(), { id: 'plain', kind: 'ssh-exec', label: 'Plain', ssh: { target: 'inner' } }],
    })
    const view = await chain.service.describe('ops')
    expect(view).toMatchObject({ chain: 'nested', trust: 'low' })
    expect(view.hops.map(hop => hop.role)).toEqual(['jump', 'final'])

    await expect(chain.service.run('ops', request(tricky))).resolves.toMatchObject({ exitCode: 0 })
    const runs = executions(await invocations(chain.log))
    const outer = runs.at(-2) ?? []
    const inner = runs.at(-1) ?? []
    // The jump host ran the inner ssh and nothing else: its remote words are the inner argv, quoted once more.
    expect(remoteWords(outer)).toEqual(inner.map(quoteRemote))
    expect(inner).toEqual([
      'ssh', '-o', 'BatchMode=yes', '-o', 'ForwardAgent=no', '-o', 'ConnectTimeout=10',
      '-o', 'StrictHostKeyChecking=yes', '--', 'inner', ...tricky.map(quoteRemote),
    ])
    expectNoAgentForwarding([outer, inner])

    // The same command on the same host without a jump host reaches the same argv after its own probe.
    await expect(chain.service.run('plain', request(tricky))).resolves.toMatchObject({ exitCode: 0 })
    const direct = executions(await invocations(chain.log)).at(-1) ?? []
    expect(direct).toEqual(inner.slice(1))
  })

  it('refuses to run when the jump host shell cannot be proved to parse the quoting', async () => {
    process.env.FAKE_SSH_MODE = 'exec'
    process.env.FAKE_SSH_NESTED_SHELL = 'non-posix'
    const { service, log } = await harness({ sshConfig: JUMP_CONFIG, backends: [nested()] })
    const failure = await service.run('ops', request(['nmap'])).then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ code: 'SECURITY_BACKEND_NESTED_UNSUPPORTED' })
    expect((failure as Error).message).toContain('hop 2 of 2')
    expect(executions(await invocations(log))).toEqual([])
  })

  it('pins the final host key through the jump host shell', async () => {
    process.env.FAKE_SSH_MODE = 'exec'
    const good = await harness({ sshConfig: JUMP_CONFIG, backends: [nested(fingerprintOf('inner'))] })
    await expect(good.service.run('ops', request(['node', '-e', '0']))).resolves.toMatchObject({ exitCode: 0 })

    const bad = await harness({ sshConfig: JUMP_CONFIG, backends: [nested(fingerprintOf('elsewhere'))] })
    const failure = await bad.service.run('ops', request(['node', '-e', '0'])).then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ code: 'SECURITY_BACKEND_HOP_UNTRUSTED' })
    expect(executions(await invocations(bad.log))).toEqual([])
  })
})

describe('the file channel', () => {
  it('moves a file to and from the final host through a jump chain', async () => {
    const { service, root, log } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion' } } }],
    })
    const local = join(root, 'local.txt')
    const remote = join(root, 'remote.txt')
    const downloaded = join(root, 'downloaded.txt')
    await writeFile(local, 'payload')
    const signal = new AbortController().signal
    await expect(service.putFile('ops', { localPath: local, remotePath: remote, signal })).resolves.toMatchObject({ bytes: 7 })
    expect(await readFile(remote, 'utf8')).toBe('payload')
    await expect(service.getFile('ops', { remotePath: remote, localPath: downloaded, signal })).resolves.toMatchObject({ bytes: 7 })
    expect(await readFile(downloaded, 'utf8')).toBe('payload')

    const transfers = await invocations(process.env.FAKE_SCP_LOG ?? '')
    expect(transfers).toHaveLength(2)
    expect(transfers[0]?.slice(0, 2)).toEqual(['-O', '-o'])
    expect(transfers[0]).toContain('ProxyJump=bastion')
    expect(transfers[0]?.slice(-2)).toEqual([local, 'inner:' + quoteRemote(remote)])
    expect(transfers[1]?.slice(-2)).toEqual(['inner:' + quoteRemote(remote), downloaded])
    // Both transfers walked the chain first: one probe per hop per transfer.
    expect((await invocations(log)).filter(run => run.includes('-v'))).toHaveLength(4)
  })

  it('states an uppercase port for a target no alias names', async () => {
    const { service, root } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'ops@10.0.0.5:2222' } }],
    })
    const local = join(root, 'local.txt')
    await writeFile(local, 'x')
    await expect(service.putFile('ops', { localPath: local, remotePath: join(root, 'remote.txt'), signal: new AbortController().signal }))
      .resolves.toMatchObject({ bytes: 1 })
    const transfer = (await invocations(process.env.FAKE_SCP_LOG ?? ''))[0] ?? []
    expect(transfer[transfer.indexOf('-P') + 1]).toBe('2222')
    expect(transfer).not.toContain('-p')
  })

  it('refuses a local backend and a nested chain, and never starts scp for them', async () => {
    const { service, root } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [
        { id: 'lab', kind: 'local', label: 'Lab host' },
        { id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion' }, nested: true } },
      ],
    })
    const local = join(root, 'local.txt')
    await writeFile(local, 'x')
    const call = { localPath: local, remotePath: '/srv/x', signal: new AbortController().signal }
    await expect(service.putFile('lab', call)).rejects.toMatchObject({ code: 'SECURITY_BACKEND_CHANNEL_UNAVAILABLE' })
    await expect(service.getFile('ops', call)).rejects.toMatchObject({ code: 'SECURITY_BACKEND_CHANNEL_UNAVAILABLE' })
    expect(await invocations(process.env.FAKE_SCP_LOG ?? '')).toEqual([])
  })

  it('refuses a file above the bound before it starts scp, and removes one it downloaded above it', async () => {
    const { service, root } = await harness({
      sshConfig: JUMP_CONFIG,
      maxFileBytes: 8,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner' } }],
    })
    const big = join(root, 'big.txt')
    const downloaded = join(root, 'downloaded.txt')
    await writeFile(big, 'a'.repeat(32))
    await expect(service.putFile('ops', { localPath: big, remotePath: join(root, 'remote.txt'), signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_FILE_TOO_LARGE' })
    expect(await invocations(process.env.FAKE_SCP_LOG ?? '')).toEqual([])

    await expect(service.getFile('ops', { remotePath: big, localPath: downloaded, signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_FILE_TOO_LARGE' })
    expect(existsSync(downloaded)).toBe(false)
    expect((await stat(big)).size).toBe(32)
  })

  it('reports a transfer scp could not complete', async () => {
    process.env.FAKE_SCP_FAIL = '1'
    const { service, root } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner' } }],
    })
    const local = join(root, 'local.txt')
    await writeFile(local, 'x')
    await expect(service.putFile('ops', { localPath: local, remotePath: join(root, 'remote.txt'), signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_FILE_TRANSFER_FAILED' })
  })
})

describe('the reverse forward', () => {
  it('adds the forward to the final hop, including inside a nested chain', async () => {
    const forward = { remotePort: 9000, localHost: '127.0.0.1', localPort: 8080 }
    const direct = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner' } }],
    })
    await expect(direct.service.run('ops', { ...request(['nmap']), forward })).resolves.toMatchObject({ exitCode: 0 })
    const run = executions(await invocations(direct.log)).at(-1) ?? []
    expect(run[run.indexOf('-R') + 1]).toBe('9000:127.0.0.1:8080')

    process.env.FAKE_SSH_MODE = 'exec'
    const nestedChain = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner', jump: { target: 'bastion' }, nested: true } }],
    })
    await expect(nestedChain.service.run('ops', { ...request(['node', '-e', '0']), forward })).resolves.toMatchObject({ exitCode: 0 })
    const inner = executions(await invocations(nestedChain.log)).at(-1) ?? []
    expect(inner[inner.indexOf('-R') + 1]).toBe('9000:127.0.0.1:8080')
  })

  it('refuses an unusable forward without opening a connection', async () => {
    const { service, log } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{ id: 'ops', kind: 'ssh-exec', label: 'Ops VM', ssh: { target: 'inner' } }],
    })
    for (const forward of [
      { remotePort: 0, localHost: '127.0.0.1', localPort: 8080 },
      { remotePort: 9000, localHost: 'localhost:80', localPort: 8080 },
    ]) {
      await expect(service.run('ops', { ...request(['nmap']), forward })).rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    }
    expect(await invocations(log)).toEqual([])
  })
})

describe('the proxy pool', () => {
  it('refuses a pool it cannot act on and accepts one that maps each stage to its own entry', async () => {
    const { service } = await harness()
    const invalid: BackendDeclaration[] = [
      { id: 'a', kind: 'local', label: 'A', proxy: pool({ entries: [{ id: 'x', endpoint: '10.0.0.1:1080' }] }) },
      { id: 'b', kind: 'local', label: 'B', proxy: pool({ entries: [{ id: 'x', endpoint: 'unix:/run/x.sock' }] }) },
      { id: 'c', kind: 'local', label: 'C', proxy: pool({ entries: [{ id: 'x', endpoint: '127.0.0.1:70000' }] }) },
      { id: 'd', kind: 'local', label: 'D', proxy: pool({ entries: [{ id: 'x', endpoint: '127.0.0.1:21000' }, { id: 'x', endpoint: '127.0.0.1:21001' }] }) },
      { id: 'e', kind: 'local', label: 'E', proxy: pool({ entries: [{ id: 'has space', endpoint: '127.0.0.1:21000' }] }) },
      { id: 'f', kind: 'local', label: 'F', proxy: pool({ stageEntries: { recon: 'nowhere' } }) },
      { id: 'g', kind: 'local', label: 'G', proxy: pool({ stageEntries: { recon: 'airport-1', scan: 'airport-1' } }) },
      { id: 'h', kind: 'local', label: 'H', proxy: pool({ stageEntries: { enumerate: 'airport-1' } as never }) },
      { id: 'i', kind: 'local', label: 'I', proxy: pool({ wrapper: { program: '', args: [] } }) },
      { id: 'j', kind: 'local', label: 'J', proxy: pool({ wrapper: { program: 'proxychains4', args: [''] } }) },
      { id: 'k', kind: 'local', label: 'K', proxy: pool({ wrapper: { program: 'env', args: ['http_proxy=http://proxy.invalid'] } }) },
      { id: 'l', kind: 'local', label: 'L', proxy: pool({ wrapper: { program: 'proxychains4', args: ['-f', '{conf}'] } }) },
      { id: 'm', kind: 'local', label: 'M', proxy: pool({ entries: [] }) },
      { id: 'n', kind: 'local', label: 'N', proxy: pool({ confPath: '' }) },
    ]
    for (const declaration of invalid) {
      expect(codeOf(() => service.register(declaration))).toBe('SECURITY_BACKEND_INVALID')
    }
    const dispose = service.register({
      id: 'ok', kind: 'local', label: 'Ok', proxy: pool({ stageEntries: { recon: 'airport-1', scan: 'resi-1' } }),
    })
    expect((await service.describe('ok')).proxy).toMatchObject({ stageEntries: { recon: 'airport-1', scan: 'resi-1' } })
    await dispose()
  })

  it('wraps one command in the wrapper of the entry a request names, word for word, after walking the chain', async () => {
    const { service, log } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{
        id: 'ops',
        kind: 'ssh-exec',
        label: 'Ops VM',
        ssh: { target: 'inner', jump: { target: 'bastion' } },
        proxy: pool({ stageEntries: { scan: 'resi-1' } }),
      }],
    })
    const view = await service.describe('ops')
    expect(view.proxy?.entries.map(entry => entry.id)).toEqual(['airport-1', 'resi-1'])
    expect(view.proxy?.stageEntries).toEqual({ scan: 'resi-1' })

    await expect(service.run('ops', { ...request(['nmap', '-sV', 'a b']), proxyEntryId: 'resi-1' }))
      .resolves.toMatchObject({ exitCode: 0 })
    const runs = await invocations(log)
    // The chain is still walked: the jump host's configuration is read and both hops are probed before the command.
    expect(runs.map(run => run.includes('-G') ? 'config' : run.includes('-v') ? 'probe' : 'exec'))
      .toEqual(['config', 'probe', 'probe', 'exec'])
    expect(remoteWords(runs.at(-1) ?? [])).toEqual(
      ['proxychains4', '-f', '/etc/pc/127.0.0.1:16666.conf', 'nmap', '-sV', 'a b'].map(quoteRemote),
    )
    expectNoAgentForwarding(runs)

    // An entry the pool does not declare runs nothing at all.
    await expect(service.run('ops', { ...request(['nmap']), proxyEntryId: 'nowhere' }))
      .rejects.toMatchObject({ code: 'SECURITY_BACKEND_INVALID' })
    expect(await invocations(log)).toHaveLength(4)
  })

  it('expands the declared configuration path template of one entry and writes nothing on the backend', async () => {
    const { service, log } = await harness({
      sshConfig: JUMP_CONFIG,
      backends: [{
        id: 'ops',
        kind: 'ssh-exec',
        label: 'Ops VM',
        ssh: { target: 'inner' },
        proxy: pool({
          wrapper: { program: 'proxychains4', args: ['-f', '{conf}', '--entry', '{entry}'] },
          confPath: '/etc/proxychains.d/{entryId}.conf',
        }),
      }],
    })
    await expect(service.run('ops', { ...request(['nmap']), proxyEntryId: 'resi-1' })).resolves.toMatchObject({ exitCode: 0 })
    await expect(service.run('ops', { ...request(['nmap']), proxyEntryId: 'airport-1' })).resolves.toMatchObject({ exitCode: 0 })
    const runs = executions(await invocations(log))
    // Every word stays one word: the template's own words are substituted, never interpreted.
    expect(remoteWords(runs.at(-2) ?? [])).toEqual(
      ['proxychains4', '-f', '/etc/proxychains.d/resi-1.conf', '--entry', '127.0.0.1:16666', 'nmap'].map(quoteRemote),
    )
    expect(remoteWords(runs.at(-1) ?? [])).toEqual(
      ['proxychains4', '-f', '/etc/proxychains.d/airport-1.conf', '--entry', '127.0.0.1:21000', 'nmap'].map(quoteRemote),
    )
    // The configuration already exists on the backend: this service starts no file transfer for it.
    expect(await invocations(process.env.FAKE_SCP_LOG ?? '')).toEqual([])
  })

  it('wraps a command on this machine too, keeps the concurrency limit, and leaves an unwrapped run alone', async () => {
    const { service } = await harness({
      maxConcurrentPerBackend: 1,
      backends: [{
        id: 'lab',
        kind: 'local',
        label: 'Lab host',
        proxy: pool({ wrapper: { program: node, args: ['-e', WRAPPER, '{entry}'] } }),
      }],
    })
    const wrapped = await service.run('lab', {
      ...request(nodeArgv('process.stdout.write("ok")')),
      proxyEntryId: 'airport-1',
    })
    expect(wrapped).toMatchObject({ exitCode: 0, stdout: 'ok' })
    expect(wrapped.stderr).toContain('wrapped:127.0.0.1:21000')

    const plain = await service.run('lab', request(nodeArgv('process.stdout.write("ok")')))
    expect(plain).toMatchObject({ exitCode: 0, stdout: 'ok', stderr: '' })

    const slow = (): Promise<unknown> => service.run('lab', {
      ...request(nodeArgv('setTimeout(() => {}, 400)')),
      proxyEntryId: 'resi-1',
    })
    const [first, second] = await Promise.allSettled([slow(), slow()])
    expect([first.status, second.status].sort()).toEqual(['fulfilled', 'rejected'])
    expect([first, second].filter(result => result.status === 'rejected')[0])
      .toMatchObject({ reason: { code: 'SECURITY_BACKEND_BUSY' } })
  })
})
