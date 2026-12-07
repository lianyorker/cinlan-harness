/**
 * The settings model of the SSH and MCP sections: the staged form over the Host's `cinlan-mcp-ssh` settings
 * (timeouts, default host, extra options, key policies), the host list with its probes and pins, the staged server
 * drafts of the MCP manager's `servers` and of this package's `sshServers`, and the live server status the manager
 * streams.
 */

import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@cinlan/clh-client-store'
import {
  SettingsFormModel, settingsNumberField,
  type SettingsFieldSpec, type SettingsFieldState, type SettingsFormActions, type SettingsFormScope, type SettingsFormShell,
} from '@cinlan/clh-client-ui-primitives/client'
import type { SshHostView, SshManualHost, SshMcpServer, SshProbeResult } from '@cinlan/clh-cinlan-mcp-ssh/types'

/** The Host's `cinlan-mcp-ssh` settings this package reads; the volatile fields the form edits are the staged ones. */
export interface SshSettingsSection {
  readonly connectTimeoutSec: number
  readonly keepaliveSec: number
  readonly defaultHost: string
  readonly extraSshOptions: readonly string[]
  readonly unknownKeyPolicy: 'confirm' | 'pin'
  readonly changedKeyPolicy: 'reject'
  readonly hostKeyPins: Readonly<Record<string, string>>
  readonly manualHosts: readonly SshManualHost[]
  readonly sshServers: Readonly<Record<string, SshMcpServer>>
}

/** One entry of the MCP manager's `servers` configuration map, as the Settings Remote serves it. */
export interface ManagedServerEntry {
  readonly transport: 'stdio' | 'streamable-http'
  readonly command: string
  readonly args: readonly string[]
  readonly env: Readonly<Record<string, string>>
  readonly cwd: string
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly enabled: boolean
  readonly startupTimeoutMs: number
  readonly toolLoading: 'eager' | 'on-demand'
}

/** The section of the MCP manager entry the MCP card reads and writes. */
export interface McpSettingsSection {
  readonly servers: Readonly<Record<string, ManagedServerEntry>>
}

/** Effective values and drafts the SSH form presents. */
export interface SshSettingsState extends SettingsFormShell {
  connectTimeoutSec: SettingsFieldState
  keepaliveSec: SettingsFieldState
  defaultHost: SettingsFieldState
  extraSshOptions: SettingsFieldState
  unknownKeyPolicy: SettingsFieldState
  changedKeyPolicy: SettingsFieldState
}

/** The host list as the SSH section shows it. */
export interface SshHostsState {
  readonly hosts: readonly SshHostView[]
  readonly pins: Readonly<Record<string, string>>
  /** Whether a host-list read is in flight and none has landed yet. */
  readonly loading: boolean
  /** Whether the last host-list read failed. */
  readonly failed: boolean
}

/** One host's last probe, or the one in flight. */
export type SshProbeState =
  | { readonly state: 'running' }
  | { readonly state: 'done'; readonly result: SshProbeResult }
  | { readonly state: 'failed'; readonly message: string }

/** The transport a staged MCP server uses. */
export type McpTransport = 'stdio' | 'streamable-http' | 'ssh'

/** Runtime status of one managed server, as the MCP manager streams it. */
export type McpStatus =
  | { readonly state: 'disabled' | 'closed' | 'waiting-credentials' | 'waiting-authorization' }
  | { readonly state: 'connecting'; readonly attempt: number }
  | { readonly state: 'connected'; readonly toolCount: number }
  | { readonly state: 'reconnecting'; readonly attempt: number; readonly maxAttempts: number }
  | { readonly state: 'failed'; readonly reason: string; readonly lastError?: string }

/** One managed server as the manager's `watch` stream lists it. */
export interface McpStatusView {
  readonly name: string
  readonly configured: boolean
  readonly status: McpStatus
}

/** One server as the MCP list shows it. */
export interface McpServerRow {
  readonly name: string
  readonly transport: McpTransport
  /** What the server connects to: the command line, the URL, or the host and command. */
  readonly target: string
  readonly enabled: boolean
  /** Which configuration map holds the server. */
  readonly source: 'manager' | 'ssh'
  /** Live status the MCP manager reports; absent while none has arrived. */
  readonly status: McpStatusView | undefined
}

