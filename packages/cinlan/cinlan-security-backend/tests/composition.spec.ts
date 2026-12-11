/**
 * REAL composition: a test-only cordis.yml is booted through the Loader over the
 * real tool registry, agent registry, agent loop, subprocess seam, and the four
 * security services, and every claim is proved on the tool executor
 * (`ctx.tools.execute()`) rather than on a service method.
 *
 * Three Agents share one Host. The first mounts the scope session entry and the
 * backend session entry; the second mounts only the backend session entry, so
 * the tool body is the only enforcement point; the third mounts nothing, which
 * is the structural guarantee that an ordinary session has no `security_exec`.
 *
 * The remote backends run through a stand-in ssh client that behaves like a
 * remote host: it executes the quoted remote words on this machine, answers the
 * egress probe with its own network identity, and can be told never to answer.
 *
 * The authorization service defaults to `open`; every boot here configures
 * `strict` unless a case states otherwise, so the denial cases keep their
 * meaning, and the open cases boot the service with no `authorization` at all.
 */
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context, Logger, type Fiber } from '@cinlan/cordis'
import Loader, { ModuleLoaderV2 } from '@cinlan/cordis-plugin-loader'
import Include from '@cinlan/cordis-plugin-include'
import { brandString } from '@cinlan/clh-brand'
import type { Agent } from '@cinlan/clh-agent'
import AgentRegistry from '@cinlan/clh-agent'
import AgentLoop from '@cinlan/clh-agent-loop'
import LlmRuntime from '@cinlan/clh-llm'
import type { ToolCallId } from '@cinlan/clh-llm/types'
import SessionStore, { type SessionId } from '@cinlan/clh-session'
import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import SystemPrompt from '@cinlan/clh-system-prompt'
import ToolRuntime from '@cinlan/clh-tools'
import * as NativeRoot from '@cinlan/clh-tool-registry-native'
import { defineContentToolFixture, executeModelToolFixture } from '@cinlan/clh-tool-testkit'
import CinlanSecurityScope from '@cinlan/clh-cinlan-security-scope'
import * as scopeSession from '@cinlan/clh-cinlan-security-scope/session'
import CinlanSecurityEgress from '@cinlan/clh-cinlan-security-egress'
import CinlanSecurityToolkit from '@cinlan/clh-cinlan-security-toolkit'
import type { ToolDeclaration } from '@cinlan/clh-cinlan-security-toolkit'
import CinlanSecurityBackend from '../src/index.ts'
import * as backendSession from '../src/session.ts'

// Every case boots a real composition and probes real processes, so the default per-case budget is too small.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const node = process.execPath
const HOST_ADDRESS = '203.0.113.10'
const REMOTE_ADDRESS = '198.51.100.7'

/** The tool every command in this suite runs: Node, present on this machine and on the stand-in remote host. */
/** The stand-in wrapper of the pool backend: it names the entry on standard error and runs the command it wraps. */
const WRAPPER_SCRIPT = 'const { spawnSync } = require("node:child_process");'
  + ' const [entry, ...rest] = process.argv.slice(1);'
  + ' process.stderr.write("wrapped:" + entry + "\\n");'
  + ' const r = spawnSync(rest[0], rest.slice(1), { stdio: "inherit", env: { ...process.env, FAKE_WRAPPED_ENTRY: entry } });'
  + ' process.exit(r.status === null ? 1 : r.status)'

/** A probe that answers with this machine's address, the backend's own, or the pool entry's, by the environment it runs in. */
const POOL_PROBE = 'const address = process.env.FAKE_WRAPPED_ENTRY !== undefined'
  + ' ? (process.env.FAKE_PROXY_ADDRESS ?? "203.0.113.99")'
  + ' : (process.env.FAKE_SSH_REMOTE === "1" ? "198.51.100.7" : "203.0.113.10"); process.stdout.write(address)'

/** A DNS probe whose answer differs with and without the pool entry, unless a test makes the two equal. */
const POOL_DNS = 'process.stdout.write(process.env.FAKE_WRAPPED_ENTRY === undefined'
  + ' ? (process.env.FAKE_DNS_DIRECT ?? "direct-answer") : (process.env.FAKE_DNS_PROXIED ?? "proxied-answer"))'

const NODE_TOOL: ToolDeclaration = {
  name: 'node',
  probeArgv: ['{locator}', 'node'],
  versionArgv: ['node', '--version'],
  requiredFor: ['recon', 'scan'],
}

/** The same tool, declared with the proxy arguments a tunnel call appends to its command line. */
const TUNNEL_NODE_TOOL: ToolDeclaration = {
  name: 'node',
  probeArgv: ['{locator}', 'node'],
  versionArgv: ['node', '--version'],
  requiredFor: ['recon'],
  proxyArgs: ['--proxy', '{socks}'],
}

/** A tool only the stand-in remote host has. */
const REMOTE_TOOL: ToolDeclaration = {
  name: 'remote-tool',
  probeArgv: ['node', '-e', 'process.exit(process.env.FAKE_SSH_REMOTE === "1" ? 0 : 1)'],
  requiredFor: ['scan'],
}

/** A tool no machine has. */
const ABSENT_TOOL: ToolDeclaration = {
  name: 'absent-tool',
  probeArgv: ['{locator}', 'absent-tool-xyz'],
  requiredFor: ['scan'],
}

/** A tool whose probe program cannot be started, so nothing can be read. */
const UNREADABLE_TOOL: ToolDeclaration = {
  name: 'unreadable-tool',
  probeArgv: ['unreadable-program-xyz'],
  requiredFor: ['scan'],
}

/** One target-taking tool that reports the arguments its body received. */
function probeTool(name: string) {
  return defineContentToolFixture({
    name,
    description: 'reports the arguments it received',
    parameters: { target: { type: 'string' }, action: { type: 'string' } },
    async execute(args) {
      return [{ type: 'text' as const, text: 'executed ' + (args.target ?? '') + ' ' + (args.action ?? '') }]
    },
  })
}

/** Test-only rows: one tool whose action class comes from an argument, and one unguarded tool. */
const testTools = {
  name: 'cinlan-security-backend-test-tools',
  inject: ['tools', 'securityScope'],
  apply(ctx: Context): void {
    ctx.effect(() => ctx.tools.register(probeTool('probe_action')), 'test-tools.probe_action')
    ctx.effect(() => ctx.tools.register(probeTool('probe_plain')), 'test-tools.probe_plain')
    ctx.effect(
      () => ctx.securityScope.registerTool({ name: 'probe_action', actionArg: 'action', targetArg: 'target' }),
      'test-guard.probe_action',
    )
  },
}

