/**
 * The ssh-helper backend over a real Cordis tree, the real subprocess seam, and
 * a stand-in ssh client: the declarations the helper channel refuses before it
 * opens a connection, the per-host trust it keeps, and — on a POSIX client,
 * where the official ssh service can run — the real helper channel itself.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '../src/index.ts'
import { helperError } from '../src/helper.ts'
import type { BackendDeclaration, SshBackendTarget, SshHelperDeclaration } from '../src/types.ts'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const node = process.execPath
const roots: string[] = []
const contexts: Context[] = []
const savedPath = process.env.PATH

/** An OpenSSH configuration with a direct alias, a jump alias, and an alias behind a jump host. */
const SSH_CONFIG = [
  'Host ops',
  '  HostName 10.0.0.9',
  '  User deploy',
  '  Port 2222',
  '  IdentityFile ~/.ssh/id_ops',
  '',
  'Host bastion',
  '  HostName 10.0.0.1',
  '  User jumper',
  '',
  'Host deep',
  '  HostName 10.0.0.3',
  '  ProxyJump bastion',
  '',
].join('\n')

/** Helper facts no host in this suite has; the structural cases never reach them. */
const HELPER: SshHelperDeclaration = {
  path: '/opt/clh/helper.js',
  helperHash: 'a'.repeat(64),
  launch: { kind: 'executable' },
  workspace: '/workspace',
}

/** One ssh-helper backend whose declaration varies. */
function helperBackend(id: string, ssh: Partial<SshBackendTarget> = {}): BackendDeclaration {
  return {
    id,
    kind: 'ssh-helper',
    label: 'Helper ' + id,
    ssh: { target: 'ops', helper: HELPER, ...ssh },
  }
}

/** The fingerprint the stand-in ssh client offers for one host. */
function fingerprintOf(host: string): string {
  return 'SHA256:' + createHash('sha256').update(host).digest('base64').slice(0, 43)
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
async function harness(backends: BackendDeclaration[]): Promise<{ service: CinlanSecurityBackend; log: string }> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-helper-'))
  roots.push(root)
  const bin = join(root, 'bin')
  await mkdir(bin)
  const executable = await standIn(bin, 'fake-ssh', join(fixtures, 'fake-ssh.mjs'))
  const sshConfigFile = join(root, 'ssh-config')
  await writeFile(sshConfigFile, SSH_CONFIG)
  const log = join(root, 'ssh-invocations.log')
  process.env.FAKE_SSH_LOG = log
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(CinlanSecurityBackend, {
    sshExecutable: executable,
    sshConfigFile,
    helperRequestTimeoutMs: 5_000,
    backends: [
      { id: 'lab', kind: 'local', label: 'Lab host' },
      ...backends,
    ],
  })
  const service = ctx.get('securityBackend')
  if (service === undefined) throw new Error('the service did not register')
  return { service, log }
}

/** Every invocation the stand-in ssh client recorded, or an empty list when it was never started. */
async function invocations(log: string): Promise<string[][]> {
  const text = await readFile(log, 'utf8').catch(() => '')
  return text.split('\n').filter(line => line.length > 0).map(line => JSON.parse(line) as string[])
}

/** The code one rejected call carries. */
async function codeOf(call: Promise<unknown>): Promise<string | undefined> {
  try {
    await call
  } catch (error) {
    return error instanceof Error ? (error as { code?: string }).code : undefined
  }
  return undefined
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  Reflect.deleteProperty(process.env, 'FAKE_SSH_LOG')
  Reflect.deleteProperty(process.env, 'FAKE_HELPER_SSH_LOG')
  Reflect.deleteProperty(process.env, 'FAKE_HELPER_SSH_ENTRY')
  Reflect.deleteProperty(process.env, 'FAKE_HELPER_SSH_MODE')
  if (savedPath === undefined) Reflect.deleteProperty(process.env, 'PATH')
  else process.env.PATH = savedPath
})

