/**
 * Registry tests for `@cinlan/clh-shell-env`: built-in facts, contributor
 * ownership and validation, collection ordering, effect-scoped disposal, and
 * the explicit disposer contract.
 */

import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import type { ToolCallId } from '@cinlan/clh-llm'
import type { Agent } from '@cinlan/clh-agent'
import { SESSION_FORMAT_VERSION } from '@cinlan/clh-session'
import type { ToolExecution } from '@cinlan/clh-tools'
import { ShellEnvRegistry } from '@cinlan/clh-shell-env'
import * as BashEnvPlugin from '@cinlan/clh-shell-env'
import { brandString } from '@cinlan/clh-brand'

const testToolSignal = new AbortController().signal

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

function execution(sessionId?: string): ToolExecution {
  return {
    signal: testToolSignal,
    token: Symbol('bash-env-test') as ToolExecution['token'],
    callId: brandString<ToolCallId>('bash-env-call'),
    rootCallId: brandString<ToolCallId>('bash-env-call'),
    name: 'bash',
    arguments: { command: 'true' },
    ...(sessionId === undefined
      ? {}
      : {
        agent: {
          session: {
            header: { version: SESSION_FORMAT_VERSION, id: sessionId, createdAt: 0, isSeeded: false },
          },
        } as unknown as Agent,
      }),
  }
}

