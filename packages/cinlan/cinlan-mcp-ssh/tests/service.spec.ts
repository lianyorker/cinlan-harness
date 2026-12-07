/**
 * The cinlanMcpSsh service over the real subprocess seam and a stand-in ssh: the host list, the probe verdicts, the
 * pin file, and the entries registered with the MCP manager.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import type { McpServerRegistration } from '@cinlan/clh-mcp-manager'
import CinlanMcpSsh, { type Config } from '../src/index.ts'
import { classifyProbe, isFingerprint, quoteRemote, remoteCommand, sshOptionError } from '../src/ssh-command.ts'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

/** Poll until the condition holds or the budget runs out. */
async function until(condition: () => boolean, budgetMs = 10_000): Promise<void> {
  const deadline = Date.now() + budgetMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('condition not reached in ' + String(budgetMs) + ' ms')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}
const roots: string[] = []
const contexts: Context[] = []
let savedHome: string | undefined

/** The SHA256 fingerprint the stand-in ssh offers for an alias. */
const fingerprintOf = (alias: string): string => 'SHA256:' + alias.padEnd(43, 'x').slice(0, 43)

/** Script what the stand-in ssh prints and how it exits for one alias. */
async function script(alias: string, stderr: string, code: number): Promise<void> {
  await mkdir(join(fixtures, 'state'), { recursive: true })
  await writeFile(join(fixtures, 'state', alias + '.stderr'), stderr)
  await writeFile(join(fixtures, 'state', alias + '.code'), String(code))
}

/** One Host whose Harness home, ssh configuration, and ssh executable live in one temporary directory. */
async function harness(config: Record<string, unknown> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'clh-cinlan-mcp-ssh-'))
  roots.push(root)
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = root
  const bin = join(root, 'bin')
  await mkdir(bin)
  const executable = join(bin, process.platform === 'win32' ? 'fake-ssh.cmd' : 'fake-ssh')
  const node = JSON.stringify(process.execPath)
  const script = JSON.stringify(join(fixtures, 'fake-ssh.mjs'))
  if (process.platform === 'win32') await writeFile(executable, '@' + node + ' ' + script + ' %*\r\n')
  else {
    await writeFile(executable, '#!/bin/sh\nexec ' + node + ' ' + script + ' "$@"\n')
    await chmod(executable, 0o755)
  }
  const sshConfig = join(root, 'ssh-config')
  await writeFile(sshConfig, 'Host web\n  HostName example.net\n  User root\n  Port 2222\n  ProxyJump bastion\n\nHost * !secret\n  User deploy\n')
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  const disposers: ReturnType<typeof vi.fn>[] = []
  const register = vi.fn<(_name: string, _entry: McpServerRegistration) => () => void>(() => {
    const dispose = vi.fn(() => undefined)
    disposers.push(dispose)
    return dispose
  })
  ctx.provide('mcpManager', { register })
  const fiber = await ctx.plugin(CinlanMcpSsh, { sshExecutable: executable, sshConfigFile: sshConfig, ...config })
  await until(() => ctx.get('cinlanMcpSsh') !== undefined)
  const service = ctx.cinlanMcpSsh
  return { ctx, fiber, service, root, register, disposers }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  await rm(join(fixtures, 'state'), { recursive: true, force: true })
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
})