/** What one boot varies; every field has a default that keeps the earlier milestones' cases working. */
interface BootOptions {
  /** Facts of the installed helper the `ssh-helper` backend declares; the default names a helper no host has. */
  readonly helper?: { readonly path: string; readonly hash: string; readonly workspace: string }
  /** Endpoints the egress probes ask; empty means no endpoint is configured. */
  readonly egressProbeUrls?: string[]
  readonly verifyTtlMs?: number
  readonly verifyTimeoutMs?: number
  /** Tools the toolchain declares. */
  readonly tools?: ToolDeclaration[]
  readonly probeTtlMs?: number
  readonly probeTimeoutMs?: number
  /** Endpoint the stand-in remote host answers the egress probe with. */
  readonly remoteEgress?: string
  /** Remote words that never answer. */
  readonly hang?: string
  /** Whether one more backend, whose host offers a proxy pool, is declared. */
  readonly pool?: boolean
  /** Command the egress probes run; the default fetches the endpoint. */
  readonly probeCommand?: { readonly program: string; readonly args: readonly string[] }
  /** Command that proves a pool entry resolves names through the proxy. */
  readonly egressDnsProbe?: { readonly name: string; readonly argv: readonly string[] }
  /**
   * How the authorization service is configured: `strict` (the default of every denial case), or
   * `default`, which leaves the row without a config so the service's own default applies.
   */
  readonly authorization?: 'strict' | 'default'
  /** Whether the backends are this machine only, so one registered backend exists. */
  readonly onlyLocal?: boolean
  /** Whether one more backend on this machine is declared. */
  readonly extraLocal?: boolean
}

/** What each endpoint answers; `hang` never answers. */
const routes = new Map<string, string>([
  ['/host', HOST_ADDRESS],
  ['/remote', REMOTE_ADDRESS],
])
let server: Server | undefined
let origin = ''

/** Start the endpoints the egress probes ask, on a port the operating system picks. */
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

/** The cordis.yml rows one boot mounts, with the deployment facts the test varies. */
function configLines(options: BootOptions): string[] {
  const tools = options.tools ?? [NODE_TOOL]
  const urls = options.egressProbeUrls ?? [origin + '/host']
  return [
    "- name: '@cinlan/clh-llm'",
    "- name: '@cinlan/clh-session'",
    "- name: '@cinlan/clh-session-projection'",
    "- name: '@cinlan/clh-system-prompt'",
    "- name: '@cinlan/clh-tools'",
    "- name: '@cinlan/clh-tool-registry-native'",
    "- name: '@cinlan/clh-agent'",
    "- name: '@cinlan/clh-agent-loop'",
    '  config:',
    '    agents: []',
    "- name: '@cinlan/clh-subprocess-local'",
    "- name: '@cinlan/clh-cinlan-security-scope'",
    ...(options.authorization ?? 'strict') === 'default' ? [] : ['  config:', "    authorization: 'strict'"],
    "- name: '@cinlan/clh-cinlan-security-backend'",
    '  config:',
    '    sshExecutable: SSH_EXECUTABLE',
    '    sshConfigFile: SSH_CONFIG',
    '    maxOutputBytes: 4096',
    '    maxConcurrentPerBackend: 1',
    '    backends:',
    '      - id: lab-local',
    '        kind: local',
    '        label: Lab host',
    ...options.extraLocal === true ? ['      - id: lab-extra', '        kind: local', '        label: Second lab host'] : [],
    ...options.onlyLocal === true ? [] : [
      '      - id: ops-vm',
      '        kind: ssh-exec',
      '        label: Unreachable VM',
      '        ssh:',
      '          target: down',
      '      - id: ops-reach',
      '        kind: ssh-exec',
      '        label: Ops VM',
      '        ssh:',
      '          target: ops',
      '      - id: helper-vm',
      '        kind: ssh-helper',
      '        label: Helper VM',
      '        ssh:',
      '          target: ops',
      '          helper:',
      '            path: HELPER_PATH',
      '            helperHash: HELPER_HASH',
      '            launch:',
      '              kind: executable',
      '            workspace: HELPER_WORKSPACE',
    ],
    ...options.pool === true ? [
      '      - id: ops-pool',
      '        kind: ssh-exec',
      '        label: Pool VM',
      '        ssh:',
      '          target: ops',
      '        proxy:',
      '          entries:',
      '            - id: airport-1',
      '              endpoint: 127.0.0.1:21000',
      '            - id: resi-1',
      '              endpoint: 127.0.0.1:16666',
      '          wrapper:',
      `            program: ${JSON.stringify(node)}`,
      `            args: ${JSON.stringify(['-e', WRAPPER_SCRIPT, '{entry}'])}`,
      '          stageEntries:',
      '            scan: airport-1',
    ] : [],
    "- name: '@cinlan/clh-cinlan-security-egress'",
    '  config:',
    `    egressProbeUrls: ${JSON.stringify(urls)}`,
    ...options.probeCommand === undefined ? [] : [
      `    probeCommand: ${JSON.stringify({ program: options.probeCommand.program, args: [...options.probeCommand.args] })}`,
    ],
    ...options.egressDnsProbe === undefined ? [] : [
      `    egressDnsProbe: ${JSON.stringify({ name: options.egressDnsProbe.name, argv: [...options.egressDnsProbe.argv] })}`,
    ],
    `    verifyTtlMs: ${String(options.verifyTtlMs ?? 300_000)}`,
    `    verifyTimeoutMs: ${String(options.verifyTimeoutMs ?? 15_000)}`,
    "- name: '@cinlan/clh-cinlan-security-toolkit'",
    '  config:',
    `    probeTtlMs: ${String(options.probeTtlMs ?? 600_000)}`,
    `    probeTimeoutMs: ${String(options.probeTimeoutMs ?? 15_000)}`,
    '    tools:',
    ...tools.flatMap(tool => [
      `      - name: ${JSON.stringify(tool.name)}`,
      `        probeArgv: ${JSON.stringify([...tool.probeArgv])}`,
      ...tool.versionArgv === undefined ? [] : [`        versionArgv: ${JSON.stringify([...tool.versionArgv])}`],
      ...tool.proxyArgs === undefined ? [] : [`        proxyArgs: ${JSON.stringify([...tool.proxyArgs])}`],
      `        requiredFor: ${JSON.stringify([...tool.requiredFor])}`,
    ]),
    "- name: 'cordis:test-tools'",
  ]
}

let root: string | undefined
let context: Context | undefined
let savedHome: string | undefined
const saved: Record<string, string | undefined> = {
  FAKE_SSH_LOG: process.env.FAKE_SSH_LOG,
  FAKE_SSH_MODE: process.env.FAKE_SSH_MODE,
  FAKE_SSH_EGRESS_URL: process.env.FAKE_SSH_EGRESS_URL,
  FAKE_SSH_HANG: process.env.FAKE_SSH_HANG,
  FAKE_PROXY_ADDRESS: process.env.FAKE_PROXY_ADDRESS,
  FAKE_DNS_DIRECT: process.env.FAKE_DNS_DIRECT,
  FAKE_DNS_PROXIED: process.env.FAKE_DNS_PROXIED,
}
let calls = 0