describe('ShellEnvRegistry', () => {
  it('collects unconditional shell facts and the current agent session id', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })

    expect(registry.collect(execution())).toEqual({
      CLH_HOME: resolve('./test-dsh-home'),
      CLH_NODE_EXECUTABLE: process.execPath,
      CLH_SHELL: '1',
    })
    expect(registry.collect(execution('session-a'))).toEqual({
      CLH_HOME: resolve('./test-dsh-home'),
      CLH_NODE_EXECUTABLE: process.execPath,
      CLH_SESSION_ID: 'session-a',
      CLH_SHELL: '1',
    })
  })

  it('omits the Node executable inside a single-executable application', () => {
    vi.spyOn(process, 'getBuiltinModule').mockReturnValue({ isSea: () => true })
    expect(new ShellEnvRegistry(new Context()).collect(execution())).not.toHaveProperty('CLH_NODE_EXECUTABLE')
  })

  it('keeps the Node executable where the runtime answers no single-executable module', () => {
    vi.spyOn(process, 'getBuiltinModule').mockReturnValue(undefined)
    expect(new ShellEnvRegistry(new Context()).collect(execution()).CLH_NODE_EXECUTABLE).toBe(process.execPath)
  })

  it('collects the launcher-provided profile name, directory, and installation directory when a profile context exists', () => {
    const ctx = new Context()
    ctx.provide('profileContext', {
      name: 'web', dir: '/profiles/web', patchPath: '/profiles/web/cordis.patch.yml', installAnchor: '/dsh/package.json',
      cwd: '/work', home: '/home', startedBundles: [], overlayPaths: [], telemetryDisabledEnv: undefined,
    })
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })
    expect(registry.collect(execution())).toMatchObject({
      CLH_INSTALL_DIR: '/dsh', CLH_PROFILE: 'web', CLH_PROFILE_DIR: '/profiles/web',
    })
    for (const key of ['CLH_PROFILE', 'CLH_INSTALL_DIR', 'CLH_NODE_EXECUTABLE']) {
      expect(() => registry.register({
        name: `${key}-claimer`,
        variables: { [key]: { description: 'Reserved key.' } },
        resolve: () => ({}),
      })).toThrow(new RegExp(`reserved key "${key}"`))
    }
  })

  it('resolves the harness home from the ambient CLH_HOME override or the user-home default', () => {
    vi.stubEnv('CLH_HOME', './ambient-clh-home')
    const fromEnvironment = new ShellEnvRegistry(new Context())
    expect(fromEnvironment.collect(execution()).CLH_HOME).toBe(resolve('./ambient-clh-home'))

    vi.stubEnv('CLH_HOME', undefined)
    const fromDefault = new ShellEnvRegistry(new Context())
    expect(fromDefault.collect(execution()).CLH_HOME).toBe(join(homedir(), '.clh'))
  })

  it('collects declared contributor variables and omits unavailable values', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })
    registry.register({
      name: 'optional-session-fact',
      variables: {
        CLH_SESSION_OPTIONAL: { description: 'Optional session-scoped test fact.' },
      },
      resolve: exec => exec.agent === undefined ? {} : { CLH_SESSION_OPTIONAL: exec.agent.session.header.id },
    })
    registry.register({
      name: 'always-available-fact',
      variables: {
        CLH_ALWAYS_AVAILABLE: { description: 'Always-available test fact.' },
      },
      resolve: () => ({ CLH_ALWAYS_AVAILABLE: 'yes' }),
    })

    expect(registry.collect(execution())).not.toHaveProperty('CLH_SESSION_OPTIONAL')
    expect(registry.collect(execution()).CLH_ALWAYS_AVAILABLE).toBe('yes')
    expect(registry.collect(execution('session-b')).CLH_SESSION_OPTIONAL).toBe('session-b')
    expect(registry.list()).toEqual([
      {
        contributor: 'always-available-fact',
        description: 'Always-available test fact.',
        key: 'CLH_ALWAYS_AVAILABLE',
      },
      {
        contributor: 'optional-session-fact',
        description: 'Optional session-scoped test fact.',
        key: 'CLH_SESSION_OPTIONAL',
      },
    ])
  })

  it('rejects duplicate variable ownership at registration time', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })
    registry.register({
      name: 'first',
      variables: { CLH_SHARED: { description: 'First owner.' } },
      resolve: () => ({ CLH_SHARED: 'first' }),
    })

    expect(() => registry.register({
      name: 'second',
      variables: { CLH_SHARED: { description: 'Second owner.' } },
      resolve: () => ({ CLH_SHARED: 'second' }),
    })).toThrow(/CLH_SHARED.*first.*second|CLH_SHARED.*second.*first/)
  })

  it('rejects duplicate contributor names and malformed declarations', () => {
    const registry = new ShellEnvRegistry(new Context(), { clhHome: './test-dsh-home' })
    registry.register({
      name: 'declared',
      variables: { CLH_DECLARED: { description: 'Declared fact.' } },
      resolve: () => ({}),
    })

    expect(() => registry.register({
      name: 'declared',
      variables: { CLH_ANOTHER: { description: 'Another fact.' } },
      resolve: () => ({}),
    })).toThrow(/already registered/)
    expect(() => registry.register({
      name: ' ',
      variables: { CLH_BLANK_NAME: { description: 'Blank owner.' } },
      resolve: () => ({}),
    })).toThrow(/name must be non-empty/)
    expect(() => registry.register({
      name: 'invalid-key',
      variables: { clh_invalid: { description: 'Invalid key.' } } as unknown as Record<'CLH_INVALID', { description: string }>,
      resolve: () => ({}),
    })).toThrow(/invalid key/)
    expect(() => registry.register({
      name: 'reserved-key',
      variables: { CLH_HOME: { description: 'Reserved key.' } },
      resolve: () => ({}),
    })).toThrow(/reserved key/)
    expect(() => registry.register({
      name: 'blank-description',
      variables: { CLH_BLANK_DESCRIPTION: { description: ' ' } },
      resolve: () => ({}),
    })).toThrow(/must describe/)
  })

  it('rejects undeclared variables returned by a contributor', () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })
    registry.register({
      name: 'drifted-provider',
      variables: { CLH_DECLARED: { description: 'Declared fact.' } },
      resolve: () => ({ CLH_UNDECLARED: 'bad' }),
    })

    expect(() => registry.collect(execution())).toThrow(/drifted-provider.*CLH_UNDECLARED/)
    expect(() => registry.collect(execution())).toThrow(expect.objectContaining({ name: 'ShellEnvError', code: 'SHELL_ENV_CONTRIBUTION_INVALID' }))
  })

  it('rejects non-string values returned by a contributor', () => {
    const registry = new ShellEnvRegistry(new Context(), { clhHome: './test-dsh-home' })
    registry.register({
      name: 'wrong-value-type',
      variables: { CLH_STRING: { description: 'String fact.' } },
      resolve: () => ({ CLH_STRING: 42 }) as unknown as Record<'CLH_STRING', string>,
    })

    expect(() => registry.collect(execution())).toThrow(/wrong-value-type.*non-string.*CLH_STRING/)
    expect(() => registry.collect(execution())).toThrow(expect.objectContaining({ name: 'ShellEnvError', code: 'SHELL_ENV_CONTRIBUTION_INVALID' }))
  })

  it('removes an effect-scoped contributor when its plugin is disposed', async () => {
    const ctx = new Context()
    const registry = new ShellEnvRegistry(ctx, { clhHome: './test-dsh-home' })
    const fiber = await ctx.plugin({
      inject: ['shellEnv'],
      apply(inner: Context) {
        inner.shellEnv.register({
          name: 'temporary',
          variables: { CLH_TEMPORARY: { description: 'Temporary fact.' } },
          resolve: () => ({ CLH_TEMPORARY: 'present' }),
        })
      },
    })

    expect(registry.collect(execution()).CLH_TEMPORARY).toBe('present')
    await fiber.dispose()
    expect(registry.collect(execution())).not.toHaveProperty('CLH_TEMPORARY')
  })

  it('returns an explicit contributor disposer', () => {
    const registry = new ShellEnvRegistry(new Context(), { clhHome: './test-dsh-home' })
    const dispose = registry.register({
      name: 'explicit-disposal',
      variables: { CLH_EXPLICIT_DISPOSAL: { description: 'Explicitly disposed fact.' } },
      resolve: () => ({ CLH_EXPLICIT_DISPOSAL: 'present' }),
    })

    expect(registry.collect(execution()).CLH_EXPLICIT_DISPOSAL).toBe('present')
    dispose()
    expect(registry.collect(execution())).not.toHaveProperty('CLH_EXPLICIT_DISPOSAL')
  })

  it('the plugin registers the service with no contributors on load', async () => {
    const ctx = new Context()
    await ctx.plugin(BashEnvPlugin)
    expect(ctx.shellEnv).toBeInstanceOf(ShellEnvRegistry)
    expect(ctx.shellEnv.list()).toEqual([])
  })
})
