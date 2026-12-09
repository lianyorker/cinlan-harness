/**
 * The dynamic-forward tunnel of the security backends over a real Cordis tree,
 * the real subprocess seam, and a stand-in ssh client that binds the loopback
 * port it is given: what the tunnel refuses, the command line it starts, how it
 * becomes ready, and what closing it removes.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '../src/index.ts'
import type { BackendDeclaration, SecurityTunnel } from '../src/types.ts'
import { tunnelSocksUrl, withProxyArgs } from '../src/tunnel.ts'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const node = process.execPath
const roots: string[] = []
const contexts: Context[] = []

/** An OpenSSH configuration with a direct alias and a jump alias. */
const SSH_CONFIG = ['Host ops', '  HostName 10.0.0.9', '  User deploy', '', 'Host bastion', '  HostName 10.0.0.1', ''].join('\n')

/** The facts of the helper an `ssh-helper` backend declares; no host has it. */
const HELPER = { path: '/opt/helper.js', helperHash: 'a'.repeat(64), launch: { kind: 'executable' as const }, workspace: '/workspace' }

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

/** One Host whose ssh executable is the stand-in and whose OpenSSH configuration is local to the test. */
async function harness(options: {
  maxConcurrentPerBackend?: number
  tunnelTimeoutMs?: number
  backends?: BackendDeclaration[]
} = {}): Promise<{ service: CinlanSecurityBackend; ctx: Context; root: string; log: string }> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-tunnel-'))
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
    maxConcurrentPerBackend: options.maxConcurrentPerBackend ?? 2,
    tunnelTimeoutMs: options.tunnelTimeoutMs ?? 15_000,
    backends: [
      { id: 'lab', kind: 'local', label: 'Lab host' },
      { id: 'ops', kind: 'ssh-exec', label: 'Ops host', ssh: { target: 'ops' } },
      { id: 'jumped', kind: 'ssh-exec', label: 'Jumped host', ssh: { target: 'ops', jump: { target: 'bastion' } } },
      { id: 'nested', kind: 'ssh-exec', label: 'Nested host', ssh: { target: 'ops', jump: { target: 'bastion' }, nested: true } },
      { id: 'helper', kind: 'ssh-helper', label: 'Helper host', ssh: { target: 'ops', helper: HELPER } },
      { id: 'down', kind: 'ssh-exec', label: 'Down host', ssh: { target: 'down' } },
      ...options.backends ?? [],
    ],
  })
  const service = ctx.get('securityBackend')
  if (service === undefined) throw new Error('the service did not register')
  return { service, ctx, root, log }
}

/** Every invocation the stand-in ssh client recorded. */
async function invocations(log: string): Promise<string[][]> {
  const text = await readFile(log, 'utf8').catch(() => '')
  return text.split('\n').filter(line => line.length > 0).map(line => JSON.parse(line) as string[])
}

/** The invocations that opened a local forward. */
async function tunnels(log: string): Promise<string[][]> {
  return (await invocations(log)).filter(run => run.includes('-D'))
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

/** Whether the loopback port of one tunnel accepts a connection right now. */
function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port })
    const settle = (accepted: boolean): void => {
      socket.destroy()
      resolve(accepted)
    }
    socket.setTimeout(1000, () => { settle(false) })
    socket.once('connect', () => { settle(true) })
    socket.once('error', () => { settle(false) })
  })
}

/** Open one tunnel on a fresh caller signal. */
function open(service: CinlanSecurityBackend, backendId = 'ops', timeoutMs?: number): Promise<SecurityTunnel> {
  return service.openTunnel(backendId, {
    signal: new AbortController().signal,
    ...timeoutMs === undefined ? {} : { timeoutMs },
  })
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  for (const name of ['FAKE_SSH_LOG', 'FAKE_SSH_G_FORWARD_AGENT', 'FAKE_SSH_TUNNEL_EXIT', 'FAKE_SSH_TUNNEL_SILENT',
    'FAKE_SSH_TUNNEL_GRANDCHILD_PATH', 'FAKE_SSH_TUNNEL_GRANDCHILD_DELAY']) {
    Reflect.deleteProperty(process.env, name)
  }
})

describe('securityBackend.openTunnel refusals', () => {
  it('refuses a local backend, a helper backend, a nested chain, and an unknown backend before anything connects', async () => {
    const { service, log } = await harness()
    expect(await codeOf(open(service, 'lab'))).toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await codeOf(open(service, 'helper'))).toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await codeOf(open(service, 'nested'))).toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await codeOf(open(service, 'nowhere'))).toBe('SECURITY_BACKEND_UNKNOWN')
    expect(await invocations(log)).toEqual([])
  })

  it('opens no tunnel when a hop of the chain cannot be reached', async () => {
    const { service, log } = await harness()
    expect(await codeOf(open(service, 'down'))).toBe('SECURITY_BACKEND_UNREACHABLE')
    expect(await tunnels(log)).toEqual([])
  })

  it('opens no tunnel when a hop OpenSSH reaches itself forwards the agent', async () => {
    const { service, log } = await harness()
    process.env.FAKE_SSH_G_FORWARD_AGENT = 'yes'
    expect(await codeOf(open(service, 'jumped'))).toBe('SECURITY_BACKEND_HOP_UNTRUSTED')
    expect(await tunnels(log)).toEqual([])
  })
})