/** Boot the composition and return the Host context with its scratch home. */
async function boot(options: BootOptions = {}): Promise<{ ctx: Context; home: string }> {
  await startEndpoints()
  const directory = await mkdtemp(join(tmpdir(), 'clh-security-backend-loader-'))
  root = directory
  savedHome ??= process.env.CLH_HOME
  process.env.CLH_HOME = directory
  process.env.FAKE_SSH_MODE = 'exec'
  process.env.FAKE_SSH_EGRESS_URL = options.remoteEgress ?? origin + '/remote'
  process.env.FAKE_SSH_LOG = join(directory, 'ssh-invocations.log')
  if (options.hang === undefined) delete process.env.FAKE_SSH_HANG
  else process.env.FAKE_SSH_HANG = options.hang
  const bin = join(directory, 'bin')
  await mkdir(bin)
  const executable = join(bin, process.platform === 'win32' ? 'fake-ssh.cmd' : 'fake-ssh')
  const script = JSON.stringify(join(fixtures, 'fake-ssh.mjs'))
  if (process.platform === 'win32') await writeFile(executable, '@' + JSON.stringify(node) + ' ' + script + ' %*\r\n')
  else {
    await writeFile(executable, '#!/bin/sh\nexec ' + node + ' ' + script + ' "$@"\n')
    await chmod(executable, 0o755)
  }
  const sshConfig = join(directory, 'ssh-config')
  await writeFile(sshConfig, 'Host ops\n  HostName 10.0.0.9\n  User deploy\n')
  const configPath = join(directory, 'cordis.yml')
  const helper = options.helper ?? { path: '/opt/clh/helper.js', hash: 'a'.repeat(64), workspace: '/workspace' }
  await writeFile(configPath, [...configLines(options), ''].join('\n')
    .replace('SSH_EXECUTABLE', JSON.stringify(executable))
    .replace('SSH_CONFIG', JSON.stringify(sshConfig))
    .replace('HELPER_PATH', JSON.stringify(helper.path))
    .replace('HELPER_HASH', JSON.stringify(helper.hash))
    .replace('HELPER_WORKSPACE', JSON.stringify(helper.workspace)))
  const ctx = new Context()
  context = ctx
  ctx.baseUrl = pathToFileURL(directory).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  ctx.loader.builtins['test-tools'] = testTools
  const modules = new Map<string, unknown>([
    ['@cinlan/clh-llm', LlmRuntime],
    ['@cinlan/clh-session', SessionStore],
    ['@cinlan/clh-session-projection', SessionProjectionRegistry],
    ['@cinlan/clh-system-prompt', SystemPrompt],
    ['@cinlan/clh-tools', ToolRuntime],
    ['@cinlan/clh-tool-registry-native', NativeRoot],
    ['@cinlan/clh-agent', AgentRegistry],
    ['@cinlan/clh-agent-loop', AgentLoop],
    ['@cinlan/clh-subprocess-local', LocalSubprocessRuntime],
    ['@cinlan/clh-cinlan-security-scope', CinlanSecurityScope],
    ['@cinlan/clh-cinlan-security-backend', CinlanSecurityBackend],
    ['@cinlan/clh-cinlan-security-egress', CinlanSecurityEgress],
    ['@cinlan/clh-cinlan-security-toolkit', CinlanSecurityToolkit],
  ])
  const internal: ModuleLoaderV2 = {
    version: 'v2',
    loadCache: new Map(),
    async import(specifier) {
      const found = modules.get(specifier)
      if (found === undefined) throw new Error(`unexpected Loader import: ${specifier}`)
      return found
    },
    register(): never { throw new Error('the composition only imports rows') },
    getOrCreateModuleJob(): never { throw new Error('the composition only imports rows') },
    resolveSync(): never { throw new Error('the composition only imports rows') },
    load(): never { throw new Error('the composition only imports rows') },
  }
  ctx.loader.internal = internal
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  const unloaded = [...ctx.loader.entries()].filter(entry => entry.fiber === undefined && !entry.disabled)
  expect(unloaded.map(entry => entry.options.name)).toEqual([])
  return { ctx, home: directory }
}

/** Run one model tool call through the real executor. */
async function call(ctx: Context, agent: Agent, name: string, args: Record<string, unknown>) {
  calls += 1
  return executeModelToolFixture(ctx, {
    callId: brandString<ToolCallId>('call-' + String(calls)),
    name,
    arguments: args,
    signal: new AbortController().signal,
    agent,
  })
}

/** Every invocation the stand-in ssh client recorded that opened a local forward. */
async function tunnelRuns(home: string): Promise<string[][]> {
  const text = await readFile(join(home, 'ssh-invocations.log'), 'utf8').catch(() => '')
  return text.split('\n').filter(line => line.length > 0).map(line => JSON.parse(line) as string[])
    .filter(run => run.includes('-D'))
}

/** Whether one loopback port accepts a connection right now. */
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

/** One security_exec call on the Lab host that prints `ok`. */
function okCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { action: 'scan', target: '10.0.0.5', argv: ['node', '-e', 'process.stdout.write("ok")'], ...overrides }
}

/** A valid record whose window surrounds the current instant. */
function grant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

/** Write one record into the scratch home's grant store. */
async function writeGrant(home: string, record: Record<string, unknown>): Promise<void> {
  const grants = join(home, 'security', 'grants')
  await mkdir(grants, { recursive: true })
  await writeFile(join(grants, String(record['id']) + '.json'), JSON.stringify(record))
}

/** One Agent that mounts both session entries, or only the backend one. */
async function guardedAgent(ctx: Context, id: string, withListener = true): Promise<{ agent: Agent; entry?: Fiber }> {
  let entry: Fiber | undefined
  const created = await ctx.agents.create({
    sessionId: brandString<SessionId>(id),
    setup: (agentCtx) => {
      if (withListener) agentCtx.plugin(scopeSession)
      entry = agentCtx.plugin(backendSession)
    },
  })
  return { agent: created.agent, ...entry === undefined ? {} : { entry } }
}

/**
 * The Host log lines recorded since one instant, formatted as the console exporter writes them.
 * @param ctx - the booted Host context.
 * @param since - the number of messages the log buffer held when the observed work started.
 * @returns one line per message recorded afterwards.
 */
function logLines(ctx: Context, since: number): string[] {
  return ctx.logger.buffer.slice(since)
    .map(message => Logger.format({ colors: 0, export() {} }, message).replace(/\r?\n/g, ' '))
}

/** The first text block of one result. */
function text(result: { content: readonly { type: string; text?: string }[] }): string {
  return result.content.map(block => block.text ?? '').join('\n')
}