/** The MCP list as the MCP section shows it. */
export interface McpServersState {
  readonly rows: readonly McpServerRow[]
  /** Whether the manager's status stream ended in failure. */
  readonly failed: boolean
}

/** One server action's outcome, shown beside its row. */
export type McpActionState =
  | { readonly state: 'idle' }
  | { readonly state: 'running' }
  | { readonly state: 'done'; readonly text?: string }
  | { readonly state: 'failed'; readonly message: string }

/** The staged form state of the MCP card. */
export interface McpSettingsState extends SettingsFormShell {}

/** The add or edit form's values, before validation. */
export interface McpServerDraft {
  name: string
  transport: McpTransport
  command: string
  args: string[]
  env: Record<string, string>
  cwd: string
  url: string
  headers: Record<string, string>
  host: string
  enabled: boolean
  startupTimeoutMs: number
  toolLoading: 'eager' | 'on-demand'
}

/** A blank add form. */
export const EMPTY_DRAFT: McpServerDraft = {
  name: '', transport: 'stdio', command: '', args: [], env: {}, cwd: '', url: '', headers: {}, host: '',
  enabled: true, startupTimeoutMs: 60_000, toolLoading: 'eager',
}

/** The MCP manager's server-name rule. */
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/

/** An alias a connection may name. */
const ALIAS = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