describe('securityBackend.openTunnel channel', () => {
  it('starts ssh -N -D on a loopback port with the final hop options and no remote command', async () => {
    const { service, log } = await harness()
    const tunnel = await open(service)
    try {
      expect(tunnel.backendId).toBe('ops')
      expect(tunnel.localPort).toBeGreaterThan(0)
      const [run] = await tunnels(log)
      expect(run?.slice(0, 3)).toEqual(['-N', '-D', '127.0.0.1:' + String(tunnel.localPort)])
      expect(run).toContain('BatchMode=yes')
      expect(run).toContain('ForwardAgent=no')
      expect(run).toContain('StrictHostKeyChecking=yes')
      expect(run).toContain('ExitOnForwardFailure=yes')
      // The destination is the last word: the client runs nothing on the final host.
      expect(run?.slice(-2)).toEqual(['--', 'ops'])
      expect(await accepts(tunnel.localPort)).toBe(true)
    } finally {
      await tunnel.close()
    }
  })

  it('reaches a host behind a jump host with the chain it probed', async () => {
    const { service, log } = await harness()
    const tunnel = await open(service, 'jumped')
    try {
      const [run] = await tunnels(log)
      expect(run).toContain('-J')
      expect(run).toContain('bastion')
      expect(run?.slice(-2)).toEqual(['--', 'ops'])
    } finally {
      await tunnel.close()
    }
  })

  it('fails and removes the process range when the client exits before its port answers', async () => {
    const { service, root } = await harness()
    const late = join(root, 'exited-grandchild.txt')
    process.env.FAKE_SSH_TUNNEL_EXIT = '1'
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH = late
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY = '1500'
    expect(await codeOf(open(service))).toBe('SECURITY_BACKEND_TUNNEL_FAILED')
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(existsSync(late)).toBe(false)
  })

  it('fails and removes the process range when the port never answers', async () => {
    const { service, root } = await harness({ tunnelTimeoutMs: 1_000 })
    const late = join(root, 'silent-grandchild.txt')
    process.env.FAKE_SSH_TUNNEL_SILENT = '1'
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH = late
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY = '1500'
    const startedAt = Date.now()
    expect(await codeOf(open(service))).toBe('SECURITY_BACKEND_TUNNEL_FAILED')
    expect(Date.now() - startedAt).toBeLessThan(20_000)
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(existsSync(late)).toBe(false)
  })

  it('closes idempotently and removes the whole process range', async () => {
    const { service, root } = await harness()
    const late = join(root, 'grandchild.txt')
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH = late
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY = '1500'
    const tunnel = await open(service)
    await tunnel.close()
    await tunnel.close()
    expect(await accepts(tunnel.localPort)).toBe(false)
    // The grandchild would write its file 1.5 s after the tunnel opened; a surviving range would leave it behind.
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(existsSync(late)).toBe(false)
    expect((await tunnel.done).reason).toBe('closed')
  })

  it('counts an open tunnel against the backend limit', async () => {
    const { service } = await harness({ maxConcurrentPerBackend: 1 })
    const tunnel = await open(service)
    expect(await codeOf(open(service))).toBe('SECURITY_BACKEND_BUSY')
    await tunnel.close()
    const second = await open(service)
    await second.close()
  })

  it('leaves no tunnel behind when the Host unloads', async () => {
    const { service, ctx, root } = await harness()
    const late = join(root, 'orphan.txt')
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH = late
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY = '1500'
    const tunnel = await open(service)
    await ctx.fiber.dispose()
    contexts.pop()
    expect(await accepts(tunnel.localPort)).toBe(false)
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(existsSync(late)).toBe(false)
  })

  it('leaves no tunnel behind when the backend declaration is withdrawn', async () => {
    const { service, root } = await harness()
    const late = join(root, 'withdrawn.txt')
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_PATH = late
    process.env.FAKE_SSH_TUNNEL_GRANDCHILD_DELAY = '1500'
    const withdraw = service.register({ id: 'spare', kind: 'ssh-exec', label: 'Spare host', ssh: { target: 'ops' } })
    const tunnel = await open(service, 'spare')
    await withdraw()
    expect(await accepts(tunnel.localPort)).toBe(false)
    await new Promise(resolve => setTimeout(resolve, 3_000))
    expect(existsSync(late)).toBe(false)
  })
})

describe('the proxy arguments of a tunnel call', () => {
  it('names the tunnel endpoint and replaces the placeholder word by word', () => {
    expect(tunnelSocksUrl(1080)).toBe('socks5h://127.0.0.1:1080')
    expect(withProxyArgs(['curl', 'https://10.0.0.5'], ['--proxy', '{socks}'], 'socks5h://127.0.0.1:1080'))
      .toEqual(['curl', 'https://10.0.0.5', '--proxy', 'socks5h://127.0.0.1:1080'])
    expect(withProxyArgs(['tool'], ['--proxy={socks}', '--quiet'], 'socks5h://127.0.0.1:9'))
      .toEqual(['tool', '--proxy=socks5h://127.0.0.1:9', '--quiet'])
  })

  it('keeps a word that holds a space or a quote as the one word the declaration wrote', () => {
    const injected = withProxyArgs(['tool'], ['--header', 'X-Name: a b', '--proxy', '{socks}', '--note', 'a "b" $HOME; ls'], 'socks5h://127.0.0.1:9')
    expect(injected).toEqual([
      'tool', '--header', 'X-Name: a b', '--proxy', 'socks5h://127.0.0.1:9', '--note', 'a "b" $HOME; ls',
    ])
  })
})