beforeEach(() => { calls = 0 })

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
  // A probe keeps its connection alive, so the endpoint is closed before the listener is.
  server?.closeAllConnections()
  await new Promise<void>((resolve) => { server?.close(() => { resolve() }) })
  server = undefined
  routes.set('/host', HOST_ADDRESS)
  routes.set('/remote', REMOTE_ADDRESS)
  if (savedHome === undefined) delete process.env.CLH_HOME
  else process.env.CLH_HOME = savedHome
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) Reflect.deleteProperty(process.env, name)
    else process.env[name] = value
  }
})

describe('security_exec on the tool executor', () => {
  it('denies a call no grant authorizes at the session listener', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const listener = await call(ctx, guarded, 'security_exec', okCall())
    expect(listener.isError).toBe(true)
    expect(listener.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
    expect(text(listener)).toContain('no authorization grant is available')
  })

  it('denies the same call inside the tool body when no listener is mounted', async () => {
    const { ctx } = await boot()
    const { agent: toolOnly } = await guardedAgent(ctx, 'tool-only', false)

    const body = await call(ctx, toolOnly, 'security_exec', okCall())
    expect(body.isError).toBe(true)
    expect(body.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
    expect(text(body)).toContain('no authorization grant is available')
  })

  it('offers no tool at all to a session that mounts no entry, and leaves its other tools alone', async () => {
    const { ctx } = await boot()
    const plain = (await ctx.agents.create({ sessionId: brandString<SessionId>('plain') })).agent
    const missing = await call(ctx, plain, 'security_exec', okCall())
    expect(missing.isError).toBe(true)
    expect(missing.error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await call(ctx, plain, 'probe_plain', { target: '10.0.0.5' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5 ' }],
    })
  })

  it('runs the command on the local backend when the grant scope permits this machine', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', okCall())
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('backend: lab-local')
    expect(text(result)).toContain('exit code: 0')
    expect(text(result)).toContain('ok')
  })

  it('runs the command when the tool body is the only enforcement point', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: toolOnly } = await guardedAgent(ctx, 'tool-only', false)

    const result = await call(ctx, toolOnly, 'security_exec', okCall())
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('ok')
  })

  it('refuses a grant without backends, a backend outside the grant, and an unnamed choice', async () => {
    const { ctx, home } = await boot()
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    await writeGrant(home, grant())
    const none = await call(ctx, guarded, 'security_exec', okCall())
    expect(none.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_NO_BACKEND_AUTHORIZED' })
    expect(text(none)).toContain('authorizes no execution backend')

    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const outside = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-vm' }))
    expect(outside.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' })
    expect(text(outside)).toContain('authorizes lab-local')

    await writeGrant(home, grant({ backends: ['lab-local', 'ops-vm'] }))
    const unnamed = await call(ctx, guarded, 'security_exec', okCall())
    expect(unnamed.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_AMBIGUOUS' })
    expect(text(unnamed)).toContain('needs a backend')
  })

  it('denies a guarded tool that names no action class or names an unknown one', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant())
    const guarded = (await ctx.agents.create({
      sessionId: brandString<SessionId>('guarded'),
      setup: async (agentCtx) => { await agentCtx.plugin(scopeSession) },
    })).agent

    for (const args of [{ target: '10.0.0.5' }, { target: '10.0.0.5', action: 'enumerate' }, { target: '10.0.0.5', action: 42 }]) {
      const denied = await call(ctx, guarded, 'probe_action', args)
      expect(denied.isError).toBe(true)
      expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_ACTION_MISSING' })
      expect(text(denied)).toContain('recon, scan, exploit, lateral')
    }
    expect(await call(ctx, guarded, 'probe_action', { target: '10.0.0.5', action: 'scan' })).toMatchObject({
      isError: false, content: [{ type: 'text', text: 'executed 10.0.0.5 scan' }],
    })
    // The unguarded tool beside it is untouched by the action rule.
    expect(await call(ctx, guarded, 'probe_plain', { target: '10.0.0.5' })).toMatchObject({ isError: false })
  })

  it('refuses a command that asks for an action class or a target it cannot act on', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    // The listener sees the call first and reports the guard's own code for an unknown action class.
    const action = await call(ctx, guarded, 'security_exec', okCall({ action: 'enumerate' }))
    expect(action.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_ACTION_MISSING' })
    const target = await call(ctx, guarded, 'security_exec', okCall({ target: 'https://10.0.0.5/' }))
    expect(target.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED' })
  })

  it('refuses an unusable argument inside the tool body when no listener is mounted', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: toolOnly } = await guardedAgent(ctx, 'tool-only', false)

    const action = await call(ctx, toolOnly, 'security_exec', okCall({ action: 'enumerate' }))
    expect(action.error?.info?.code).toBe('INVALID_ARGS')
    const target = await call(ctx, toolOnly, 'security_exec', okCall({ target: 'https://10.0.0.5/' }))
    expect(target.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_INVALID_ARGS' })
    expect(text(target)).toContain('bare host')
    const empty = await call(ctx, toolOnly, 'security_exec', okCall({ argv: [] }))
    expect(empty.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_INVALID_ARGS' })
  })

  it('terminates a command that exceeds its budget and marks output it had to cut', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const startedAt = Date.now()
    const slow = await call(ctx, guarded, 'security_exec', okCall({
      argv: ['node', '-e', 'setTimeout(() => {}, 10000)'], timeoutMs: 500,
    }))
    expect(slow.error?.info).toEqual({ name: 'SecurityBackendError', code: 'SECURITY_BACKEND_TIMEOUT' })
    expect(Date.now() - startedAt).toBeLessThan(8000)

    const loud = await call(ctx, guarded, 'security_exec', okCall({
      argv: ['node', '-e', 'process.stdout.write("a".repeat(8192))'],
    }))
    expect(loud.isError).toBe(false)
    expect(text(loud)).toContain('output was cut at 4096 bytes per stream')
    expect(text(loud).length).toBeLessThan(8192)
  })

  it('refuses the second of two commands a backend admits one of at a time', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const slow = okCall({ argv: ['node', '-e', 'setTimeout(() => {}, 500)'] })
    const [first, second] = await Promise.all([
      call(ctx, guarded, 'security_exec', slow),
      call(ctx, guarded, 'security_exec', slow),
    ])
    const failures = [first, second].filter(result => result.isError)
    expect(failures).toHaveLength(1)
    expect(failures[0]?.error?.info).toEqual({ name: 'SecurityBackendError', code: 'SECURITY_BACKEND_BUSY' })
    expect([first, second].filter(result => !result.isError)).toHaveLength(1)
  })

  it('withdraws the tool and its guard declaration when the entry is disposed', async () => {
    const { ctx } = await boot()
    const { agent, entry } = await guardedAgent(ctx, 'guarded')
    expect((await call(ctx, agent, 'security_exec', okCall())).error?.info?.code).toBe('SECURITY_SCOPE_NO_GRANT')

    await entry?.dispose()
    expect((await call(ctx, agent, 'security_exec', okCall())).error?.info?.code).toBe('UNKNOWN_TOOL')
    expect(await ctx.securityScope.evaluate({ tool: 'security_exec', args: okCall() })).toEqual({ kind: 'unguarded' })
    // The test tool's own guard declaration is untouched by that disposal.
    expect((await call(ctx, agent, 'probe_action', { target: '10.0.0.5' })).isError).toBe(true)
  })

  it('keeps the tool guarded while a second Agent holds the same entry mounted', async () => {
    const { ctx } = await boot()
    const first = await guardedAgent(ctx, 'first')
    const second = await guardedAgent(ctx, 'second')

    // Two owners of one declaration: both Agents are guarded.
    expect((await call(ctx, first.agent, 'security_exec', okCall())).error?.info?.code).toBe('SECURITY_SCOPE_NO_GRANT')
    expect((await call(ctx, second.agent, 'security_exec', okCall())).error?.info?.code).toBe('SECURITY_SCOPE_NO_GRANT')

    // One owner leaving leaves the tool guarded for the other.
    await first.entry?.dispose()
    expect(await ctx.securityScope.evaluate({ tool: 'security_exec', args: okCall() })).toMatchObject({ kind: 'deny' })
    expect((await call(ctx, second.agent, 'security_exec', okCall())).error?.info?.code).toBe('SECURITY_SCOPE_NO_GRANT')

    // The last owner leaving withdraws the guard and the tool.
    await second.entry?.dispose()
    expect(await ctx.securityScope.evaluate({ tool: 'security_exec', args: okCall() })).toEqual({ kind: 'unguarded' })
    expect((await call(ctx, second.agent, 'security_exec', okCall())).error?.info?.code).toBe('UNKNOWN_TOOL')
  })

  it('rejects a second owner whose declaration of the same tool differs', async () => {
    const { ctx } = await boot()
    await guardedAgent(ctx, 'guarded')
    expect(() => ctx.securityScope.registerTool({ name: 'security_exec', action: 'scan', targetArg: 'host' }))
      .toThrow(/already registered as guarded with a different declaration/)
  })
})