describe('ssh-helper declarations the channel cannot carry', () => {
  const refused: [string, Partial<SshBackendTarget>, string, string][] = [
    ['a declared jump host', { jump: { target: 'bastion' } }, 'cannot carry a jump chain', 'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED'],
    ['the alias own ProxyJump', { target: 'deep' }, 'cannot carry a jump chain', 'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED'],
    // A nested chain has no persistent terminal at all, so the channel refuses it before it states its own reason.
    ['a nested chain', { jump: { target: 'bastion' }, nested: true }, 'cannot carry a jump chain', 'SECURITY_BACKEND_CHANNEL_UNAVAILABLE'],
    ['an accept-new host key', { hostKeyPolicy: 'accept-new' }, 'refuses an unrecorded host key', 'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED'],
    ['an identity file the configuration does not state', { identityFile: '/keys/other' }, 'passes no identity file', 'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED'],
    ['a port the configuration does not state', { port: 2022 }, 'passes no port', 'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED'],
  ]

  it.each(refused)('refuses %s before it opens any connection', async (_name, ssh, reason, terminalCode) => {
    const { service, log } = await harness([helperBackend('refused', ssh)])
    const signal = new AbortController().signal
    const request = { argv: [node, '-e', 'process.stdout.write("ran")'], timeoutMs: 5_000, signal }
    const failures = await Promise.all([
      codeOf(service.run('refused', request)),
      codeOf(service.putFile('refused', { localPath: 'local.txt', remotePath: '/remote.txt', signal })),
      codeOf(service.getFile('refused', { localPath: 'local.txt', remotePath: '/remote.txt', signal })),
      codeOf(service.openTerminal('refused', { rows: 24, cols: 80, terminalType: 'dumb', signal })),
    ])
    expect(failures).toEqual([
      'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED',
      'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED',
      'SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED',
      terminalCode,
    ])
    // Nothing was probed, so no connection of any kind was opened on the declaration's behalf.
    expect(await invocations(log)).toEqual([])
    const view = await service.describe('refused')
    expect(view.kind).toBe('ssh-helper')
    expect(view.helper?.state).toBe('unknown')
    expect(view.helper?.detail).toContain(reason)
    expect(await invocations(log)).toEqual([])
  })

  it('refuses a reverse forward, which the channel clears', async () => {
    const { service, log } = await harness([helperBackend('forwarded')])
    const code = await codeOf(service.run('forwarded', {
      argv: [node, '-e', '0'],
      timeoutMs: 5_000,
      signal: new AbortController().signal,
      forward: { remotePort: 9000, localHost: '127.0.0.1', localPort: 9001 },
    }))
    expect(code).toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await invocations(log)).toEqual([])
  })
})

describe('ssh-helper trust', () => {
  it('keeps the host-key record and the pin of the final host', async () => {
    const { service, log } = await harness([
      helperBackend('pinned', { pin: fingerprintOf('another-host') }),
      helperBackend('changed', { target: 'changed' }),
    ])
    const signal = new AbortController().signal
    expect(await codeOf(service.run('pinned', { argv: [node, '-e', '0'], timeoutMs: 5_000, signal })))
      .toBe('SECURITY_BACKEND_HOST_KEY_CHANGED')
    expect(await codeOf(service.run('changed', { argv: [node, '-e', '0'], timeoutMs: 5_000, signal })))
      .toBe('SECURITY_BACKEND_HOST_KEY_CHANGED')
    // Only probes ran: the channel never opened, so no command reached the host.
    const runs = await invocations(log)
    expect(runs.length).toBeGreaterThan(0)
    expect(runs.every(run => run.includes('-v'))).toBe(true)
  })

  it('reports a helper it never contacted as unknown rather than ready', async () => {
    const { service, log } = await harness([helperBackend('unreadable', { pin: fingerprintOf('another-host') })])
    const view = await service.describe('unreadable')
    expect(view.helper).toMatchObject({ state: 'unknown', launch: 'executable', helperHash: 'a'.repeat(64) })
    expect(view.helper?.capabilities).toEqual([])
    const runs = await invocations(log)
    expect(runs.every(run => run.includes('-v'))).toBe(true)
  })
})

