// @vitest-environment jsdom
/**
 * The SSH and MCP settings sections over injected doubles: the host list with its probes and pins, the staged
 * connection settings, the staged server lists and their single save, and the live status the manager streams.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import type { SettingsFormScope } from '@cinlan/clh-client-ui-primitives/client'
import type { GlobalStandardProps } from '@cinlan/clh-client-ui-slots/client'
import {
  EMPTY_DRAFT, McpSettingsController, SshSettingsController,
  type McpSettingsSection, type McpStatusView, type SshHostsState, type SshSettingsSection,
} from '../src/client/mcp-ssh-settings.ts'
import type { SshHostView, SshProbeResult } from '../src/types.ts'
import { en, type CinlanMcpSshKey } from '../src/client/locales.ts'
import { McpSettingsCard, type McpSettingsCardProps } from '../src/client/McpSettingsCard.tsx'
import { SshSettingsCard, type SshSettingsCardProps } from '../src/client/SshSettingsCard.tsx'

// The cards' props types carry the namespace-bound `t` seat only once the plugin entry merges the key; the spec
// imports the cards directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanMcpSsh': CinlanMcpSshKey
  }
}

const text = (key: CinlanMcpSshKey, vars?: Record<string, unknown>): string => {
  const template = en[key]
  if (vars === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => name in vars ? String(vars[name]) : match)
}

/** A configuration form double: a mutable served section and a recorded write queue. */
type Write = ReturnType<typeof vi.fn<SettingsFormScope<never>['mutate']>>

function scopeOf<Value>(
  value: Value, writable = true,
): SettingsFormScope<Value> & { readonly mutate: Write } {
  const store = createSnapshotStore({ status: 'ready' as const, value, base: undefined, user: undefined, writable, revision: 3 })
  const mutate = vi.fn<SettingsFormScope<Value>['mutate']>(async () => true)
  return {
    mutate,
    getSnapshot: () => store.getSnapshot(),
    subscribe: listener => store.subscribe(listener),
  }
}

const host = (alias: string, source: 'config' | 'manual' = 'config'): SshHostView => ({ alias, target: 'root@' + alias + '.net', source })

/** The shell-owned standard hooks a settings section never reads; the cards render without them. */
const globals = {} as Partial<GlobalStandardProps> as GlobalStandardProps
const reachable: SshProbeResult = { verdict: 'reachable', durationMs: 12 }
const UNKNOWN = 'SHA256:' + 'a'.repeat(43)
const unknownKey: SshProbeResult = { verdict: 'unknown-key', fingerprint: UNKNOWN, durationMs: 12 }

afterEach(cleanup)

describe('the SSH section model', () => {
  it('reads the host list, probes on request, and writes pins and manual hosts immediately', async () => {
    const scope = scopeOf<SshSettingsSection>({
      connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: '', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
      hostKeyPins: {}, manualHosts: [], sshServers: {},
    })
    const calls = {
      loadHosts: vi.fn(async () => [host('web'), host('lab', 'manual')]),
      probe: vi.fn(async (alias: string) => alias === 'web' ? reachable : unknownKey),
    }
    const controller = new SshSettingsController(scope, calls)
    const face = controller.inject()
    face.refreshHosts()
    await waitFor(() => { expect(face.hooks.hosts.getSnapshot().hosts).toHaveLength(2) })
    expect(face.hooks.hosts.getSnapshot().pins).toEqual({})

    face.probeHost('lab')
    await waitFor(() => { expect(face.hooks.probes.getSnapshot().lab?.state).toBe('done') })
    expect((face.hooks.probes.getSnapshot().lab as { result: SshProbeResult }).result.fingerprint).toBe(UNKNOWN)

    await face.pinHost('lab', UNKNOWN)
    await face.unpinHost('lab')
    await face.addHost({ alias: 'lab', target: 'dev@10.0.0.9:2222', identityFile: '~/.ssh/id_lab' })
    await face.updateHost('lab', { alias: 'lab', target: 'dev@10.0.0.9:2222', proxyJump: 'bastion' })
    await face.removeHost('lab')
    expect(scope.mutate.mock.calls.map(call => call[0])).toEqual([
      [{ op: 'set', path: ['hostKeyPins', 'lab'], value: UNKNOWN }],
      [{ op: 'unset', path: ['hostKeyPins', 'lab'] }],
      [{ op: 'set', path: ['manualHosts'], value: [{ alias: 'lab', target: 'dev@10.0.0.9:2222', identityFile: '~/.ssh/id_lab' }] }],
      [{ op: 'set', path: ['manualHosts'], value: [{ alias: 'lab', target: 'dev@10.0.0.9:2222', proxyJump: 'bastion' }] }],
      [{ op: 'set', path: ['manualHosts'], value: [] }],
    ])
    expect(scope.mutate.mock.calls.every(call => call[1] === 3)).toBe(true)
    controller.dispose()
  })

  it('stages the connection settings and refuses an option this package sets', () => {
    const scope = scopeOf<SshSettingsSection>({
      connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: '', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
      hostKeyPins: {}, manualHosts: [], sshServers: {},
    })
    const controller = new SshSettingsController(scope, { loadHosts: async () => [], probe: async () => reachable })
    const face = controller.inject()
    const state = () => face.hooks.settings.getSnapshot()
    expect(state().dirty).toBe(false)
    face.edit('connectTimeoutSec', '20')
    face.edit('unknownKeyPolicy', 'pin')
    expect(state()).toMatchObject({ dirty: true, invalid: false })
    face.edit('connectTimeoutSec', '700')
    expect(state().invalid).toBe(true)
    face.edit('connectTimeoutSec', '20')
    face.edit('extraSshOptions', 'IdentityFile=~/.ssh/id\nBatchMode=no')
    expect(state().invalid).toBe(true)
    face.edit('extraSshOptions', 'IdentityFile=~/.ssh/id')
    expect(state().invalid).toBe(false)
    face.discard()
    expect(state().dirty).toBe(false)
    controller.dispose()
  })

  it('offers the default host first and labels each host with its target', async () => {
    const scope = scopeOf<SshSettingsSection>({
      connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: 'lab', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
      hostKeyPins: {}, manualHosts: [], sshServers: {},
    })
    const controller = new SshSettingsController(scope, { loadHosts: async () => [host('web'), host('lab')], probe: async () => reachable })
    await controller.readHosts()
    expect(controller.hostOptions().map(option => option.value)).toEqual(['lab', 'web'])
    expect(controller.hostOptions()[1]?.label).toBe('web · root@web.net')
    controller.dispose()
  })
})