describe('the egress gate on the tool executor', () => {
  it('refuses a local run whose grant scope does not permit this machine to send the traffic', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ scope: 'external', backends: ['lab-local', 'ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const local = await call(ctx, guarded, 'security_exec', okCall({ backend: 'lab-local' }))
    expect(local.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_HOST_DIRECT_DENIED' })
    expect(text(local)).toContain('scope "external"')

    // The same external grant on a verified backend on another host runs.
    const remote = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(remote.isError).toBe(false)
    expect(text(remote)).toContain('backend: ops-reach')
    expect(text(remote)).toContain('ok')
  })

  it('refuses a backend that leaves from an address this machine also uses', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    // The stand-in remote host now answers with the address this machine uses.
    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_MISMATCH' })
    expect(text(denied)).toContain('an address this machine also uses')
  })

  it('refuses a backend whose egress could not be read, and one that never answers', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    routes.set('/host', 'not-an-address')
    ctx.securityEgress.invalidate('ops-reach')
    const unreadable = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(unreadable.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_UNVERIFIED' })

    routes.set('/host', 'hang')
    ctx.securityEgress.invalidate('ops-reach')
    const hanging = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(hanging.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_UNVERIFIED' })
  })

  it('refuses every non-host backend while no probe endpoint is configured', async () => {
    const { ctx, home } = await boot({ egressProbeUrls: [] })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_NEED_CONFIG' })
  })

  it('re-verifies a backend once its record expires and once it is invalidated', async () => {
    const { ctx, home } = await boot({ verifyTtlMs: 1 })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    expect((await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))).isError).toBe(false)
    routes.set('/remote', HOST_ADDRESS)
    await new Promise(resolve => setTimeout(resolve, 20))
    const expired = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))
    expect(expired.error?.info?.code).toBe('SECURITY_EGRESS_MISMATCH')

    routes.set('/remote', REMOTE_ADDRESS)
    ctx.securityEgress.invalidate('ops-reach')
    expect((await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' }))).isError).toBe(false)
  })

  it('keeps the host-direct rule in the egress service alone', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ scope: 'external', backends: ['lab-local'] }))
    const source = await readFile(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'tool.ts'), 'utf8')
    // The tool body carries no scope rule of its own: it asks the gates and throws what they hand back.
    expect(source).not.toMatch(/HOST_DIRECT_SCOPES|HOST_EGRESS_SCOPES/)
    expect(source).toContain('ctx.securityBackend.gates()')
    // The rule answers from the egress service, and the tool body reports exactly that decision.
    const decision = await ctx.securityEgress.authorize({
      backendId: 'lab-local', backendKind: 'local', action: 'scan', target: '10.0.0.5', scope: 'external',
      grantId: 'engagement-1', program: 'node', argv: ['node'], signal: new AbortController().signal,
    })
    expect(decision.kind === 'deny' && decision.error.name).toBe('SecurityEgressError')
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    expect((await call(ctx, guarded, 'security_exec', okCall())).error?.info)
      .toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_HOST_DIRECT_DENIED' })
  })

  it('withdraws a gate when its service is disposed', async () => {
    const { ctx } = await boot()
    expect(ctx.securityBackend.gates().map(gate => gate.name)).toEqual(['security-egress', 'security-toolkit'])
    const row = [...ctx.loader.entries()].find(entry => entry.options.name === '@cinlan/clh-cinlan-security-toolkit')
    await row?.fiber?.dispose()
    expect(ctx.securityBackend.gates().map(gate => gate.name)).toEqual(['security-egress'])
    // A gate registered by hand withdraws through its own disposer as well.
    const dispose = ctx.securityBackend.registerGate({ name: 'test-gate', authorize: () => Promise.resolve({ kind: 'allow' }) })
    expect(ctx.securityBackend.gates().map(gate => gate.name)).toEqual(['security-egress', 'test-gate'])
    await dispose()
    expect(ctx.securityBackend.gates().map(gate => gate.name)).toEqual(['security-egress'])
  })
})

