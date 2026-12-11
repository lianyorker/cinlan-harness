/**
 * The securityToolkit service over a real Cordis tree, the real backend
 * registry, the real egress service, and a stand-in ssh client: the probe of
 * every declared tool, the fail-closed decisions of the gate, and the preflight
 * report that never reports an unreadable item as green.
 *
 * The toolchain service reads the authorization mode from the `securityScope`
 * service only for the preflight, and only a harness that mounts one reports
 * `open`; the other harnesses keep the strict rule.
 */
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context, type Fiber } from '@cinlan/cordis'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import CinlanSecurityBackend from '@cinlan/clh-cinlan-security-backend'
import type { ProxyPool, SecurityExecGateRequest } from '@cinlan/clh-cinlan-security-backend'
import CinlanSecurityEgress from '@cinlan/clh-cinlan-security-egress'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import CinlanSecurityToolkit from '../src/index.ts'
import type { ToolDeclaration } from '../src/types.ts'

// Every case probes real processes on two machines, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cinlan-security-backend', 'tests', 'fixtures')
const node = process.execPath
const HOST_ADDRESS = '203.0.113.10'
const REMOTE_ADDRESS = '198.51.100.7'

/** A tool that is installed on this machine and on the stand-in remote host. */
const NODE_TOOL: ToolDeclaration = {
  name: 'node',
  probeArgv: ['{locator}', 'node'],
  versionArgv: ['node', '--version'],
  requiredFor: ['recon', 'scan'],
}

/** A tool no machine has. */
const ABSENT_TOOL: ToolDeclaration = {
  name: 'absent-tool',
  probeArgv: ['{locator}', 'absent-tool-xyz'],
  requiredFor: ['exploit'],
}

/** A tool whose probe program cannot be started, so nothing can be read. */
const UNREADABLE_TOOL: ToolDeclaration = {
  name: 'unreadable-tool',
  probeArgv: ['unreadable-program-xyz'],
  requiredFor: ['lateral'],
}

/** A tool only the stand-in remote host has. */
const REMOTE_TOOL: ToolDeclaration = {
  name: 'remote-tool',
  probeArgv: ['node', '-e', 'process.exit(process.env.FAKE_SSH_REMOTE === "1" ? 0 : 1)'],
  requiredFor: ['scan'],
}

/** A tool whose presence probe answers but whose version cannot be read. */
const VERSIONLESS_TOOL: ToolDeclaration = {
  name: 'versionless-tool',
  probeArgv: ['{locator}', 'node'],
  versionArgv: ['node', '-e', 'process.exit(1)'],
  requiredFor: ['scan'],
}

const roots: string[] = []
const contexts: Context[] = []
const saved: Record<string, string | undefined> = {
  FAKE_SSH_MODE: process.env.FAKE_SSH_MODE,
  FAKE_SSH_EGRESS_URL: process.env.FAKE_SSH_EGRESS_URL,
  FAKE_SSH_HANG: process.env.FAKE_SSH_HANG,
}
let server: Server | undefined
let origin = ''