const manager = (): SettingsFormScope<McpSettingsSection> & { readonly mutate: Write } =>
  scopeOf<McpSettingsSection>({ servers: { local: { transport: 'stdio', command: 'npx', args: ['-y', 'x'], env: {}, cwd: '', url: '', headers: {}, enabled: true, startupTimeoutMs: 30_000, toolLoading: 'eager' } } })
const ssh = (): SettingsFormScope<SshSettingsSection> & { readonly mutate: Write } =>
  scopeOf<SshSettingsSection>({
    connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: '', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
    hostKeyPins: {}, manualHosts: [], sshServers: {},
  })
const hosts = createSnapshotStore<SshHostsState>({ hosts: [host('lab')], pins: {}, loading: false, failed: false })

describe('the MCP section model', () => {
  it('lists both maps, stages an SSH server, toggles and removes, and saves each list once', async () => {
    const calls = { probeServer: vi.fn(async () => ({ ok: true, toolCount: 2 })), restartServer: vi.fn(async () => undefined) }
    const controller = new McpSettingsController(manager(), ssh(), hosts, calls)
    const face = controller.inject()
    expect(face.hooks.servers.getSnapshot().rows.map(row => [row.name, row.transport])).toEqual([['local', 'stdio']])
    expect(face.hooks.settings.getSnapshot().dirty).toBe(false)

    face.stageServer({ ...EMPTY_DRAFT, name: 'docs', transport: 'ssh', host: 'lab', command: 'npx', args: ['-y', 'docs'], env: { TOKEN: 'a' } }, undefined)
    expect(face.hooks.servers.getSnapshot().rows.map(row => [row.name, row.transport])).toEqual([['local', 'stdio'], ['docs', 'ssh']])
    expect(face.hooks.settings.getSnapshot().dirty).toBe(true)
    face.stageServer({ ...EMPTY_DRAFT, name: 'local', transport: 'streamable-http', url: 'https://mcp.example.com' }, 'local')
    expect(face.hooks.servers.getSnapshot().rows.map(row => [row.name, row.transport])).toEqual([['local', 'streamable-http'], ['docs', 'ssh']])
    face.toggleServer('local')
    face.toggleServer('docs')
    expect(face.hooks.servers.getSnapshot().rows.map(row => row.enabled)).toEqual([false, false])
    face.removeServer('docs')
    expect(face.hooks.servers.getSnapshot().rows.map(row => row.name)).toEqual(['local'])

    face.save()
    await waitFor(() => { expect(face.hooks.settings.getSnapshot().saving).toBe(false) })
    expect(face.hooks.settings.getSnapshot()).toMatchObject({ dirty: false, failed: false })
    controller.dispose()
  })

  it('attaches the streamed status and records a probe outcome beside its row', async () => {
    const calls = { probeServer: vi.fn(async () => ({ ok: false, toolCount: 0, message: 'refused' })), restartServer: vi.fn(async () => undefined) }
    const controller = new McpSettingsController(manager(), ssh(), hosts, calls)
    const face = controller.inject()
    const views: McpStatusView[] = [{ name: 'local', configured: true, status: { state: 'connected', toolCount: 5 } }]
    face.hooks.servers.getSnapshot()
    controller.publishStatus(views)
    expect(face.hooks.servers.getSnapshot().rows[0]?.status).toEqual(views[0])
    face.probeServer('local')
    await waitFor(() => { expect(face.hooks.actions.getSnapshot()['local:probe']?.state).toBe('failed') })
    expect(calls.probeServer).toHaveBeenCalledWith('local', expect.any(AbortSignal))
    controller.dispose()
  })
})