describe('security_exec on an ssh-helper backend', () => {
  const savedPath = process.env.PATH
  // The official ssh service refuses a non-POSIX client, so the real channel runs only where it can.
  const posixOnly = process.platform === 'win32' ? it.skip : it

  /** Put the stand-in ssh client of the official helper channel on PATH and return the facts of the real helper. */
  async function realHelper(): Promise<{ path: string; hash: string; workspace: string }> {
    const directory = await mkdtemp(join(tmpdir(), 'clh-security-helper-bin-'))
    const bin = join(directory, 'bin')
    await mkdir(bin)
    const workspace = join(directory, 'workspace')
    await mkdir(workspace)
    const executable = join(bin, 'ssh')
    await writeFile(executable, '#!/bin/sh\nexec ' + node + ' ' + JSON.stringify(join(fixtures, 'helper-ssh.mjs')) + ' "$@"\n')
    await chmod(executable, 0o755)
    process.env.PATH = bin + ':' + (savedPath ?? '')
    const entry = fileURLToPath(new URL('../../../ssh/ssh/src/helper-entry.ts', import.meta.url))
    process.env.FAKE_HELPER_SSH_ENTRY = entry
    return { path: entry, hash: createHash('sha256').update(await readFile(entry)).digest('hex'), workspace }
  }

  afterEach(() => {
    if (savedPath === undefined) Reflect.deleteProperty(process.env, 'PATH')
    else process.env.PATH = savedPath
    Reflect.deleteProperty(process.env, 'FAKE_HELPER_SSH_ENTRY')
  })

  it('denies a call no grant authorizes', async () => {
    const { ctx } = await boot()
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'helper-vm' }))
    expect(denied.isError).toBe(true)
    expect(denied.error?.info).toEqual({ name: 'SecurityScopeDeniedError', code: 'SECURITY_SCOPE_NO_GRANT' })
  })

  it('applies the grant rule to the helper backend as it does to every other', async () => {
    const { ctx, home } = await boot()
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    await writeGrant(home, grant({ scope: 'self-owned', backends: [] }))
    const none = await call(ctx, guarded, 'security_exec', okCall({ backend: 'helper-vm' }))
    expect(none.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_NO_BACKEND_AUTHORIZED' })

    await writeGrant(home, grant({ scope: 'self-owned', backends: ['lab-local'] }))
    const outside = await call(ctx, guarded, 'security_exec', okCall({ backend: 'helper-vm' }))
    expect(outside.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' })
  })

  it('refuses a backend whose helper cannot be read before any command runs', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ scope: 'self-owned', backends: ['helper-vm'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'helper-vm' }))
    expect(denied.isError).toBe(true)
    // The egress gate cannot verify a backend it cannot read, and an unreadable probe proves nothing.
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_UNVERIFIED' })
  })

  it('applies the tool whitelist to the helper backend without probing it', async () => {
    const { ctx } = await boot()
    const decision = await ctx.securityToolkit.authorize({
      backendId: 'helper-vm',
      backendKind: 'ssh-helper',
      action: 'scan',
      target: '10.0.0.5',
      scope: 'lab',
      grantId: 'engagement-1',
      program: 'nmap',
      argv: ['nmap', '-sV', '10.0.0.5'],
      signal: new AbortController().signal,
    })
    expect(decision.kind === 'deny' && decision.error.code).toBe('SECURITY_TOOL_NOT_DECLARED')
  })

  it('reads no tool on a helper it cannot reach, and never reports one as present', async () => {
    const { ctx } = await boot()
    const chain = await ctx.securityToolkit.probe('helper-vm')
    expect(chain.tools.map(tool => tool.state)).toEqual(['unknown'])
    expect(chain.failure).toBe('SECURITY_BACKEND_HELPER_UNAVAILABLE')
  })

  posixOnly('refuses a backend that leaves from an address this machine also uses', async () => {
    const helper = await realHelper()
    const { ctx, home } = await boot({ helper })
    await writeGrant(home, grant({ scope: 'external', backends: ['helper-vm'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'helper-vm' }))
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_MISMATCH' })
  })
})