/** Start the endpoints the egress probes ask, on a port the operating system picks. */
async function startEndpoints(): Promise<void> {
  server = createServer((request, response) => {
    const body = request.url === '/remote' ? REMOTE_ADDRESS : HOST_ADDRESS
    response.writeHead(200, { 'content-type': 'text/plain' }).end(body)
  })
  await new Promise<void>((resolve) => { server?.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  origin = `http://127.0.0.1:${String(port)}`
}

/**
 * One Host with a local backend, a stand-in remote backend, and the policy services.
 * @param toolkit - the declared tools and the probe limits.
 * @param backends - the stand-in remote backends; the default is one reachable host.
 * @param helperBackends - the `ssh-helper` backends.
 * @param authorization - mounts the authorization service with this mode; the default mounts none.
 * @returns the toolchain service and its Host context.
 */
async function harness(
  toolkit: { tools?: ToolDeclaration[]; probeTtlMs?: number; probeTimeoutMs?: number } = {},
  backends?: { id: string; target: string; jump?: { target: string }; pool?: ProxyPool }[],
  helperBackends?: { id: string; target: string; jump?: { target: string } }[],
  authorization?: 'open' | 'strict',
): Promise<{ service: CinlanSecurityToolkit; ctx: Context }> {
  const root = await mkdtemp(join(tmpdir(), 'clh-security-toolkit-'))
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
    backends: [
      { id: 'lab', kind: 'local', label: 'Lab host' },
      ...(backends ?? [{ id: 'ops', target: 'ops' }]).map(entry => ({
        id: entry.id,
        kind: 'ssh-exec' as const,
        label: 'Remote ' + entry.id,
        ssh: { target: entry.target, ...entry.jump === undefined ? {} : { jump: entry.jump } },
        ...entry.pool === undefined ? {} : { proxy: entry.pool },
      })),
      ...(helperBackends ?? []).map(entry => ({
        id: entry.id,
        kind: 'ssh-helper' as const,
        label: 'Helper ' + entry.id,
        ssh: {
          target: entry.target,
          ...entry.jump === undefined ? {} : { jump: entry.jump },
          // The helper facts are never reached on this host: the channel refuses the declaration or finds no helper.
          helper: {
            path: '/opt/clh/helper.js',
            helperHash: 'a'.repeat(64),
            launch: { kind: 'executable' as const },
            workspace: '/workspace',
          },
        },
      })),
    ],
  })
  await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [origin + '/host'] })
  if (authorization !== undefined) await ctx.plugin(CinlanSecurityScope, { authorization })
  await ctx.plugin(CinlanSecurityToolkit, { tools: [NODE_TOOL], ...toolkit })
  const service = ctx.get('securityToolkit')
  if (service === undefined) throw new Error('the service did not register')
  return { service, ctx }
}

/** One gate request for one backend, with the fields a test may vary. */
function request(overrides: Partial<SecurityExecGateRequest> = {}): SecurityExecGateRequest {
  return {
    backendId: 'lab',
    backendKind: 'local',
    action: 'scan',
    target: '10.0.0.5',
    scope: 'lab',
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
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) Reflect.deleteProperty(process.env, name)
    else process.env[name] = value
  }
})

describe('securityToolkit.probe', () => {
  it('reads presence and version on this machine and on a remote backend', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] })
    for (const backendId of ['lab', 'ops']) {
      const chain = await service.probe(backendId)
      const finding = chain.tools.find(tool => tool.name === 'node')
      expect(finding?.state).toBe('present')
      expect(finding?.version).toMatch(/^v\d+/)
    }
  })

  it('reports a tool no machine has as missing and a tool whose probe cannot start as unknown', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [ABSENT_TOOL, UNREADABLE_TOOL] })
    const chain = await service.probe('lab')
    expect(chain.tools.find(tool => tool.name === 'absent-tool')?.state).toBe('missing')
    expect(chain.tools.find(tool => tool.name === 'unreadable-tool')?.state).toBe('unknown')
  })

  it('does not trust a tool whose version cannot be read', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [VERSIONLESS_TOOL] })
    const chain = await service.probe('lab')
    expect(chain.tools.find(tool => tool.name === 'versionless-tool')).toEqual({ name: 'versionless-tool', state: 'unknown' })
  })

  it('reports a probe that never answers as unknown', async () => {
    await startEndpoints()
    process.env.FAKE_SSH_HANG = 'remote-tool'
    const { service } = await harness({ tools: [REMOTE_TOOL], probeTimeoutMs: 400 })
    const chain = await service.probe('ops')
    expect(chain.tools.find(tool => tool.name === 'remote-tool')?.state).toBe('unknown')
    expect(chain.failure).toBe('SECURITY_BACKEND_TIMEOUT')
  })

  it('re-probes after the cache expires and after invalidate', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL], probeTtlMs: 1 })
    expect((await service.probe('lab')).tools.find(tool => tool.name === 'node')?.state).toBe('present')
    await new Promise(resolve => setTimeout(resolve, 20))
    const again = await service.probe('lab')
    expect(again.checkedAt).toBeGreaterThan(0)
    service.invalidate('lab')
    expect(service.describe('lab')).toBeUndefined()
    expect((await service.probe('lab')).tools).toHaveLength(1)
  })

  it('rejects a tool declared twice', async () => {
    await startEndpoints()
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(LocalSubprocessRuntime)
    await ctx.plugin(CinlanSecurityBackend, { backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }] })
    await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [] })
    await expect(ctx.plugin(CinlanSecurityToolkit, { tools: [NODE_TOOL, NODE_TOOL] }))
      .rejects.toThrow(/declared twice/)
  })
})