/** The injected faces the cards read, bound to snapshot selectors. */
function bindSsh(face: ReturnType<SshSettingsController['inject']>): SshSettingsCardProps {
  return {
    ...face,
    useSettings: bindSnapshotSelector(face.hooks.settings),
    useHosts: bindSnapshotSelector(face.hooks.hosts),
    useProbes: bindSnapshotSelector(face.hooks.probes),
    ...globals,
    close: () => undefined,
    t: makeTranslate(en),
  }
}

describe('the SSH section', () => {
  it('shows each host with its target and probe outcome, and runs the test and pin actions', async () => {
    const scope = scopeOf<SshSettingsSection>({
      connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: '', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
      hostKeyPins: { web: 'SHA256:' + 'b'.repeat(43) }, manualHosts: [], sshServers: {},
    })
    const calls = { loadHosts: vi.fn(async () => [host('web'), host('lab', 'manual')]), probe: vi.fn(async (alias: string) => alias === 'web' ? reachable : unknownKey) }
    const controller = new SshSettingsController(scope, calls)
    render(<SshSettingsCard {...bindSsh(controller.inject())} />)
    expect(await screen.findByText('web')).toBeTruthy()
    expect(screen.getByText('root@web.net')).toBeTruthy()
    expect(screen.getByText(text('ssh.trusted'))).toBeTruthy()
    expect(screen.queryByText(text('ssh.unpinned'))).toBeNull()

    const buttons = screen.getAllByRole('button', { name: text('ssh.test') })
    fireEvent.click(buttons[1]!)
    await waitFor(() => { expect(calls.probe).toHaveBeenCalledWith('lab', expect.any(AbortSignal)) })
    expect(await screen.findByText(text('ssh.fingerprint', { fingerprint: UNKNOWN }))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: text('ssh.trust') }))
    await waitFor(() => { expect(scope.mutate).toHaveBeenCalledWith([{ op: 'set', path: ['hostKeyPins', 'lab'], value: UNKNOWN }], 3) })
    controller.dispose()
  })

  it('refuses a manual host whose target is not user@host:port before writing', async () => {
    const scope = scopeOf<SshSettingsSection>({
      connectTimeoutSec: 10, keepaliveSec: 30, defaultHost: '', extraSshOptions: [], unknownKeyPolicy: 'confirm', changedKeyPolicy: 'reject',
      hostKeyPins: {}, manualHosts: [], sshServers: {},
    })
    const controller = new SshSettingsController(scope, { loadHosts: async () => [], probe: async () => reachable })
    render(<SshSettingsCard {...bindSsh(controller.inject())} />)
    fireEvent.click(screen.getByRole('button', { name: '+ ' + text('ssh.addTitle') }))
    fireEvent.change(screen.getByRole('textbox', { name: text('ssh.form.alias') }), { target: { value: 'lab' } })
    fireEvent.change(screen.getByRole('textbox', { name: text('ssh.form.target') }), { target: { value: 'not a host' } })
    fireEvent.click(screen.getByRole('button', { name: text('ssh.form.add') }))
    expect((await screen.findByRole('alert')).textContent).toBe(text('ssh.invalidTarget'))
    expect(scope.mutate).not.toHaveBeenCalled()
    controller.dispose()
  })
})

describe('the MCP section', () => {
  it('lists servers with their live status and stages an enabled switch', async () => {
    const calls = { probeServer: vi.fn(async () => ({ ok: true, toolCount: 1 })), restartServer: vi.fn(async () => undefined) }
    const managerScope = manager()
    const controller = new McpSettingsController(managerScope, ssh(), hosts, calls)
    const face = controller.inject()
    controller.publishStatus([{ name: 'local', configured: true, status: { state: 'connected', toolCount: 3 } }])
    const props: McpSettingsCardProps = {
      ...face,
      useSettings: bindSnapshotSelector(face.hooks.settings),
      useServers: bindSnapshotSelector(face.hooks.servers),
      useActions: bindSnapshotSelector(face.hooks.actions),
      useHosts: bindSnapshotSelector(face.hooks.hosts),
      ...globals,
      close: () => undefined,
      t: makeTranslate(en),
    }
    render(<McpSettingsCard {...props} />)
    expect(await screen.findByText(text('mcp.status.connected', { count: 3 }))).toBeTruthy()
    expect(screen.getByText('npx -y x')).toBeTruthy()
    fireEvent.click(screen.getByRole('switch', { name: 'local · ' + text('mcp.form.enabled') }))
    expect(face.hooks.settings.getSnapshot().dirty).toBe(true)
    expect(face.hooks.servers.getSnapshot().rows[0]?.enabled).toBe(false)
    controller.dispose()
  })
})