describe('ssh-helper declarations', () => {
  it('refuses a helper declaration it cannot act on', async () => {
    const { service } = await harness([])
    const invalid: [string, SshBackendTarget][] = [
      ['a missing helper', { target: 'ops' }],
      ['a relative helper path', { target: 'ops', helper: { ...HELPER, path: 'helper.js' } }],
      ['a digest that is not SHA-256', { target: 'ops', helper: { ...HELPER, helperHash: 'not-a-digest' } }],
      ['a relative workspace', { target: 'ops', helper: { ...HELPER, workspace: 'workspace' } }],
      ['a relative node executable', { target: 'ops', helper: { ...HELPER, launch: { kind: 'node-script', node: 'node' } } }],
      ['a bootstrap path without its digest', { target: 'ops', helper: { ...HELPER, launch: { kind: 'node-script', node: '/usr/bin/node', bootstrapPath: '/opt/bootstrap.js' } } }],
    ]
    for (const [name, ssh] of invalid) {
      let code: string | undefined
      try {
        service.register({ id: 'bad', kind: 'ssh-helper', label: 'Bad', ssh })
      } catch (error) {
        code = error instanceof Error ? (error as { code?: string }).code : undefined
      }
      expect(code, name).toBe('SECURITY_BACKEND_INVALID')
    }
  })

  it('refuses helper facts on a backend that runs the plain ssh client', async () => {
    const { service } = await harness([])
    let code: string | undefined
    try {
      service.register({ id: 'plain', kind: 'ssh-exec', label: 'Plain', ssh: { target: 'ops', helper: HELPER } })
    } catch (error) {
      code = error instanceof Error ? (error as { code?: string }).code : undefined
    }
    expect(code).toBe('SECURITY_BACKEND_INVALID')
  })
})

describe('helper failure classification', () => {
  it('names a digest or runtime mismatch and keeps the three ways forward', () => {
    const mismatch = helperError(new Error('SSH helper digest differs from the configured artifact'), 'ops')
    expect(mismatch.code).toBe('SECURITY_BACKEND_HELPER_MISMATCH')
    expect(mismatch.message).toContain('Three ways forward')
    const runtime = helperError(new Error('SSH helper runtime differs from the configured launch kind'), 'ops')
    expect(runtime.code).toBe('SECURITY_BACKEND_HELPER_MISMATCH')
  })

  it('names a host without a usable helper', () => {
    const missing = helperError(new Error('bash: /opt/clh/helper.js: No such file or directory'), 'ops')
    expect(missing.code).toBe('SECURITY_BACKEND_HELPER_UNAVAILABLE')
    expect(missing.message).toContain('Nothing ran.')
    const client = helperError(new Error('SSH runtime requires a POSIX client'), 'ops')
    expect(client.code).toBe('SECURITY_BACKEND_HELPER_UNAVAILABLE')
  })

  it('keeps a structured failure of the channel itself', () => {
    const own = helperError(helperError(new Error('x'), 'ops'), 'ops')
    expect(own.code).toBe('SECURITY_BACKEND_HELPER_UNAVAILABLE')
  })
})

// The official ssh service refuses a non-POSIX client, so the real channel runs only where it can.
const posix = process.platform === 'win32' ? describe.skip : describe

/** The installed helper entry the stand-in host runs, and the digest the official connection compares. */
async function helperFacts(workspace: string, hash?: string): Promise<SshHelperDeclaration> {
  const entry = fileURLToPath(new URL('../../../ssh/ssh/src/helper-entry.ts', import.meta.url))
  return {
    path: entry,
    helperHash: hash ?? createHash('sha256').update(await readFile(entry)).digest('hex'),
    launch: { kind: 'node-script', node },
    workspace,
  }
}