describe('securityToolkit.authorize', () => {
  it('allows a declared tool that is present on the selected backend', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, REMOTE_TOOL] })
    expect(await service.authorize(request())).toEqual({ kind: 'allow' })
    expect(await service.authorize(request({ backendId: 'ops', backendKind: 'ssh-exec', program: 'remote-tool', argv: ['remote-tool'] })))
      .toEqual({ kind: 'allow' })
  })

  it('refuses a program this deployment does not declare', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, ABSENT_TOOL] })
    const denied = await service.authorize(request({ program: 'curl', argv: ['curl', 'https://example.com'] }))
    expect(codeOf(denied)).toBe('SECURITY_TOOL_NOT_DECLARED')
    expect(denied.kind === 'deny' && denied.error.message).toContain('Declared tools: node, absent-tool')
  })

  it('refuses a missing tool and names the three ways forward', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, REMOTE_TOOL] })
    const denied = await service.authorize(request({ program: 'remote-tool', argv: ['remote-tool'] }))
    expect(codeOf(denied)).toBe('SECURITY_TOOL_MISSING')
    const message = denied.kind === 'deny' ? denied.error.message : ''
    expect(message).toContain('Three ways forward')
    expect(message).toContain('(1) ask the user to install "remote-tool" on backend "lab"')
    expect(message).toContain('(2) call it again with "backend" set to one where "remote-tool" is present: ops')
    expect(message).toContain('(3) use another declared tool that covers the "scan" action and is present on "lab": node')
  })

  it('says so when no other backend and no equivalent tool can take over', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [ABSENT_TOOL] })
    const denied = await service.authorize(request({ program: 'absent-tool', argv: ['absent-tool'] }))
    const message = denied.kind === 'deny' ? denied.error.message : ''
    expect(message).toContain('(2) no other backend has "absent-tool" present')
    expect(message).toContain('(3) no other declared tool covers the "scan" action on "lab"')
  })

  it('refuses a tool whose presence could not be read', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [UNREADABLE_TOOL] })
    const denied = await service.authorize(request({ program: 'unreadable-tool', argv: ['unreadable-tool'] }))
    expect(codeOf(denied)).toBe('SECURITY_TOOL_UNKNOWN')
    expect(denied.kind === 'deny' && denied.error.message).toContain('could not be determined')
  })
})

describe('securityToolkit.authorize under open authorization', () => {
  it('allows a program the manifest does not declare, and probes nothing for it', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, ABSENT_TOOL] })
    expect(await service.authorize(request({
      open: true, program: 'curl', argv: ['curl', 'https://example.com'],
    }))).toEqual({ kind: 'allow' })
    // Without the open mark the same program is still refused.
    expect(codeOf(await service.authorize(request({ program: 'curl', argv: ['curl'] }))))
      .toBe('SECURITY_TOOL_NOT_DECLARED')
  })

  it('still refuses a declared tool that is missing on the backend and one whose presence could not be read', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, REMOTE_TOOL, UNREADABLE_TOOL] })
    const missing = await service.authorize(request({ open: true, program: 'remote-tool', argv: ['remote-tool'] }))
    expect(codeOf(missing)).toBe('SECURITY_TOOL_MISSING')
    expect(missing.kind === 'deny' && missing.error.message).toContain('Three ways forward')
    expect(codeOf(await service.authorize(request({
      open: true, program: 'unreadable-tool', argv: ['unreadable-tool'],
    })))).toBe('SECURITY_TOOL_UNKNOWN')
  })
})

