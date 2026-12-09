/**
 * The persistent terminal channel of the security backends over a real Cordis
 * tree, the real subprocess seam, and a stand-in ssh client that behaves like a
 * remote login shell: what the channel refuses, what one open channel carries,
 * and what closing it removes.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '../src/index.ts'
import type { BackendDeclaration, SecurityTerminalHandle } from '../src/types.ts'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const node = process.execPath
const roots: string[] = []
const contexts: Context[] = []

/** An OpenSSH configuration with a direct alias and a jump alias. */
const SSH_CONFIG = ['Host ops', '  HostName 10.0.0.9', '  User deploy', '', 'Host bastion', '  HostName 10.0.0.1', ''].join('\n')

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

/** One Host whose ssh executable runs the interactive stand-in and whose probe client answers. */
async function harness(backends: BackendDeclaration[], maxConcurrentPerBackend = 2): Promise<{
  service: CinlanSecurityBackend
  ctx: Context
  root: string
  log: string
}> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-terminal-'))
  roots.push(root)
  const bin = join(root, 'bin')
  await mkdir(bin)
  const probe = await standIn(bin, 'fake-ssh', join(fixtures, 'fake-shell-ssh.mjs'))
  const sshConfigFile = join(root, 'ssh-config')
  await writeFile(sshConfigFile, SSH_CONFIG)
  const log = join(root, 'ssh-invocations.log')
  process.env.FAKE_SSH_LOG = log
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(CinlanSecurityBackend, {
    sshExecutable: probe,
    sshConfigFile,
    maxConcurrentPerBackend,
    backends: [
      { id: 'lab', kind: 'local', label: 'Lab host' },
      { id: 'ops', kind: 'ssh-exec', label: 'Ops host', ssh: { target: 'ops' } },
      { id: 'nested', kind: 'ssh-exec', label: 'Nested host', ssh: { target: 'ops', jump: { target: 'bastion' }, nested: true } },
      ...backends,
    ],
  })
  const service = ctx.get('securityBackend')
  if (service === undefined) throw new Error('the service did not register')
  return { service, ctx, root, log }
}

/** Every invocation the probe client recorded. */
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

/** Wait until one collected text holds a marker. */
async function waitFor(read: () => string, marker: string, ms = 20_000): Promise<void> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (read().includes(marker)) return
    await new Promise((resolve) => { setTimeout(resolve, 50) })
  }
  throw new Error(`the terminal never printed ${JSON.stringify(marker)}; it printed ${JSON.stringify(read())}`)
}

/** Open one channel on the interactive stand-in and collect everything it prints. */
async function open(service: CinlanSecurityBackend, options: { timeoutMs?: number } = {}): Promise<{
  channel: SecurityTerminalHandle
  output: () => string
}> {
  let text = ''
  const channel = await service.openTerminal('ops', {
    rows: 24,
    cols: 80,
    terminalType: 'dumb',
    signal: new AbortController().signal,
    ...options,
  })
  channel.onData((chunk) => { text += chunk })
  return { channel, output: () => text }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  Reflect.deleteProperty(process.env, 'FAKE_SSH_LOG')
  Reflect.deleteProperty(process.env, 'FAKE_SHELL_GRANDCHILD_PATH')
  Reflect.deleteProperty(process.env, 'FAKE_SHELL_GRANDCHILD_DELAY')
})