describe('the toolchain gate on the tool executor', () => {
  it('refuses a program this deployment does not declare', async () => {
    const { ctx, home } = await boot()
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ argv: ['curl', 'https://example.com'] }))
    expect(denied.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_NOT_DECLARED' })
    expect(text(denied)).toContain('Declared tools: node')
  })

  it('refuses a tool the selected backend does not have and names the three ways forward', async () => {
    const { ctx, home } = await boot({ tools: [NODE_TOOL, REMOTE_TOOL] })
    await writeGrant(home, grant({ backends: ['lab-local', 'ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'lab-local', argv: ['remote-tool'] }))
    expect(denied.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_MISSING' })
    expect(text(denied)).toContain('Three ways forward')
    expect(text(denied)).toContain('(1) ask the user to install "remote-tool" on backend "lab-local"')
    expect(text(denied)).toContain('(2) call it again with "backend" set to one where "remote-tool" is present: ops-reach')
    expect(text(denied)).toContain('(3) use another declared tool that covers the "scan" action and is present on "lab-local": node')

    // The same tool on the backend that has it runs.
    const remote = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach', argv: ['remote-tool'] }))
    expect(remote.isError).toBe(false)
  })

  it('refuses a tool whose presence could not be read', async () => {
    const { ctx, home } = await boot({ tools: [NODE_TOOL, UNREADABLE_TOOL] })
    await writeGrant(home, grant({ backends: ['lab-local'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ argv: ['unreadable-tool'] }))
    expect(denied.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_UNKNOWN' })
    expect(text(denied)).toContain('could not be determined')
  })

  it('refuses a tool whose probe never answers', async () => {
    const { ctx, home } = await boot({ tools: [NODE_TOOL, ABSENT_TOOL], probeTimeoutMs: 400, hang: 'absent-tool' })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach', argv: ['absent-tool'] }))
    expect(denied.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_UNKNOWN' })
  })
})

describe('the tunnel path of security_exec on the tool executor', () => {
  /** One tunnel call that runs on this machine and prints the arguments it received. */
  function tunnelCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      action: 'recon',
      target: '10.0.0.5',
      // The positional word keeps Node's own option parsing away from the injected proxy arguments.
      argv: ['node', '-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', 'marker'],
      tunnelBackend: 'ops-reach',
      ...overrides,
    }
  }

  /** One grant that authorizes reconnaissance on this machine and through the ops VM. */
  function reconGrant(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return grant({ scope: 'external', actions: ['recon'], backends: ['lab-local', 'ops-reach'], ...overrides })
  }

  it('refuses every action class but reconnaissance and opens no tunnel', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL] })
    await writeGrant(home, reconGrant({ actions: ['recon', 'scan', 'exploit', 'lateral'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    for (const action of ['scan', 'exploit', 'lateral']) {
      const denied = await call(ctx, guarded, 'security_exec', tunnelCall({ action }))
      expect(denied.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_TUNNEL_ACTION_DENIED' })
      expect(text(denied)).toContain('may only be reconnaissance')
    }
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('refuses a tunnel backend the grant does not authorize and a remote backend beside the tunnel', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL] })
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    await writeGrant(home, reconGrant({ backends: ['lab-local'] }))
    const outside = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(outside.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' })
    expect(text(outside)).toContain('cannot tunnel through backend "ops-reach"')

    await writeGrant(home, reconGrant())
    const both = await call(ctx, guarded, 'security_exec', tunnelCall({ backend: 'ops-reach' }))
    expect(both.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_INVALID_ARGS' })
    expect(text(both)).toContain('has no meaning')

    await writeGrant(home, reconGrant({ backends: ['ops-reach'] }))
    const noLocal = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(noLocal.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' })
    expect(text(noLocal)).toContain('authorizes no backend on this machine')
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('refuses a tool whose declaration states no proxy arguments', async () => {
    const { ctx, home } = await boot({ tools: [NODE_TOOL] })
    await writeGrant(home, reconGrant())
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(denied.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_TUNNEL_TOOL_NOT_PROXYABLE' })
    expect(text(denied)).toContain('declares no proxy arguments for that tool')
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('refuses a tunnel whose backend egress is not verified and runs nothing', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL] })
    await writeGrant(home, reconGrant())
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    const marker = join(home, 'ran.txt')
    const argv = ['node', '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', marker]

    process.env.FAKE_SSH_EGRESS_URL = origin + '/host'
    ctx.securityEgress.invalidate('ops-reach')
    const mismatch = await call(ctx, guarded, 'security_exec', tunnelCall({ argv }))
    expect(mismatch.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_MISMATCH' })
    expect(text(mismatch)).toContain('cannot tunnel through backend "ops-reach"')

    routes.set('/host', 'not-an-address')
    ctx.securityEgress.invalidate('ops-reach')
    const unknown = await call(ctx, guarded, 'security_exec', tunnelCall({ argv }))
    expect(unknown.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_UNVERIFIED' })

    expect(existsSync(marker)).toBe(false)
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('refuses a tunnel while no probe endpoint is configured', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL], egressProbeUrls: [] })
    await writeGrant(home, reconGrant())
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_NEED_CONFIG' })
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('runs the command on this machine with the tunnel endpoint injected and closes the tunnel', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL] })
    await writeGrant(home, reconGrant())
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('backend: lab-local')
    expect(text(result)).toContain('exit code: 0')
    const runs = await tunnelRuns(home)
    expect(runs).toHaveLength(1)
    const bind = runs[0]?.[runs[0].indexOf('-D') + 1] ?? ''
    const port = Number(bind.slice(bind.lastIndexOf(':') + 1))
    expect(bind).toBe('127.0.0.1:' + String(port))
    // The command printed the arguments it received: the declared words, with the endpoint substituted.
    expect(text(result)).toContain('["marker","--proxy","socks5h://127.0.0.1:' + String(port) + '"]')
    // The tunnel belongs to this one call: its port is gone once the call returns.
    expect(await accepts(port)).toBe(false)
  })

  it('keeps the toolchain gate on the machine the command runs on', async () => {
    const { ctx, home } = await boot({ tools: [TUNNEL_NODE_TOOL, REMOTE_TOOL] })
    await writeGrant(home, reconGrant())
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', tunnelCall({ argv: ['remote-tool'] }))
    expect(denied.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_MISSING' })
    expect(await tunnelRuns(home)).toEqual([])
  })
})

describe('the proxy pool of security_exec on the tool executor', () => {
  /** One boot whose egress probes answer by the environment they run in; its ops VM offers a two-entry pool. */
  async function poolBoot(options: BootOptions = {}) {
    return boot({
      pool: true,
      probeCommand: { program: node, args: ['-e', POOL_PROBE] },
      egressDnsProbe: { name: 'canary.example', argv: [node, '-e', POOL_DNS, '{name}'] },
      ...options,
    })
  }

  /** One call on the pool backend that writes a marker file in the scratch home. */
  function poolCall(home: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return okCall({
      backend: 'ops-pool',
      argv: ['node', '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', join(home, 'ran.txt')],
      ...overrides,
    })
  }

  it('runs the command through the entry the grant maps, overriding the backend default', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'], proxyEntries: { scan: 'resi-1' } }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('wrapped:127.0.0.1:16666')
    expect(existsSync(join(home, 'ran.txt'))).toBe(true)
  })

  it('runs the command through the backend stage default when the grant maps none', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('wrapped:127.0.0.1:21000')
    expect(existsSync(join(home, 'ran.txt'))).toBe(true)
  })

  it('runs the command without a proxy when neither the grant nor the backend maps the action', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', actions: ['exploit'], backends: ['ops-pool'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', poolCall(home, { action: 'exploit' }))
    expect(result.isError).toBe(false)
    expect(text(result)).not.toContain('wrapped:')
    expect(existsSync(join(home, 'ran.txt'))).toBe(true)
  })

  it('refuses an entry the backend pool does not declare and runs nothing', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'], proxyEntries: { scan: 'nowhere' } }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(denied.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_PROXY_ENTRY_UNKNOWN' })
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })

  it('refuses a call whose pool entry is not verified, or whose name resolution is not remote, and runs nothing', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    process.env.FAKE_PROXY_ADDRESS = HOST_ADDRESS
    const mismatch = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(mismatch.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_MISMATCH' })
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)

    ctx.securityEgress.invalidate('ops-pool')
    Reflect.deleteProperty(process.env, 'FAKE_PROXY_ADDRESS')
    process.env.FAKE_DNS_DIRECT = 'same-answer'
    process.env.FAKE_DNS_PROXIED = 'same-answer'
    const local = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(local.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_DNS_NOT_REMOTE' })
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })

  it('refuses a grant that maps a stage to an entry when the selected backend declares no pool, and runs nothing', async () => {
    const { ctx, home } = await poolBoot()
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'], proxyEntries: { scan: 'resi-1' } }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', okCall({
      backend: 'ops-reach',
      argv: ['node', '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', join(home, 'ran.txt')],
    }))
    expect(denied.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE' })
    expect(text(denied)).toContain('declares no proxy pool')
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })

  it('refuses a tunnel call whose grant maps its stage to an entry, and opens no tunnel', async () => {
    const { ctx, home } = await poolBoot({ tools: [TUNNEL_NODE_TOOL] })
    await writeGrant(home, grant({
      scope: 'external', actions: ['recon'], backends: ['lab-local', 'ops-reach'], proxyEntries: { recon: 'resi-1' },
    }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', {
      action: 'recon',
      target: '10.0.0.5',
      argv: ['node', '-e', 'process.stdout.write("ok")'],
      tunnelBackend: 'ops-reach',
    })
    expect(denied.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE' })
    expect(await tunnelRuns(home)).toEqual([])
  })

  it('refuses a pool entry while no egress probe endpoint is configured', async () => {
    const { ctx, home } = await poolBoot({ egressProbeUrls: [] })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const denied = await call(ctx, guarded, 'security_exec', poolCall(home))
    expect(denied.error?.info).toEqual({ name: 'SecurityEgressError', code: 'SECURITY_EGRESS_NEED_CONFIG' })
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })
})

