/**
 * Browser half of MCP over SSH: mounts the generated cinlanMcpSsh Remote contribution, subscribes to the MCP
 * manager's server status stream, and registers the SSH and MCP settings sections. The sections read and write Host
 * configuration through the shared configuration forms and hold no transport state of their own.
 */

import type { Context as ClientContext } from '@cinlan/cordis'
import type { RemoteResult } from '@cinlan/clh-typert-protocol'
// Type-only: the remote service and its stream face, the manager's watch, and the settings forms.
import type {} from '@cinlan/clh-api-gateway/client'
import type {} from '@cinlan/clh-api-remotes/client'
import type {} from '@cinlan/clh-mcp-manager/remote'
import type {} from '@cinlan/clh-client-locale/client'
import type {} from '@cinlan/clh-client-ui-settings/client'
import type {} from '@cinlan/clh-client-ui-slots/client'
import type {} from '@cinlan/clh-client-ui-renderer/client'
import type {} from '@cinlan/clh-client-ui-slots/client'
import cinlanMcpSshRemote from '@cinlan/clh-cinlan-mcp-ssh/remote'
import type { McpStatusView } from './mcp-ssh-settings.ts'
import type { SshHostView, SshProbeResult } from '../types.ts'
import { McpSettingsCard } from './McpSettingsCard.tsx'
import { McpSettingsController, SshSettingsController } from './mcp-ssh-settings.ts'
import { dictionaries, NS, type CinlanMcpSshKey } from './locales.ts'
import { SshSettingsCard } from './SshSettingsCard.tsx'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** SSH and MCP settings copy. */
    'cinlanMcpSsh': CinlanMcpSshKey
  }
}

/** The Host entry ids whose configuration the two sections edit. */
const MCP_MANAGER_ENTRY = 'mcp-manager'
const SSH_ENTRY = 'cinlan-mcp-ssh'

/**
 * Services required by the Remote methods, the manager's status stream, the settings forms, and the dictionaries.
 * `remote.cinlanMcpSsh` is absent on purpose: this entry mounts that namespace itself, so it reads it only after the
 * mount through `ctx.remote`.
 */
export const inject = ['slots', 'locale', 'remote', 'remote.mcpManager', 'configForms']

/** The mounted cinlanMcpSsh namespace, as the generated contribution declares it. */
interface SshRemote {
  listHosts(signal?: AbortSignal): Promise<RemoteResult<SshHostView[]>>
  probeHost(alias: string, signal?: AbortSignal): Promise<RemoteResult<SshProbeResult>>
}

/** Unwrap one Remote result into its value, throwing a readable failure otherwise. */
async function unwrap<Value>(call: Promise<RemoteResult<Value>>, operation: string): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  throw new Error(operation + ' failed: ' + result.error.code + ': ' + result.error.message)
}

/**
 * Client plugin body: register the dictionaries, the status subscription, and the two settings sections.
 * @param ctx - the browser plugin context.
 */
export async function apply(ctx: ClientContext): Promise<void> {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'cinlan-mcp-ssh: dictionaries')
  const namespace = await ctx.remote.$mount(cinlanMcpSshRemote)
  // The mounted namespace is read through the global service store: a property read on `ctx` needs an inject
  // declaration, which cannot name a service this entry provides itself.
  const sshRemote = ctx.get('remote.cinlanMcpSsh') as SshRemote | undefined
  if (sshRemote === undefined) throw new Error('cinlan-mcp-ssh: the mounted Remote namespace is unavailable')
  ctx.effect(() => () => { void namespace() }, 'cinlan-mcp-ssh: Remote namespace')

  // The SSH section: the host list, its probes and pins, and the staged connection and key settings.
  const ssh = new SshSettingsController(ctx.configForms.get(SSH_ENTRY), {
    loadHosts: signal => unwrap(sshRemote.listHosts(signal), 'cinlanMcpSsh.listHosts'),
    probe: (alias, signal) => unwrap(sshRemote.probeHost(alias, signal), 'cinlanMcpSsh.probeHost'),
  })
  ctx.effect(() => () => { ssh.dispose() }, 'cinlan-mcp-ssh: SSH settings subscription')

  // The MCP section: the server lists written at once over the manager's and this package's configuration, and the live status.
  const mcp = new McpSettingsController(
    ctx.configForms.get(MCP_MANAGER_ENTRY),
    ctx.configForms.get(SSH_ENTRY),
    ssh.hostsSource,
    {
      probeServer: async (name, signal) => {
        const result = await unwrap(ctx.remote.mcpManager.probe(name, signal), 'mcpManager.probe')
        return result.ok ? { ok: true, toolCount: result.toolNames.length } : { ok: false, toolCount: 0, message: result.message }
      },
      restartServer: async (name) => { await unwrap(ctx.remote.mcpManager.restart(name), 'mcpManager.restart') },
    },
  )
  ctx.effect(() => () => { mcp.dispose() }, 'cinlan-mcp-ssh: MCP settings subscription')
  const stream = ctx.remote.$stream<McpStatusView[]>({
    name: 'MCP server status',
    open: signal => ctx.remote.mcpManager.watch(signal),
    ended: () => new Error('MCP server status stream ended'),
    carrierFailed: () => { mcp.streamEnded() },
  })
  ctx.effect(() => () => { void stream.dispose() }, 'cinlan-mcp-ssh: MCP status stream')
  void (async () => {
    for await (const frame of stream) {
      frame.accept()
      mcp.publishStatus(frame.value)
    }
    mcp.streamEnded()
  })().catch(() => { mcp.streamEnded() })

  const t = ctx.locale.bind(NS)
  const sshFace = ssh.inject()
  ctx.effect(() => ctx.configForms.whileServed([SSH_ENTRY], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'ssh',
    order: 27,
    label: () => t('ssh.title'),
    locale: NS,
    inject: () => sshFace,
  }, SshSettingsCard))), 'cinlan-mcp-ssh: SSH settings section')
  ctx.effect(() => ctx.configForms.whileServed([MCP_MANAGER_ENTRY, SSH_ENTRY], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'mcp',
    order: 28,
    label: () => t('mcp.title'),
    locale: NS,
    inject: () => mcp.inject(),
  }, McpSettingsCard))), 'cinlan-mcp-ssh: MCP settings section')
}