describe('ssh command helpers', () => {
  it('quotes remote words for the remote login shell', () => {
    expect(quoteRemote("it's")).toBe("'it'\\''s'")
    expect(remoteCommand({ host: 'web', command: 'npx', args: ['-y', 'server'], env: { TOKEN: 'a b' }, enabled: true, startupTimeoutMs: 1, toolLoading: 'eager' }))
      .toEqual(["'env'", "'TOKEN=a b'", "'npx'", "'-y'", "'server'"])
  })

  it('accepts Keyword=value rows and refuses the options this package sets', () => {
    expect(sshOptionError('IdentityFile=~/.ssh/id')).toBeUndefined()
    expect(sshOptionError('BatchMode=yes')).toContain('BatchMode')
    expect(sshOptionError('-o x')).toContain('Keyword=value')
    expect(isFingerprint('SHA256:' + 'a'.repeat(43))).toBe(true)
    expect(isFingerprint('MD5:abc')).toBe(false)
  })

  it('classifies a probe from ssh output', () => {
    const key = 'debug1: Server host key: ssh-ed25519 ' + fingerprintOf('web') + '\n'
    expect(classifyProbe(0, key, undefined).verdict).toBe('reachable')
    expect(classifyProbe(255, key + 'Host key verification failed.\n', undefined)).toMatchObject({ verdict: 'unknown-key', fingerprint: fingerprintOf('web') })
    expect(classifyProbe(255, key + 'Host key verification failed.\n', 'SHA256:' + 'b'.repeat(43)).verdict).toBe('changed-key')
    expect(classifyProbe(255, 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\n', undefined).verdict).toBe('changed-key')
    const unreachable = classifyProbe(255, 'ssh: connect to host example.net port 22: Connection timed out\n', undefined)
    expect(unreachable.verdict).toBe('unreachable')
    expect(unreachable.output).toContain('Connection timed out')
  })
})

describe('cinlanMcpSsh', () => {
  it('lists configuration aliases with their resolved target, then manual hosts', async () => {
    const { service } = await harness({ manualHosts: [{ alias: 'lab', target: 'dev@10.0.0.9:2222' }] })
    expect(await service.listHosts(new AbortController().signal)).toEqual([
      { alias: 'web', target: 'root@example.net:2222', proxyJump: 'bastion', source: 'config' },
      { alias: 'lab', target: 'dev@10.0.0.9:2222', source: 'manual' },
    ])
  })

  it('classifies probes as reachable, unknown key, changed key, or unreachable', async () => {
    const key = () => '@HOSTKEY@'
    await script('web', key(), 0)
    await script('10.0.0.1', key() + 'Host key verification failed.\n', 255)
    await script('10.0.0.2', 'WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\n@HOSTKEY@', 255)
    await script('10.0.0.3', 'ssh: connect to host example.net port 22: Connection timed out\n', 255)
    const { service } = await harness({ manualHosts: [{ alias: 'fresh', target: 'fresh@10.0.0.1' }, { alias: 'moved', target: 'moved@10.0.0.2' }, { alias: 'down', target: 'down@10.0.0.3' }] })
    const signal = new AbortController().signal
    expect((await service.probeHost('web', signal)).verdict).toBe('reachable')
    expect(await service.probeHost('fresh', signal)).toMatchObject({ verdict: 'unknown-key', fingerprint: fingerprintOf('10.0.0.1') })
    expect(await service.probeHost('moved', signal)).toMatchObject({ verdict: 'changed-key', fingerprint: fingerprintOf('10.0.0.2') })
    const down = await service.probeHost('down', signal)
    expect(down.verdict).toBe('unreachable')
    expect(down.output).toContain('Connection timed out')
  })

  it('records a matching pin before registering the server and leaves a mismatch unrecorded', async () => {
    await script('lab', '@HOSTKEY@', 0)
    await script('rogue', '@HOSTKEY@', 0)
    const { root, register } = await harness({
      hostKeyPins: { lab: fingerprintOf('lab'), rogue: fingerprintOf('other') },
      manualHosts: [{ alias: 'lab', target: 'dev@10.0.0.9:2222' }, { alias: 'rogue', target: 'dev@10.0.0.10' }],
      sshServers: {
        docs: { host: 'lab', command: 'npx', args: ['-y', 'docs'], env: { TOKEN: 'a b' }, enabled: true, startupTimeoutMs: 5_000, toolLoading: 'on-demand' },
        off: { host: 'lab', command: 'x', args: [], env: {}, enabled: false, startupTimeoutMs: 5_000, toolLoading: 'eager' },
      },
    })
    await until(() => register.mock.calls.length === 1)
    const pinsFile = join(root, 'state', 'cinlan-mcp-ssh', 'known_hosts')
    expect(await readFile(pinsFile, 'utf8')).toContain('lab ssh-ed25519 ')
    expect(await readFile(pinsFile, 'utf8')).not.toContain('rogue')
    const call = register.mock.calls[0]
    if (call === undefined) throw new Error('the manager registered no server')
    const [name, entry] = call
    expect(name).toBe('docs')
    expect(entry).toMatchObject({ transport: 'stdio', startupTimeoutMs: 5_000, toolLoading: 'on-demand' })
    expect(entry.args).toEqual(expect.arrayContaining(['-o', 'UserKnownHostsFile=' + pinsFile, '-o', 'HostKeyAlias=lab', '-p', '2222', 'dev@10.0.0.9', '--', "'TOKEN=a b'"]))
  })

  it("passes a manual host's identity file and jump host to ssh, for probes and registrations alike", async () => {
    await script('lab', '@HOSTKEY@', 0)
    const { service, register } = await harness({
      manualHosts: [{ alias: 'lab', target: 'dev@10.0.0.9:2222', label: 'Lab', identityFile: '~/.ssh/id_lab', proxyJump: 'bastion' }],
      sshServers: { docs: { host: 'lab', command: 'npx', args: [], env: {}, enabled: true, startupTimeoutMs: 5_000, toolLoading: 'eager' } },
    })
    await until(() => register.mock.calls.length === 1)
    const args: readonly string[] = register.mock.calls[0]?.[1].args ?? []
    expect(args).toEqual(expect.arrayContaining(['-i', '~/.ssh/id_lab', '-o', 'ProxyJump=bastion', '-p', '2222', 'dev@10.0.0.9']))
    const listed = await service.listHosts(new AbortController().signal)
    expect(listed.find(entry => entry.alias === 'lab')).toMatchObject({ alias: 'lab', label: 'Lab', identityFile: '~/.ssh/id_lab', proxyJump: 'bastion' })
  })

  it('refuses settings it could not act on, naming the field', () => {
    const settings = (input: Record<string, unknown>): Config => CinlanMcpSsh.Config(input)
    expect(() => { CinlanMcpSsh.validateConfig(settings({})) }).not.toThrow()
    expect(() => { CinlanMcpSsh.validateConfig(settings({ extraSshOptions: ['BatchMode=no'] })) }).toThrow('extraSshOptions: "BatchMode" is set by this package')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ manualHosts: [{ alias: 'a', target: 'a b' }] })) }).toThrow('manualHosts.a: the target is user@host:port')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ manualHosts: [{ alias: 'a', target: 'a', proxyJump: 'not an alias' }] })) }).toThrow('manualHosts.a.proxyJump')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ manualHosts: [{ alias: 'a', target: 'a', identityFile: '-x' }] })) }).toThrow('manualHosts.a.identityFile')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ hostKeyPins: { lab: 'MD5:abc' } })) }).toThrow('hostKeyPins.lab: a pin is a SHA256 fingerprint')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ sshServers: { docs: { host: 'lab', command: ' ' } } })) }).toThrow('sshServers.docs.command: an SSH server requires a command')
    expect(() => { CinlanMcpSsh.validateConfig(settings({ sshServers: { 'bad name': { host: 'lab', command: 'x' } } })) }).toThrow('sshServers.bad name: server name must match')
  })

  it('unregisters every server when the service is disposed', async () => {
    const { fiber, register, disposers } = await harness({
      manualHosts: [{ alias: 'lab', target: 'dev@10.0.0.9' }],
      sshServers: { docs: { host: 'lab', command: 'npx', args: [], env: {}, enabled: true, startupTimeoutMs: 5_000, toolLoading: 'eager' } },
    })
    await until(() => register.mock.calls.length === 1)
    await fiber.dispose()
    expect(disposers).toHaveLength(1)
    expect(disposers[0]).toHaveBeenCalledTimes(1)
  }, 20_000)
})