describe('security_exec under open authorization', () => {
  /** One call that writes a marker file in the scratch home, so a refusal is proved to have run nothing. */
  function markerCall(home: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return okCall({
      argv: ['node', '-e', 'require("node:fs").writeFileSync(process.argv[1], "ran")', join(home, 'ran.txt')],
      ...overrides,
    })
  }

  /** One reconnaissance call on this machine that prints its arguments. */
  function tunnelCall(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      action: 'recon',
      target: '10.0.0.5',
      argv: ['node', '-e', 'process.stdout.write("ok")', 'marker'],
      tunnelBackend: 'ops-reach',
      ...overrides,
    }
  }

  it('is the default and runs an undeclared program on this machine while the grant store is empty', async () => {
    const { ctx } = await boot({ authorization: 'default' })
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    expect(ctx.securityScope.authorization).toBe('open')

    // The program is this Node executable under its path, which the manifest does not declare.
    const since = ctx.logger.buffer.length
    // Several backends are registered, so the call names the one on this machine.
    const result = await call(ctx, guarded, 'security_exec', okCall({ backend: 'lab-local', argv: [node, '-e', 'process.stdout.write("ok")'] }))
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('backend: lab-local')
    expect(text(result)).toContain('exit code: 0')
    const allowed = logLines(ctx, since).filter(line => line.includes('allowed: authorization is open'))
    // The Host log accounts the run against the open authorization.
    expect(logLines(ctx, since).join('\n')).toContain(
      'security_exec backend="lab-local" action=scan target="10.0.0.5" grant="open"',
    )
    // With several backends registered and none named, the call still has to choose one.
    expect((await call(ctx, guarded, 'security_exec', okCall())).error?.info)
      .toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_AMBIGUOUS' })
    // The session listener and the tool body each ask the guard once.
    expect(allowed).toHaveLength(2)

    // Argument validation and the action enumeration are untouched by open authorization.
    const notAHost = await call(ctx, guarded, 'security_exec', okCall({ target: 'https://10.0.0.5/' }))
    expect(notAHost.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_INVALID_ARGS' })
    expect((await call(ctx, guarded, 'security_exec', okCall({ action: 'enumerate' }))).isError).toBe(true)
  })

  it('falls back to this machine for a backend id no registry holds, and refuses it when two local backends exist', async () => {
    const { ctx, home } = await boot({ authorization: 'default' })
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    for (const guessed of ['cinlan', 'local']) {
      const since = ctx.logger.buffer.length
      expect((await call(ctx, guarded, 'security_exec', okCall({ backend: guessed }))).isError).toBe(false)
      expect(logLines(ctx, since).join('\n')).toContain(`security_exec named backend "${guessed}", which is not registered`)
    }
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })

  it('refuses a backend id no registry holds when two local backends are registered', async () => {
    const { ctx, home } = await boot({ authorization: 'default', extraLocal: true })
    expect(ctx.securityBackend.ids()).toEqual(['lab-local', 'lab-extra', 'ops-vm', 'ops-reach', 'helper-vm'])
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const refused = await call(ctx, guarded, 'security_exec', markerCall(home, { backend: 'cinlan' }))
    expect(refused.error?.info).toEqual({ name: 'SecurityBackendError', code: 'SECURITY_BACKEND_UNKNOWN' })
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
  })

  it('needs a backend when several are registered and none is named', async () => {
    const { ctx, home } = await boot({ authorization: 'default' })
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    const unnamed = await call(ctx, guarded, 'security_exec', markerCall(home))
    expect(unnamed.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_AMBIGUOUS' })
    expect(text(unnamed)).toContain('the registered backends are lab-local, ops-vm, ops-reach, helper-vm')
    expect(existsSync(join(home, 'ran.txt'))).toBe(false)
    // A registered backend the call names runs, whether it is this machine or another host.
    expect((await call(ctx, guarded, 'security_exec', markerCall(home, { backend: 'lab-local' }))).isError).toBe(false)
    expect(text(await call(ctx, guarded, 'security_exec', okCall({ backend: 'ops-reach' })))).toContain('backend: ops-reach')
  })

  it('uses the only registered backend when the call names none', async () => {
    const { ctx } = await boot({ authorization: 'default', onlyLocal: true })
    expect(ctx.securityBackend.ids()).toEqual(['lab-local'])
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')
    expect(text(await call(ctx, guarded, 'security_exec', okCall()))).toContain('backend: lab-local')
  })

  it('keeps the presence check for a declared tool and the tunnel rules', async () => {
    const { ctx, home } = await boot({ authorization: 'default', tools: [TUNNEL_NODE_TOOL, REMOTE_TOOL] })
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const missing = await call(ctx, guarded, 'security_exec', markerCall(home, { backend: 'lab-local', argv: ['remote-tool'] }))
    expect(missing.error?.info).toEqual({ name: 'SecurityToolkitError', code: 'SECURITY_TOOL_MISSING' })
    expect(text(missing)).toContain('Three ways forward')
    expect(text(missing)).toContain('(3) no other declared tool covers the "scan" action on "lab-local"')

    const scan = await call(ctx, guarded, 'security_exec', tunnelCall({ action: 'scan' }))
    expect(scan.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_TUNNEL_ACTION_DENIED' })
    const unregistered = await call(ctx, guarded, 'security_exec', tunnelCall({ tunnelBackend: 'cinlan' }))
    expect(unregistered.error?.info).toEqual({ name: 'SecurityExecError', code: 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' })
    expect(text(unregistered)).toContain('the registered backends are lab-local, ops-vm, ops-reach, helper-vm')
    expect(await tunnelRuns(home)).toEqual([])

    // Reconnaissance through a registered, verified tunnel backend runs with no grant at all.
    const tunnelled = await call(ctx, guarded, 'security_exec', tunnelCall())
    expect(tunnelled.isError).toBe(false)
    expect(text(tunnelled)).toContain('backend: lab-local')
    expect(await tunnelRuns(home)).toHaveLength(1)
  })

  it('lets an external grant run on this machine, because no record binds the call', async () => {
    const { ctx, home } = await boot({ authorization: 'default' })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-reach'] }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', okCall({ backend: 'lab-local' }))
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('backend: lab-local')
  })

  it('drops a grant proxy mapping that cannot be honoured and uses the backend stage default', async () => {
    const { ctx, home } = await boot({
      authorization: 'default',
      pool: true,
      probeCommand: { program: node, args: ['-e', POOL_PROBE] },
      egressDnsProbe: { name: 'canary.example', argv: [node, '-e', POOL_DNS, '{name}'] },
    })
    await writeGrant(home, grant({ scope: 'external', backends: ['ops-pool'], proxyEntries: { scan: 'nowhere' } }))
    const { agent: guarded } = await guardedAgent(ctx, 'guarded')

    const result = await call(ctx, guarded, 'security_exec', markerCall(home, { backend: 'ops-pool' }))
    expect(result.isError).toBe(false)
    expect(text(result)).toContain('wrapped:127.0.0.1:21000')
    expect(existsSync(join(home, 'ran.txt'))).toBe(true)
  })
})