describe('securityBackend.openTerminal refusals', () => {
  it('refuses a local backend, an unusable request, and an unknown backend', async () => {
    const { service } = await harness([])
    const signal = new AbortController().signal
    expect(await codeOf(service.openTerminal('lab', { rows: 24, cols: 80, terminalType: 'dumb', signal })))
      .toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await codeOf(service.openTerminal('ops', { rows: 0, cols: 80, terminalType: 'dumb', signal })))
      .toBe('SECURITY_BACKEND_INVALID')
    expect(await codeOf(service.openTerminal('ops', { rows: 24, cols: 80, terminalType: '', signal })))
      .toBe('SECURITY_BACKEND_INVALID')
    expect(await codeOf(service.openTerminal('ops', { rows: 24, cols: 80, terminalType: 'dumb', signal, timeoutMs: 0 })))
      .toBe('SECURITY_BACKEND_INVALID')
    expect(await codeOf(service.openTerminal('nowhere', { rows: 24, cols: 80, terminalType: 'dumb', signal })))
      .toBe('SECURITY_BACKEND_UNKNOWN')
  })

  it('refuses a nested chain before it opens any connection', async () => {
    const { service, log } = await harness([])
    const code = await codeOf(service.openTerminal('nested', {
      rows: 24, cols: 80, terminalType: 'dumb', signal: new AbortController().signal,
    }))
    expect(code).toBe('SECURITY_BACKEND_CHANNEL_UNAVAILABLE')
    expect(await invocations(log)).toEqual([])
  })

  it('refuses a declaration the helper channel cannot carry before it opens any connection', async () => {
    const { service, log } = await harness([{
      id: 'jumped-helper',
      kind: 'ssh-helper',
      label: 'Jumped helper',
      ssh: {
        target: 'ops',
        jump: { target: 'bastion' },
        helper: { path: '/opt/helper.js', helperHash: 'a'.repeat(64), launch: { kind: 'executable' }, workspace: '/workspace' },
      },
    }])
    const code = await codeOf(service.openTerminal('jumped-helper', {
      rows: 24, cols: 80, terminalType: 'dumb', signal: new AbortController().signal,
    }))
    expect(code).toBe('SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED')
    expect(await invocations(log)).toEqual([])
  })
})

describe('securityBackend.openTerminal channel', () => {
  // Input delivery to a terminal child is a property of the host's terminal driver; this host's Windows console
  // driver echoes input without delivering it, so the round trip is proved where the driver delivers it.
  const posixOnly = process.platform === 'win32' ? it.skip : it

  posixOnly('carries input to the remote program and its answer back', async () => {
    const { service } = await harness([])
    const { channel, output } = await open(service)
    await waitFor(output, 'ready')
    await channel.write('echo hello\n')
    await waitFor(output, 'answered:echo hello')
    await channel.close()
  })

  it('removes the whole process range when the channel closes, and closes idempotently', async () => {
    const { service, root } = await harness([])
    const late = join(root, 'grandchild.txt')
    process.env.FAKE_SHELL_GRANDCHILD_PATH = late
    process.env.FAKE_SHELL_GRANDCHILD_DELAY = '1500'
    const { channel, output } = await open(service)
    await waitFor(output, 'ready')
    await channel.close()
    await channel.close()
    // The grandchild would write its file 1.5 s after the channel opened; a surviving range would leave it behind.
    await new Promise((resolve) => { setTimeout(resolve, 3_000) })
    expect(existsSync(late)).toBe(false)
    expect((await channel.done).reason).toBe('closed')
  })

  it('counts an open channel against the backend limit', async () => {
    const { service } = await harness([], 1)
    const { channel, output } = await open(service)
    await waitFor(output, 'ready')
    const code = await codeOf(service.openTerminal('ops', {
      rows: 24, cols: 80, terminalType: 'dumb', signal: new AbortController().signal,
    }))
    expect(code).toBe('SECURITY_BACKEND_BUSY')
    await channel.close()
    // The slot returns with the channel, so the next channel opens.
    const second = await open(service)
    await waitFor(second.output, 'ready')
    await second.channel.close()
  })

  it('closes the channel when its lifetime ends', async () => {
    const { service } = await harness([])
    const { channel, output } = await open(service, { timeoutMs: 8_000 })
    await waitFor(output, 'ready')
    const outcome = await channel.done
    expect(outcome.reason).toBe('timeout')
  })

  it('leaves no channel behind when the Host unloads', async () => {
    const { service, ctx, root } = await harness([])
    const late = join(root, 'orphan.txt')
    process.env.FAKE_SHELL_GRANDCHILD_PATH = late
    process.env.FAKE_SHELL_GRANDCHILD_DELAY = '1500'
    const { channel, output } = await open(service)
    await waitFor(output, 'ready')
    await ctx.fiber.dispose()
    contexts.pop()
    await new Promise((resolve) => { setTimeout(resolve, 3_000) })
    expect(existsSync(late)).toBe(false)
    expect((await channel.done).reason).toBe('closed')
  })
})
