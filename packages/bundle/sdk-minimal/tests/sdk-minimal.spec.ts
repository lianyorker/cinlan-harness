/** The standalone SDK-minimal bundle's complete declared Cordis tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@cinlan/cordis-plugin-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('dsh-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      clh?: { bundle?: { patch?: string } }
    }
    expect(manifest.clh?.bundle?.patch).toBe('./cordis.patch.yml')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.clh!.bundle!.patch!), 'utf8')) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@cinlan/clh-sdk-app'],
      ['sdk-jsonrpc-server', '@cinlan/clh-sdk-jsonrpc-server'],
      ['cinlan-llm-api-extensions', '@cinlan/clh-cinlan-llm-api-extensions'],
      ['session-log-cinlan', '@cinlan/clh-session-log-cinlan'],
      ['plugin-package-inventory-cinlan', '@cinlan/clh-plugin-package-inventory-cinlan'],
      ['cinlan-auth', '@cinlan/clh-cinlan-auth'],
      ['llm-cinlan', '@cinlan/clh-llm-cinlan-api-key'],
      ['sandbox', '@cinlan/clh-sandbox-local'],
      ['filesystem', '@cinlan/clh-fs-local'],
      ['attachment-local', '@cinlan/clh-attachment-local'],
      ['tool-fs', '@cinlan/clh-tool-fs'],
      ['working-directory', '@cinlan/clh-working-directory'],
      ['session-projection', '@cinlan/clh-session-projection'],
      ['token-meter', '@cinlan/clh-token-meter'],
      ['compaction-basic', '@cinlan/clh-compaction-basic'],
      ['image-offload', '@cinlan/clh-compaction-image-offload'],
      ['sandbox-policy', '@cinlan/clh-sandbox-policy'],
      ['subprocess', '@cinlan/clh-subprocess-local'],
      ['pty', '@cinlan/clh-terminal'],
      ['terminal-bash', '@cinlan/clh-terminal-bash'],
      ['terminal-pwsh', '@cinlan/clh-terminal-bash'],
      ['timer', '@cinlan/cordis-plugin-timer'],
      ['llm', '@cinlan/clh-llm'],
      ['session', '@cinlan/clh-session'],
      ['session-title', '@cinlan/clh-session-title'],
      ['system-prompt', '@cinlan/clh-system-prompt'],
      ['tools', '@cinlan/clh-tools'],
      ['tool-registry-native', '@cinlan/clh-tool-registry-native'],
      ['mcp-resources', '@cinlan/clh-mcp-resources'],
      ['agent', '@cinlan/clh-agent'],
      ['llm-retry', '@cinlan/clh-llm-retry'],
      ['jobs', '@cinlan/clh-jobs-local'],
      ['agent-loop', '@cinlan/clh-agent-loop'],
      ['persistent-bash', '@cinlan/clh-tool-bash-persistent'],
      ['persistent-pwsh', '@cinlan/clh-tool-pwsh-persistent'],
      ['sessions', '@cinlan/clh-session-persistence-jsonl'],
      ['session-checkpoint-policy', '@cinlan/clh-session-checkpoint-policy'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-cinlan')?.config).toEqual({
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      defaultContextWindow: { __jsExpr: 'Number(process.env.CLH_CONTEXT_WINDOW ?? 1000000)' },
      streamIdleTimeoutMs: 172800000,
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.CLH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toEqual({ agents: [] })
    expect(rows.find(row => row.id === 'tool-fs')?.config).toEqual({ read: false, readImage: true, write: false, edit: false })
    expect(rows.find(row => row.id === 'compaction-basic')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(),
    )
  })
})