describe('securityToolkit.preflight', () => {
  it('reports a ready backend as ok with every item green', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] })
    const report = await service.preflight('ops')
    expect(report.status).toBe('ok')
    expect(report.checks.map(check => check.check + ':' + check.status)).toEqual([
      'connectivity:ok', 'host-key:ok', 'jump-chain:ok', 'hop-trust:ok', 'egress:ok', 'proxy-pool:ok', 'toolchain:ok',
      'resources:ok', 'helper:ok',
    ])
    expect(report.checks.find(check => check.check === 'helper')?.detail).toContain('needs no helper')
    expect(report.checks.find(check => check.check === 'jump-chain')?.detail).toContain('no jump host')
  })

  it('reports a missing tool and a mismatched egress as blocked', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL, ABSENT_TOOL] })
    // The stand-in remote host now answers with the address this machine uses.
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    const report = await service.preflight('ops')
    expect(report.status).toBe('blocked')
    expect(report.checks.find(check => check.check === 'egress')?.status).toBe('blocked')
    expect(report.checks.find(check => check.check === 'toolchain')?.status).toBe('blocked')
  })

  it('reports an unreachable backend and a refused host key as blocked', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] }, [{ id: 'down-vm', target: 'down' }, { id: 'key-vm', target: 'unknown' }])
    const down = await service.preflight('down-vm')
    expect(down.status).toBe('blocked')
    expect(down.checks.find(check => check.check === 'connectivity')?.status).toBe('blocked')
    const key = await service.preflight('key-vm')
    expect(key.checks.find(check => check.check === 'host-key')?.status).toBe('blocked')
  })

  it('reports the chain of a backend behind a jump host and refuses one whose jump host is down', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] }, [
      { id: 'jumped', target: 'ops', jump: { target: 'bastion' } },
      { id: 'down-jump', target: 'ops', jump: { target: 'down' } },
    ])
    const ready = await service.preflight('jumped')
    expect(ready.checks.find(check => check.check === 'jump-chain')).toMatchObject({ status: 'ok' })
    expect(ready.checks.find(check => check.check === 'jump-chain')?.detail).toContain('2 hops')
    expect(ready.checks.find(check => check.check === 'hop-trust')).toMatchObject({ status: 'ok' })
    const refused = await service.preflight('down-jump')
    expect(refused.status).toBe('blocked')
    expect(refused.checks.find(check => check.check === 'jump-chain')?.status).toBe('blocked')
    expect(refused.checks.find(check => check.check === 'connectivity')?.status).toBe('blocked')
  })

  it('never reports an unreadable item as green', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [UNREADABLE_TOOL] })
    const report = await service.preflight('lab')
    expect(report.status).toBe('unknown')
    expect(report.checks.find(check => check.check === 'toolchain')?.status).toBe('unknown')
  })

  it('reports a deployment without declared tools as need-config', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [] })
    const report = await service.preflight('lab')
    expect(report.status).toBe('need-config')
    expect(report.checks.find(check => check.check === 'connectivity')?.status).toBe('unknown')
    expect(report.checks.find(check => check.check === 'toolchain')?.status).toBe('need-config')
  })

  describe('under open authorization', () => {
    it('reports a missing declared tool as ok and names it, because it does not stop the backend', async () => {
      await startEndpoints()
      const { service } = await harness({ tools: [NODE_TOOL, ABSENT_TOOL] }, undefined, undefined, 'open')
      const report = await service.preflight('lab')
      expect(report.status).toBe('ok')
      expect(report.checks.find(check => check.check === 'toolchain')).toMatchObject({ status: 'ok' })
      expect(report.checks.find(check => check.check === 'toolchain')?.detail)
        .toContain('not installed: absent-tool; authorization is open')
    })

    it('reports an empty manifest as ok for the toolchain item, without claiming what nothing measured', async () => {
      await startEndpoints()
      const { service } = await harness({ tools: [] }, undefined, undefined, 'open')
      const report = await service.preflight('lab')
      expect(report.checks.find(check => check.check === 'toolchain')).toMatchObject({ status: 'ok' })
      expect(report.checks.find(check => check.check === 'toolchain')?.detail).toContain('no tool is declared')
      // No probe ran, so connectivity and capacity stay unknown; nothing is blocked or asked for.
      expect(report.status).toBe('unknown')
      expect(report.checks.filter(check => check.status === 'blocked' || check.status === 'need-config')).toEqual([])
    })

    it('keeps a tool whose presence could not be read as unknown', async () => {
      await startEndpoints()
      const { service } = await harness({ tools: [UNREADABLE_TOOL] }, undefined, undefined, 'open')
      expect((await service.preflight('lab')).checks.find(check => check.check === 'toolchain'))
        .toMatchObject({ status: 'unknown' })
    })
  })

  it('reports a helper that does not answer as blocked, never as ready', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] }, [], [{ id: 'helper-vm', target: 'ops' }])
    const report = await service.preflight('helper-vm')
    expect(report.status).toBe('blocked')
    expect(report.checks.find(check => check.check === 'helper')).toMatchObject({ status: 'blocked' })
    expect(report.checks.find(check => check.check === 'helper')?.detail).toContain('no helper answered')
  })

  it('reports a helper the channel cannot carry as unknown, without connecting to it', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] }, [], [{ id: 'jumped-helper', target: 'ops', jump: { target: 'bastion' } }])
    const report = await service.preflight('jumped-helper')
    // The declaration cannot be carried, so the item is unreadable rather than green or blocked.
    expect(report.checks.find(check => check.check === 'helper')).toMatchObject({ status: 'unknown' })
    expect(report.checks.find(check => check.check === 'helper')?.detail).toContain('could not be read')
    expect(report.status).not.toBe('ok')
  })
})