/** `user@host:port` of a manual host. */
const TARGET = /^(?:[A-Za-z0-9._-]+@)?[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/

/** Options this package sets itself; a user copy is not a value the extra-options field accepts. */
const RESERVED_SSH_OPTIONS: ReadonlySet<string> = new Set([
  'batchmode', 'stricthostkeychecking', 'userknownhostsfile', 'hostkeyalias', 'connecttimeout', 'serveraliveinterval',
])

/** A dictionary key naming why a manual host or a server draft is not accepted. */
export type DraftErrorKey =
  | 'ssh.invalidAlias' | 'ssh.invalidTarget' | 'ssh.duplicateAlias' | 'ssh.invalidIdentity' | 'ssh.invalidJump'
  | 'mcp.form.invalidName' | 'mcp.form.duplicateName' | 'mcp.form.needsCommand' | 'mcp.form.needsUrl' | 'mcp.form.needsHost'
  | 'mcp.form.invalidPairs' | 'mcp.form.invalidHeaders' | 'mcp.form.invalidTimeout'

/**
 * Refuse a manual host before it is written, the way the Host does.
 * @param host - the manual host.
 * @param taken - aliases that already exist, other than the host's own.
 * @returns the key naming the refusal, or undefined when the host is acceptable.
 */
export function manualHostError(host: SshManualHost, taken: Iterable<string>): DraftErrorKey | undefined {
  if (!ALIAS.test(host.alias)) return 'ssh.invalidAlias'
  if (!TARGET.test(host.target)) return 'ssh.invalidTarget'
  if (host.identityFile !== undefined && (host.identityFile.trim() === '' || host.identityFile.startsWith('-'))) return 'ssh.invalidIdentity'
  if (host.proxyJump !== undefined && !ALIAS.test(host.proxyJump)) return 'ssh.invalidJump'
  for (const existing of taken) if (existing === host.alias) return 'ssh.duplicateAlias'
  return undefined
}

/**
 * Parse the lines of a KEY=VALUE field.
 * @param text - the field's text.
 * @returns the pairs, or undefined when a line is not KEY=VALUE.
 */
export function parsePairs(text: string): Record<string, string> | undefined {
  const pairs: Record<string, string> = {}
  for (const line of text.split('\n').map(part => part.trim()).filter(part => part !== '')) {
    const equals = line.indexOf('=')
    if (equals <= 0) return undefined
    pairs[line.slice(0, equals)] = line.slice(equals + 1)
  }
  return pairs
}

/**
 * Parse the lines of a Header: value field.
 * @param text - the field's text.
 * @returns the headers, or undefined when a line is not Header: value.
 */
export function parseHeaders(text: string): Record<string, string> | undefined {
  const headers: Record<string, string> = {}
  for (const line of text.split('\n').map(part => part.trim()).filter(part => part !== '')) {
    const colon = line.indexOf(':')
    if (colon <= 0) return undefined
    headers[line.slice(0, colon)] = line.slice(colon + 1).trim()
  }
  return headers
}

/**
 * Refuse a server draft before it is staged.
 * @param draft - the form's values.
 * @param taken - names other servers hold; the edited server's own name is left out by the caller.
 * @returns the key naming the refusal, or undefined when the draft is acceptable.
 */
export function draftError(draft: McpServerDraft, taken: Iterable<string>): DraftErrorKey | undefined {
  if (!SERVER_NAME.test(draft.name)) return 'mcp.form.invalidName'
  for (const existing of taken) if (existing === draft.name) return 'mcp.form.duplicateName'
  if (draft.transport === 'streamable-http' && draft.url.trim() === '') return 'mcp.form.needsUrl'
  if (draft.transport !== 'streamable-http' && draft.command.trim() === '') return 'mcp.form.needsCommand'
  if (draft.transport === 'ssh' && !ALIAS.test(draft.host)) return 'mcp.form.needsHost'
  if (!Number.isSafeInteger(draft.startupTimeoutMs) || draft.startupTimeoutMs < 1) return 'mcp.form.invalidTimeout'
  return undefined
}

/**
 * Format pairs as the lines a field shows.
 * @param pairs - the stored pairs.
 * @returns one KEY=VALUE line per pair.
 */
export function formatPairs(pairs: Readonly<Record<string, string>>): string {
  return Object.entries(pairs).map(([key, value]) => key + '=' + value).join('\n')
}

/**
 * Format headers as the lines a field shows.
 * @param headers - the stored headers.
 * @returns one Header: value line per header.
 */
export function formatHeaders(headers: Readonly<Record<string, string>>): string {
  return Object.entries(headers).map(([key, value]) => key + ': ' + value).join('\n')
}

/**
 * The draft the edit form opens with for one existing server.
 * @param name - the server's name.
 * @param entry - its configuration: a manager entry or an SSH server.
 * @param transport - which of the three it is.
 * @param hosts - the SSH hosts, for the host dropdown.
 * @returns the draft carrying the server's values.
 */
export function draftOf(
  name: string, entry: ManagedServerEntry | SshMcpServer, transport: McpTransport, hosts: readonly string[],
): McpServerDraft {
  const base: McpServerDraft = { ...EMPTY_DRAFT, name, transport, host: hosts[0] ?? '' }
  if (transport === 'ssh') {
    const ssh = entry as SshMcpServer
    return {
      ...base, host: ssh.host, command: ssh.command, args: [...ssh.args], env: { ...ssh.env }, enabled: ssh.enabled,
      startupTimeoutMs: ssh.startupTimeoutMs, toolLoading: ssh.toolLoading,
    }
  }
  const managed = entry as ManagedServerEntry
  return {
    ...base, command: managed.command, args: [...managed.args], env: { ...managed.env }, cwd: managed.cwd, url: managed.url,
    headers: { ...managed.headers },
    enabled: managed.enabled, startupTimeoutMs: managed.startupTimeoutMs, toolLoading: managed.toolLoading,
  }
}

/**
 * The manager entry one staged draft writes.
 * @param draft - the validated form values.
 * @returns the entry for the MCP manager's `servers` map.
 */
export function managedEntryOf(draft: McpServerDraft): ManagedServerEntry {
  return {
    transport: draft.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
    command: draft.command.trim(), args: [...draft.args], env: draft.env, cwd: draft.cwd.trim(),
    url: draft.url.trim(), headers: draft.headers,
    enabled: draft.enabled, startupTimeoutMs: draft.startupTimeoutMs, toolLoading: draft.toolLoading,
  }
}

/**
 * The SSH server one staged draft writes.
 * @param draft - the validated form values.
 * @returns the entry for this package's `sshServers` map.
 */
export function sshServerOf(draft: McpServerDraft): SshMcpServer {
  return {
    host: draft.host, command: draft.command.trim(), args: [...draft.args], env: draft.env, enabled: draft.enabled,
    startupTimeoutMs: draft.startupTimeoutMs, toolLoading: draft.toolLoading,
  }
}

/**
 * Whether one extra-options row is a value the Host accepts.
 * @param line - one settings row.
 * @returns true for Keyword=value that names no option this package sets itself.
 */
export function isSshOption(line: string): boolean {
  const match = /^([A-Za-z][A-Za-z0-9]*)=(.+)$/.exec(line)
  return match !== null && !RESERVED_SSH_OPTIONS.has((match[1] ?? '').toLowerCase())
}

/** One number field that accepts only a whole number in a range; any other draft blocks the save. */
function boundedNumberField(field: 'connectTimeoutSec' | 'keepaliveSec', minimum: number, maximum: number): SettingsFieldSpec {
  const numeric = settingsNumberField(field)
  return {
    ...numeric,
    parse: (text) => {
      const write = numeric.parse(text)
      if (write?.kind !== 'set') return write
      const value = write.value as number
      return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? write : undefined
    },
  }
}


/** The host-list reads and probes the SSH controller runs. */
export interface SshHostCalls {
  /** Read the Host's host list. */
  readonly loadHosts: (signal: AbortSignal) => Promise<SshHostView[]>
  /** Probe one host. */
  readonly probe: (alias: string, signal: AbortSignal) => Promise<SshProbeResult>
}

/** Actions and observable state the SSH section binds. */
export interface SshSettingsInjected extends SettingsFormActions {
  hooks: {
    settings: SnapshotStore<SshSettingsState>
    hosts: SnapshotStore<SshHostsState>
    probes: SnapshotStore<Readonly<Record<string, SshProbeState>>>
  }
  /** Read the host list again. */
  refreshHosts(): void
  /** Run the connection test of one host; its outcome lands in `probes`. @param alias - the host to test. */
  probeHost(alias: string): void
  /**
   * Pin a host's fingerprint.
   * @param alias - the host.
   * @param fingerprint - the fingerprint its probe offered, as OpenSSH prints it.
   * @returns whether the Host accepted the write.
   */
  pinHost(alias: string, fingerprint: string): Promise<boolean>
  /** Remove a host's pin. @param alias - the host. @returns whether the Host accepted the write. */
  unpinHost(alias: string): Promise<boolean>
  /** Add a manual host. @param host - the host. @returns whether the Host accepted the write. */
  addHost(host: SshManualHost): Promise<boolean>
  /**
   * Replace a manual host's entry under the same alias.
   * @param alias - its current alias.
   * @param host - its new entry.
   * @returns whether the Host accepted the write.
   */
  updateHost(alias: string, host: SshManualHost): Promise<boolean>
  /** Remove a manual host. @param alias - its alias. @returns whether the Host accepted the write. */
  removeHost(alias: string): Promise<boolean>
}

/** One field edit a save or an immediate write sends. */
type PathOp = Parameters<SettingsFormScope<SshSettingsSection>['mutate']>[0][number]

/** The staged form over the connection and security settings, plus the host list, its probes, and its pins. */
export class SshSettingsController {
  private readonly form: SettingsFormModel<SshSettingsSection>
  private readonly settings: SnapshotStore<SshSettingsState>
  private readonly hosts: SnapshotStore<SshHostsState>
  private readonly probes = createSnapshotStore<Readonly<Record<string, SshProbeState>>>({})
  private readonly unsubscribe: () => void
  private loading = false
  private failed = false

  /**
   * @param scope - the shared configuration form for the `cinlan-mcp-ssh` namespace.
   * @param calls - the Remote reads and probes.
   */
  constructor(private readonly scope: SettingsFormScope<SshSettingsSection>, private readonly calls: SshHostCalls) {
    this.form = new SettingsFormModel(scope, [
      boundedNumberField('connectTimeoutSec', 1, 600),
      boundedNumberField('keepaliveSec', 0, 3600),
      {
        field: 'defaultHost',
        format: value => typeof value === 'string' ? value : '',
        parse: text => text === '' ? { kind: 'clear' } : ALIAS.test(text) ? { kind: 'set', value: text } : undefined,
      },
      {
        field: 'extraSshOptions',
        format: value => Array.isArray(value) ? value.filter((line): line is string => typeof line === 'string').join('\n') : '',
        parse: (text) => {
          const lines = text.split('\n').map(line => line.trim()).filter(line => line !== '')
          return lines.every(isSshOption) ? { kind: 'set', value: lines } : undefined
        },
      },
      {
        field: 'unknownKeyPolicy',
        format: value => value === 'pin' ? 'pin' : 'confirm',
        parse: text => text === 'confirm' || text === 'pin' ? { kind: 'set', value: text } : undefined,
      },
      { field: 'changedKeyPolicy', format: () => 'reject', parse: text => text === 'reject' ? { kind: 'set', value: 'reject' } : undefined },
    ])
    this.settings = this.form.bind(() => ({
      ...this.form.shell(),
      connectTimeoutSec: this.form.field('connectTimeoutSec'),
      keepaliveSec: this.form.field('keepaliveSec'),
      defaultHost: this.form.field('defaultHost'),
      extraSshOptions: this.form.field('extraSshOptions'),
      unknownKeyPolicy: this.form.field('unknownKeyPolicy'),
      changedKeyPolicy: this.form.field('changedKeyPolicy'),
    }))
    this.hosts = createSnapshotStore({ hosts: [], pins: this.scope.getSnapshot().value?.hostKeyPins ?? {}, loading: false, failed: false })
    this.unsubscribe = scope.subscribe(() => { this.hosts.set(this.hostsState()) })
  }

  private hostsState(): SshHostsState {
    const previous = this.hosts.getSnapshot()
    return { ...previous, pins: this.scope.getSnapshot().value?.hostKeyPins ?? {}, loading: this.loading, failed: this.failed }
  }

  /** The host list with its pins, for the MCP form's host dropdown. */
  get hostsSource(): ObservableSnapshot<SshHostsState> {
    return this.hosts
  }

  /**
   * The hosts the default-host and MCP host dropdowns offer: the configured default first, then list order.
   * @returns one option per host, labelled with its alias and its target.
   */
  hostOptions(): { readonly value: string; readonly label: string }[] {
    const hosts = this.hosts.getSnapshot().hosts
    const preferred = this.scope.getSnapshot().value?.defaultHost
    const ordered = [...hosts].sort((left, right) => Number(right.alias === preferred) - Number(left.alias === preferred))
    return ordered.map(host => ({ value: host.alias, label: host.alias + (host.target === host.alias ? '' : ' · ' + host.target) }))
  }

  /**
   * Bind the SSH section to the slot renderer.
   * @returns the form, the host list, the probes, and the actions.
   */
  inject(): SshSettingsInjected {
    return {
      hooks: { settings: this.settings, hosts: this.hosts, probes: this.probes },
      ...this.form.actions(),
      refreshHosts: () => { void this.readHosts() },
      probeHost: (alias) => { void this.runProbe(alias) },
      pinHost: (alias, fingerprint) => this.write([{ op: 'set', path: ['hostKeyPins', alias], value: fingerprint }]),
      unpinHost: alias => this.write([{ op: 'unset', path: ['hostKeyPins', alias] }]),
      addHost: host => this.writeManualHosts(current => [...current.filter(entry => entry.alias !== host.alias), host]),
      updateHost: (alias, host) => this.writeManualHosts(current => [...current.filter(entry => entry.alias !== alias), host]),
      removeHost: alias => this.writeManualHosts(current => current.filter(entry => entry.alias !== alias)),
    }
  }

  /** Read the host list now; a read already in flight is not repeated. */
  async readHosts(): Promise<void> {
    if (this.loading) return
    this.loading = true
    this.failed = false
    this.hosts.set(this.hostsState())
    try {
      const hosts = await this.calls.loadHosts(new AbortController().signal)
      this.hosts.set({ hosts, pins: this.scope.getSnapshot().value?.hostKeyPins ?? {}, loading: false, failed: false })
    } catch (readFailed) {
      console.error('cinlan-mcp-ssh host list failed', readFailed)
      // The list keeps the hosts it had; the section shows the failure with a retry.
      this.failed = true
      this.hosts.set(this.hostsState())
    } finally {
      this.loading = false
    }
  }

  private async runProbe(alias: string): Promise<void> {
    this.probes.set({ ...this.probes.getSnapshot(), [alias]: { state: 'running' } })
    try {
      const result = await this.calls.probe(alias, new AbortController().signal)
      this.probes.set({ ...this.probes.getSnapshot(), [alias]: { state: 'done', result } })
    } catch (failure) {
      this.probes.set({ ...this.probes.getSnapshot(), [alias]: { state: 'failed', message: failure instanceof Error ? failure.message : String(failure) } })
    }
  }

  private writeManualHosts(update: (current: readonly SshManualHost[]) => readonly SshManualHost[]): Promise<boolean> {
    const current = this.scope.getSnapshot().value?.manualHosts ?? []
    return this.write([{ op: 'set', path: ['manualHosts'], value: [...update(current)] }])
  }

  /** Apply one immediate write with the latest revision; a rejected write leaves the settings as the Host last served them. */
  private async write(ops: readonly PathOp[]): Promise<boolean> {
    const snapshot = this.scope.getSnapshot()
    if (!snapshot.writable) return false
    try {
      return await this.scope.mutate(ops, snapshot.revision)
    } catch (_writeFailed) {
      // A rejected write leaves the settings as the Host last served them.
      return false
    }
  }

  /** Release the accepted-value subscription. */
  dispose(): void {
    this.unsubscribe()
    this.form.dispose()
  }
}

/** The outcome of one server probe, as the Remote returns it. */
export interface ServerProbeOutcome {
  readonly ok: boolean
  /** Tools the server advertised; 0 for a failed probe. */
  readonly toolCount: number
  /** Diagnostic text of a failed probe. */
  readonly message?: string
}

/** The Remote calls the MCP controller runs. */
export interface McpCalls {
  /** Probe one server without touching its live instance. */
  readonly probeServer: (name: string, signal: AbortSignal) => Promise<ServerProbeOutcome>
  /** Restart one server. */
  readonly restartServer: (name: string) => Promise<void>
}

/** Actions and observable state the MCP section binds. */
export interface McpSettingsInjected extends SettingsFormActions {
  hooks: {
    settings: SnapshotStore<McpSettingsState>
    servers: ObservableSnapshot<McpServersState>
    actions: SnapshotStore<Readonly<Record<string, McpActionState>>>
    hosts: ObservableSnapshot<SshHostsState>
  }
  /** The staged entry of one server, for its edit form. @param name - the server's name. @returns its entry and transport, or undefined. */
  stagedEntry(name: string): { readonly entry: ManagedServerEntry | SshMcpServer; readonly transport: McpTransport } | undefined
  /**
   * Stage one server: a new one, or the edited replacement of the server named `editing`.
   * @param draft - the validated form values.
   * @param editing - the name of the server being edited, or undefined for an add.
   */
  stageServer(draft: McpServerDraft, editing: string | undefined): void
  /** Remove one server from the staged list. @param name - the server's name. */
  removeServer(name: string): void
  /** Flip one server's enabled switch in the staged list. @param name - the server's name. */
  toggleServer(name: string): void
  /** Probe one server; its outcome lands in `actions`. @param name - the server's name. */
  probeServer(name: string): void
  /** Restart one server; its outcome lands in `actions`. @param name - the server's name. */
  restartServer(name: string): void
}

/** The staged server lists. */
interface Drafts {
  readonly manager: Record<string, ManagedServerEntry>
  readonly ssh: Record<string, SshMcpServer>
}

/**
 * The staged server lists over the MCP manager's `servers` and this package's `sshServers`, merged with the live
 * status the manager streams. One save writes each list that holds a draft.
 */
export class McpSettingsController {
  private drafts: Drafts | undefined
  private statuses = new Map<string, McpStatusView>()
  private streamFailed = false
  private saving = false
  private failed = false
  private readonly state: SnapshotStore<McpSettingsState>
  private readonly servers: SnapshotStore<McpServersState>
  private readonly actions = createSnapshotStore<Readonly<Record<string, McpActionState>>>({})
  private readonly unsubscribes: readonly (() => void)[]

  /**
   * @param manager - the shared configuration form for the `mcp-manager` namespace.
   * @param ssh - the shared configuration form for the `cinlan-mcp-ssh` namespace.
   * @param hosts - the SSH host list, for the staged rows' target summary.
   * @param calls - the Remote calls.
   */
  constructor(
    private readonly manager: SettingsFormScope<McpSettingsSection>,
    private readonly ssh: SettingsFormScope<SshSettingsSection>,
    private readonly hosts: ObservableSnapshot<SshHostsState>,
    private readonly calls: McpCalls,
  ) {
    this.state = createSnapshotStore(this.shell())
    this.servers = createSnapshotStore(this.rowsOf())
    const publish = (): void => {
      this.state.set(this.shell())
      this.servers.set(this.rowsOf())
    }
    this.unsubscribes = [manager.subscribe(publish), ssh.subscribe(publish)]
  }

  private shell(): McpSettingsState {
    const manager = this.manager.getSnapshot()
    const ssh = this.ssh.getSnapshot()
    return {
      available: manager.status === 'ready' || ssh.status === 'ready',
      writable: manager.writable && ssh.writable,
      dirty: this.drafts !== undefined,
      invalid: false, saving: this.saving, failed: this.failed,
    }
  }

  /** The stored and staged lists. */
  private lists(): Drafts {
    return this.listsOf(this.drafts)
  }

  /** The staged lists, each started from the stored list when no draft exists yet. */
  private listsOf(drafts: Drafts | undefined): Drafts {
    return drafts ?? {
      manager: { ...(this.manager.getSnapshot().value?.servers ?? {}) },
      ssh: { ...(this.ssh.getSnapshot().value?.sshServers ?? {}) },
    }
  }

  /** The staged lists without one server. */
  private without(drafts: Drafts | undefined, name: string): Drafts {
    const lists = this.listsOf(drafts)
    return { manager: omit(lists.manager, name), ssh: omit(lists.ssh, name) }
  }

  private rowsOf(): McpServersState {
    const lists = this.lists()
    const rows = new Map<string, McpServerRow>()
    for (const [name, entry] of Object.entries(lists.manager)) {
      rows.set(name, {
        name, transport: entry.transport, enabled: entry.enabled, source: 'manager', status: this.statuses.get(name),
        target: entry.transport === 'streamable-http' ? entry.url : [entry.command, ...entry.args].filter(part => part !== '').join(' '),
      })
    }
    for (const [name, entry] of Object.entries(lists.ssh)) {
      if (rows.has(name)) continue
      rows.set(name, {
        name, transport: 'ssh', enabled: entry.enabled, source: 'ssh', status: this.statuses.get(name),
        target: entry.host + ' · ' + [entry.command, ...entry.args].filter(part => part !== '').join(' '),
      })
    }
    return { rows: [...rows.values()], failed: this.streamFailed }
  }

  /**
   * The staged entry of one server, for its edit form.
   * @param name - the server's name.
   * @returns its entry and transport, or undefined when no list holds it.
   */
  stagedEntryFor(name: string): { readonly entry: ManagedServerEntry | SshMcpServer; readonly transport: McpTransport } | undefined {
    const lists = this.lists()
    const managed = lists.manager[name]
    if (managed !== undefined) return { entry: managed, transport: managed.transport }
    const server = lists.ssh[name]
    return server === undefined ? undefined : { entry: server, transport: 'ssh' }
  }

  /**
   * Bind the MCP section to the slot renderer.
   * @returns the form state, the server list, the action outcomes, and the actions.
   */
  inject(): McpSettingsInjected {
    return {
      hooks: { settings: this.state, servers: this.servers, actions: this.actions, hosts: this.hosts },
      // The card stages servers through stageServer, removeServer, and toggleServer; no field of its own resets.
      edit: () => undefined,
      resetField: () => undefined,
      save: () => { void this.save() },
      discard: () => {
        this.drafts = undefined
        this.failed = false
        this.state.set(this.shell())
        this.servers.set(this.rowsOf())
      },
      stagedEntry: name => this.stagedEntryFor(name),
      stageServer: (draft, editing) => {
        this.publish((drafts) => {
          const lists = editing === undefined ? this.listsOf(drafts) : this.without(drafts, editing)
          if (draft.transport === 'ssh') return { manager: lists.manager, ssh: { ...lists.ssh, [draft.name]: sshServerOf(draft) } }
          return { manager: { ...lists.manager, [draft.name]: managedEntryOf(draft) }, ssh: lists.ssh }
        })
      },
      removeServer: (name) => {
        this.publish(drafts => this.without(drafts, name))
      },
      toggleServer: (name) => {
        this.publish((drafts) => {
          const lists = { ...(drafts ?? this.lists()) }
          const managed = lists.manager[name]
          if (managed !== undefined) lists.manager = { ...lists.manager, [name]: { ...managed, enabled: !managed.enabled } }
          else {
            const server = lists.ssh[name]
            if (server !== undefined) lists.ssh = { ...lists.ssh, [name]: { ...server, enabled: !server.enabled } }
          }
          return lists
        })
      },
      probeServer: (name) => {
        void this.runAction(name + ':probe', 'probe', this.calls.probeServer(name, new AbortController().signal).then(
          result => ({ ok: result.ok, text: String(result.toolCount), message: result.message ?? '' }),
        ))
      },
      restartServer: (name) => { void this.runAction(name + ':restart', 'restart', this.calls.restartServer(name).then(() => ({ ok: true }))) },
    }
  }

  /**
   * Publish one status list the manager streamed.
   * @param views - the complete server list.
   */
  publishStatus(views: readonly McpStatusView[]): void {
    this.streamFailed = false
    this.statuses = new Map(views.map(view => [view.name, view]))
    this.servers.set(this.rowsOf())
  }

  /** Record that the status stream failed; the rows keep their last status. */
  streamEnded(): void {
    this.streamFailed = true
    this.servers.set(this.rowsOf())
  }

  private async runAction(name: string, kind: 'probe' | 'restart', outcome: Promise<{ ok: boolean; text?: string; message?: string }>): Promise<void> {
    this.actions.set({ ...this.actions.getSnapshot(), [name]: { state: 'running' } })
    try {
      const result = await outcome
      this.actions.set({
        ...this.actions.getSnapshot(),
        [name]: result.ok ? { state: 'done', ...kind === 'probe' ? { text: result.text } : {} } : { state: 'failed', message: result.message ?? '' },
      })
    } catch (failure) {
      this.actions.set({ ...this.actions.getSnapshot(), [name]: { state: 'failed', message: failure instanceof Error ? failure.message : String(failure) } })
    }
  }

  private async save(): Promise<void> {
    if (this.saving || this.drafts === undefined) return
    const drafts = this.drafts
    this.saving = true
    this.failed = false
    this.state.set(this.shell())
    let landed = true
    try {
      landed = await this.manager.mutate([{ op: 'set', path: ['servers'], value: drafts.manager }], this.manager.getSnapshot().revision)
      if (landed) landed = await this.ssh.mutate([{ op: 'set', path: ['sshServers'], value: drafts.ssh }], this.ssh.getSnapshot().revision)
    } catch (_writeFailed) {
      // A rejected write keeps the staged lists so the user can correct them.
      landed = false
    }
    this.saving = false
    this.failed = !landed
    if (landed) this.drafts = undefined
    this.state.set(this.shell())
    this.servers.set(this.rowsOf())
  }

  /** Replace the staged lists through the updater and republish the form and the rows. */
  private publish(update: (drafts: Drafts | undefined) => Drafts): void {
    this.drafts = update(this.drafts)
    this.failed = false
    this.state.set(this.shell())
    this.servers.set(this.rowsOf())
  }

  /** Release the accepted-value subscriptions. */
  dispose(): void {
    for (const unsubscribe of this.unsubscribes) unsubscribe()
  }
}

/** One record without the named key. */
function omit<T>(record: Readonly<Record<string, T>>, name: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== name))
}
