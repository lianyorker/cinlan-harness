import { executeToolFixture } from '@cinlan/clh-tool-testkit'
import * as NativeToolRegistry from '@cinlan/clh-tool-registry-native'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { unsupportedModel, provideWorkingDirectoryFixture, unsupportedInbox } from '@cinlan/clh-agent-loop-testkit'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@cinlan/cordis'
import Loader from '@cinlan/cordis-plugin-loader'
import Include from '@cinlan/cordis-plugin-include'
import { brandString } from '@cinlan/clh-brand'
import type { ToolCallId } from '@cinlan/clh-llm'
import { Session, type SessionId } from '@cinlan/clh-session'
import AgentRegistry from '@cinlan/clh-agent'
import type { Agent } from '@cinlan/clh-agent'
import SystemPrompt from '@cinlan/clh-system-prompt'
import ToolRuntime from '@cinlan/clh-tools'
import TerminalSessionService from '@cinlan/clh-terminal'
import SandboxProvider from '@cinlan/clh-sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@cinlan/clh-sandbox'
import SandboxPolicyService from '@cinlan/clh-sandbox-policy'
import SessionProjectionRegistry from '@cinlan/clh-session-projection'
import LocalSubprocessRuntime from '@cinlan/clh-subprocess-local'
import * as TerminalLocal from '@cinlan/clh-terminal-bash'
import * as ToolPty from '@cinlan/clh-tool-terminal'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

async function agent(ctx: Context): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  const id = brandString<SessionId>('pty-loader-agent')
  const session = Session.create(id)
  const value: Agent = {
    id, options: {}, session, model: unsupportedModel(),
    inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await ctx.agents.register(value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@cinlan/clh-agent'",
      "- name: '@cinlan/clh-system-prompt'",
      "- name: '@cinlan/clh-tools'",
      "- name: '@cinlan/clh-tool-registry-native'",
      "- name: '@cinlan/clh-terminal'",
      "- name: '@cinlan/clh-test-sandbox'",
      "- name: '@cinlan/clh-session-projection'",
      "- name: '@cinlan/clh-sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@cinlan/clh-subprocess-local'",
      "- name: '@cinlan/clh-terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@cinlan/clh-tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()

    provideWorkingDirectoryFixture(context)
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@cinlan/clh-agent', AgentRegistry],
      ['@cinlan/clh-system-prompt', SystemPrompt],
      ['@cinlan/clh-tools', ToolRuntime],
      ['@cinlan/clh-tool-registry-native', NativeToolRegistry],
      ['@cinlan/clh-terminal', TerminalSessionService],
      ['@cinlan/clh-test-sandbox', PassthroughSandbox],
      ['@cinlan/clh-session-projection', SessionProjectionRegistry],
      ['@cinlan/clh-sandbox-policy', SandboxPolicyService],
      ['@cinlan/clh-subprocess-local', LocalSubprocessRuntime],
      ['@cinlan/clh-terminal-bash', TerminalLocal],
      ['@cinlan/clh-tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = await agent(context)
    const signal = new AbortController().signal
    const spawn = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