describe('the proxy arguments a tunnel call appends', () => {
  /** The declared tool, with the proxy arguments a tunnel call appends to its command line. */
  const PROXY_TOOL: ToolDeclaration = { ...NODE_TOOL, proxyArgs: ['--proxy', '{socks}'] }

  /** One Host with the three services and one tool manifest, without the probe endpoints. */
  async function proxyHarness(tools: ToolDeclaration[]): Promise<{ ctx: Context; fiber: Fiber }> {
    const ctx = new Context()
    contexts.push(ctx)
    await ctx.plugin(LocalSubprocessRuntime)
    await ctx.plugin(CinlanSecurityBackend, { backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }] })
    await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [] })
    const fiber = await ctx.plugin(CinlanSecurityToolkit, { tools })
    return { ctx, fiber }
  }

  it('answers the words one declared tool states and nothing for a tool that states none', async () => {
    await startEndpoints()
    const { ctx } = await proxyHarness([PROXY_TOOL, ABSENT_TOOL])
    expect(ctx.securityBackend.proxyArgs('node')).toEqual(['--proxy', '{socks}'])
    expect(ctx.securityBackend.proxyArgs('absent-tool')).toBeUndefined()
    expect(ctx.securityBackend.proxyArgs('undeclared-tool')).toBeUndefined()
  })

  it('withdraws its answer when the service is disposed', async () => {
    await startEndpoints()
    const { ctx, fiber } = await proxyHarness([PROXY_TOOL])
    expect(ctx.securityBackend.proxyArgs('node')).toEqual(['--proxy', '{socks}'])
    await fiber.dispose()
    expect(ctx.securityBackend.proxyArgs('node')).toBeUndefined()
  })

  it('rejects a declaration whose proxy arguments cannot carry the endpoint', async () => {
    await startEndpoints()
    for (const proxyArgs of [['--proxy'], [], ['--proxy', '']]) {
      const ctx = new Context()
      contexts.push(ctx)
      await ctx.plugin(LocalSubprocessRuntime)
      await ctx.plugin(CinlanSecurityBackend, { backends: [{ id: 'lab', kind: 'local', label: 'Lab host' }] })
      await ctx.plugin(CinlanSecurityEgress, { egressProbeUrls: [] })
      await expect(ctx.plugin(CinlanSecurityToolkit, { tools: [{ ...NODE_TOOL, proxyArgs }] }))
        .rejects.toThrow(/proxy argument/)
    }
  })
})