/** One Host whose PATH carries the stand-in ssh client of the official helper channel. */
async function channelHarness(facts: (workspace: string) => Promise<SshHelperDeclaration>): Promise<{
  service: CinlanSecurityBackend
  workspace: string
  log: string
}> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-channel-'))
  roots.push(root)
  const bin = join(root, 'bin')
  await mkdir(bin)
  await standIn(bin, 'ssh', join(fixtures, 'helper-ssh.mjs'))
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  const log = join(root, 'helper-ssh.log')
  process.env.FAKE_HELPER_SSH_ENTRY = fileURLToPath(new URL('../../../ssh/ssh/src/helper-entry.ts', import.meta.url))
  process.env.FAKE_HELPER_SSH_LOG = log
  process.env.PATH = bin + (savedPath === undefined ? '' : ':' + savedPath)
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(CinlanSecurityBackend, {
    sshExecutable: await standIn(bin, 'fake-ssh', join(fixtures, 'fake-ssh.mjs')),
    sshConfigFile: join(root, 'ssh-config'),
    helperRequestTimeoutMs: 20_000,
    backends: [{ id: 'helper', kind: 'ssh-helper', label: 'Helper host', ssh: { target: 'ops', helper: await facts(workspace) } }],
  })
  const service = ctx.get('securityBackend')
  if (service === undefined) throw new Error('the service did not register')
  return { service, workspace, log }
}

posix('ssh-helper channel over the official ssh service', () => {
  it('runs a command, moves a file, and reports the helper as ready', async () => {
    const { service, workspace } = await channelHarness(workspace => helperFacts(workspace))
    const proof = join(workspace, 'proof.txt')
    const signal = new AbortController().signal
    const view = await service.describe('helper')
    expect(view.helper?.state).toBe('ready')
    expect(view.helper?.capabilities).toEqual(['process', 'terminal', 'fs', 'sandbox'])
    const result = await service.run('helper', {
      argv: [node, '-e', 'require("node:fs").writeFileSync(process.argv[1], "helper-ran"); process.stdout.write("out")', proof],
      timeoutMs: 30_000,
      signal,
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('out')
    expect(existsSync(proof)).toBe(true)
    const local = join(workspace, 'local.txt')
    await writeFile(local, 'payload')
    const put = await service.putFile('helper', { localPath: local, remotePath: 'copy.txt', signal })
    expect(put.bytes).toBe(7)
    const back = join(workspace, 'back.txt')
    const got = await service.getFile('helper', { localPath: back, remotePath: 'copy.txt', signal })
    expect(got.bytes).toBe(7)
    expect(await readFile(back, 'utf8')).toBe('payload')
  })

  it('refuses a host without a helper and runs nothing', async () => {
    process.env.FAKE_HELPER_SSH_MODE = 'missing'
    const { service, workspace } = await channelHarness(workspace => helperFacts(workspace))
    const proof = join(workspace, 'proof.txt')
    const code = await codeOf(service.run('helper', {
      argv: [node, '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', proof],
      timeoutMs: 30_000,
      signal: new AbortController().signal,
    }))
    expect(code).toBe('SECURITY_BACKEND_HELPER_UNAVAILABLE')
    expect(existsSync(proof)).toBe(false)
  })

  it('refuses a helper whose digest differs and runs nothing', async () => {
    const { service, workspace } = await channelHarness(workspace => helperFacts(workspace, 'b'.repeat(64)))
    const proof = join(workspace, 'proof.txt')
    const code = await codeOf(service.run('helper', {
      argv: [node, '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', proof],
      timeoutMs: 30_000,
      signal: new AbortController().signal,
    }))
    expect(code).toBe('SECURITY_BACKEND_HELPER_MISMATCH')
    expect(existsSync(proof)).toBe(false)
  })
})