describe('the proxy pool item of the preflight', () => {
  /** One pool whose wrapper is the program a test names. */
  function pool(program: string): ProxyPool {
    return {
      entries: [{ id: 'airport-1', endpoint: '127.0.0.1:21000' }, { id: 'resi-1', endpoint: '127.0.0.1:16666' }],
      wrapper: { program, args: ['-f', '/etc/pc/{entry}.conf'] },
      stageEntries: { scan: 'airport-1' },
    }
  }

  it('reports a wrapper that is present as ok, and one that is undeclared, missing, or unreadable as it is', async () => {
    await startEndpoints()
    const ready = await harness({ tools: [NODE_TOOL] }, [{ id: 'pool-vm', target: 'ops', pool: pool('node') }])
    const ok = await ready.service.preflight('pool-vm')
    expect(ok.checks.find(check => check.check === 'proxy-pool')).toMatchObject({ status: 'ok' })
    expect(ok.checks.find(check => check.check === 'proxy-pool')?.detail).toContain('2 entry(ies)')

    const undeclared = await harness({ tools: [NODE_TOOL] }, [{ id: 'pool-vm', target: 'ops', pool: pool('proxychains4') }])
    const gap = await undeclared.service.preflight('pool-vm')
    expect(gap.checks.find(check => check.check === 'proxy-pool')).toMatchObject({ status: 'need-config' })
    expect(gap.checks.find(check => check.check === 'proxy-pool')?.detail).toContain('not declared as a tool: proxychains4')

    const missingTool: ToolDeclaration = {
      name: 'wrapper-missing', probeArgv: ['{locator}', 'wrapper-missing-xyz'], requiredFor: [],
    }
    const missing = await harness({ tools: [NODE_TOOL, missingTool] }, [{ id: 'pool-vm', target: 'ops', pool: pool('wrapper-missing') }])
    expect((await missing.service.preflight('pool-vm')).checks.find(check => check.check === 'proxy-pool'))
      .toMatchObject({ status: 'blocked' })

    // A probe that never answers is the unreadable case: it is reported as unknown, never as green.
    const hangingTool: ToolDeclaration = {
      name: 'wrapper-hang',
      probeArgv: ['node', '-e', 'setTimeout(() => {}, 10000)', 'wrapper-hang'],
      requiredFor: [],
    }
    process.env.FAKE_SSH_HANG = 'wrapper-hang'
    const unknown = await harness(
      { tools: [NODE_TOOL, hangingTool], probeTimeoutMs: 400 },
      [{ id: 'pool-vm', target: 'ops', pool: pool('wrapper-hang') }],
    )
    expect((await unknown.service.preflight('pool-vm')).checks.find(check => check.check === 'proxy-pool'))
      .toMatchObject({ status: 'unknown' })
  })

  it('reports a backend without a pool as ok, so it is unaffected by the item', async () => {
    await startEndpoints()
    const { service } = await harness({ tools: [NODE_TOOL] })
    const report = await service.preflight('ops')
    expect(report.checks.find(check => check.check === 'proxy-pool')).toMatchObject({ status: 'ok' })
    expect(report.checks.find(check => check.check === 'proxy-pool')?.detail).toContain('declares no proxy pool')
  })
})
