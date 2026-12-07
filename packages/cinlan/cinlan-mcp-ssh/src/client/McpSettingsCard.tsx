/**
 * The MCP settings section: the server list with live status, test, and restart (immediate actions), and the
 * add, edit, delete, and enable edits a save writes as one configuration change. The add and edit form is local
 * state until it is staged.
 */

import { useId, useState, type ReactNode } from 'react'
import { SegmentedControl, SettingsForm, StateDot, Switch, type StateDotState } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import {
  draftError, draftOf, EMPTY_DRAFT, formatHeaders, formatPairs, parseHeaders, parsePairs,
  type DraftErrorKey, type McpActionState, type McpServerDraft, type McpServerRow, type McpSettingsInjected, type McpStatus,
  type McpTransport,
} from './mcp-ssh-settings.ts'
import { formLabels } from './SshSettingsCard.tsx'
import { LinesField, SelectMenu } from './McpSshControls.tsx'
import { NS } from './locales.ts'
import css from './McpSsh.module.css'

type Translate = PropsLocale<typeof NS>['t']

/** Full props of the MCP settings section. */
export type McpSettingsCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<typeof NS>
  & InjectFace<McpSettingsInjected>

/** The add and edit form's local state. */
interface FormState {
  readonly text: FormText
  readonly transport: McpTransport
  readonly enabled: boolean
  readonly toolLoading: 'eager' | 'on-demand'
  /** The server being edited; undefined for an add. */
  readonly editing: string | undefined
}

/** The add and edit form's text fields. */
interface FormText {
  name: string
  command: string
  args: string
  env: string
  cwd: string
  url: string
  headers: string
  host: string
  timeout: string
}

/** The form's text for one draft. */
function textOf(draft: McpServerDraft): FormText {
  return {
    name: draft.name, command: draft.command, args: draft.args.join('\n'), env: formatPairs(draft.env), cwd: draft.cwd, url: draft.url,
    headers: formatHeaders(draft.headers), host: draft.host, timeout: String(draft.startupTimeoutMs),
  }
}

/** The status line of one server row. */
export function statusLine(row: McpServerRow, t: Translate): { readonly dot: StateDotState; readonly text: string } {
  const status: McpStatus | undefined = row.status?.status
  if (status === undefined) return { dot: 'idle', text: t('mcp.status.unknown') }
  switch (status.state) {
    case 'connected': return { dot: 'done', text: t('mcp.status.connected', { count: status.toolCount }) }
    case 'connecting': return { dot: 'ongoing', text: t('mcp.status.connecting', { attempt: status.attempt + 1 }) }
    case 'reconnecting': return { dot: 'ongoing', text: t('mcp.status.reconnecting', { attempt: status.attempt, max: status.maxAttempts }) }
    case 'waiting-credentials': return { dot: 'warning', text: t('mcp.status.waitingCredentials') }
    case 'waiting-authorization': return { dot: 'warning', text: t('mcp.status.waitingAuthorization') }
    case 'failed': return { dot: 'error', text: (status.reason === 'cleanup' ? t('mcp.status.cleanupFailed') : status.reason === 'load' ? t('mcp.status.loadFailed') : t('mcp.status.failed')) + (status.lastError === undefined ? '' : ': ' + status.lastError) }
    default: return { dot: 'idle', text: t('mcp.status.closed') }
  }
}

/** The text of one server action's outcome. */
export function actionText(action: McpActionState | undefined, kind: 'probe' | 'restart', t: Translate): { readonly failed: boolean; readonly text: string } | undefined {
  if (action === undefined || action.state === 'idle') return undefined
  if (action.state === 'running') return { failed: false, text: t(kind === 'probe' ? 'mcp.probe.running' : 'mcp.restarting') }
  if (action.state === 'failed') return { failed: true, text: t(kind === 'probe' ? 'mcp.probe.failed' : 'mcp.restart.failed', { message: action.message }) }
  return { failed: false, text: kind === 'restart' ? t('mcp.restarted') : t('mcp.probe.ok', { count: action.text ?? '0' }) }
}

/**
 * Render the MCP section.
 * @param props - the staged form, the server list, the action outcomes, the actions, and the namespace-bound translate.
 * @returns the section element.
 */
export function McpSettingsCard({
  useSettings, useServers, useActions, useHosts, save, discard, stagedEntry, stageServer, removeServer, toggleServer,
  probeServer, restartServer, t,
}: McpSettingsCardProps): ReactNode {
  const state = useSettings(snapshot => snapshot)
  const servers = useServers(snapshot => snapshot)
  const actions = useActions(snapshot => snapshot)
  const hosts = useHosts(snapshot => snapshot.hosts)
  const headingId = useId()
  const [form, setForm] = useState<FormState | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const disabled = !state.writable || state.saving
  const hostOptions = hosts.map(host => ({ value: host.alias, label: host.alias }))
  const transportLabel: Record<McpTransport, string> = { stdio: t('mcp.transport.stdio'), 'streamable-http': t('mcp.transport.http'), ssh: t('mcp.transport.ssh') }
  const open = (draft: McpServerDraft, editing: string | undefined): void => {
    setFormError(undefined)
    setForm({ text: textOf(draft), transport: draft.transport, enabled: draft.enabled, toolLoading: draft.toolLoading, editing })
  }
  const current = form
  const submit = (state: FormState): void => {
    const text = state.text
    const pairs = text.env.trim() === '' ? {} : parsePairs(text.env)
    const args = text.args.split('\n').map(line => line.trim()).filter(line => line !== '')
    let headers: Record<string, string> = {}
    if (state.transport === 'streamable-http' && text.headers.trim() !== '') {
      const parsed = parseHeaders(text.headers)
      if (parsed === undefined) { setFormError(t('mcp.form.invalidHeaders')); return }
      headers = parsed
    }
    if (pairs === undefined) { setFormError(t('mcp.form.invalidPairs')); return }
    const draft: McpServerDraft = {
      name: text.name.trim(), transport: state.transport, command: text.command, args, env: pairs, cwd: text.cwd, url: text.url, headers,
      host: text.host, enabled: state.enabled, startupTimeoutMs: Number(text.timeout), toolLoading: state.toolLoading,
    }
    const error: DraftErrorKey | undefined = draftError(draft, servers.rows.map(row => row.name).filter(name => name !== state.editing))
    if (error !== undefined) { setFormError(t(error)); return }
    stageServer(draft, state.editing)
    setForm(undefined)
  }
  const edit = (state: FormState, key: keyof FormText, value: string): void => {
    setForm({ ...state, text: { ...state.text, [key]: value } })
  }
  const field = (state: FormState, key: keyof FormText, label: string, hint: string, lines = false) => (
    <div className={css.settingsRowStack}>
      <div className={css.settingsRowText}>
        <div className={css.settingsRowTitle}>{label}</div>
        {hint !== '' && <div className={css.settingsRowDescription}>{hint}</div>}
      </div>
      {lines
        ? <LinesField id={headingId + '-form-' + key} label={label} value={state.text[key]} placeholder={hint} disabled={disabled} onChange={(value) => { edit(state, key, value) }} />
        : <input id={headingId + '-form-' + key} className={css.settingsInput} aria-label={label} placeholder={label} value={state.text[key]} disabled={disabled} onChange={(event) => { edit(state, key, event.target.value) }} />}
    </div>
  )
  return (
    <div className={css.settingsSection}>
      <h2 className={css.settingsPageTitle}>{t('mcp.title')}</h2>
      {state.available && (
        <SettingsForm labels={formLabels(t)} state={state} onSave={save} onDiscard={() => { discard(); setForm(undefined) }}>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-servers'}>
            <h3 className={css.settingsHeading} id={headingId + '-servers'}>{t('mcp.serversTitle')}</h3>
            <div className={css.settingsCard}>
              <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('mcp.serversHint')}</div></div>
              {servers.failed && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.failed')}</div></div>}
              {servers.rows.length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('mcp.empty')}</div></div>}
              {servers.rows.map((row) => {
                const status = statusLine(row, t)
                const probe = actionText(actions[row.name + ':probe'], 'probe', t)
                const restart = actionText(actions[row.name + ':restart'], 'restart', t)
                return (
                  <div key={row.name} className={css.settingsRow}>
                    <div className={css.settingsRowText}>
                      <div className={css.settingsRowTitle}>{row.name} · {transportLabel[row.transport]}</div>
                      <div className={css.settingsRowDescription}>{row.target}</div>
                      <div className={css.settingsRowDescription}>
                        <span className={css.settingsStatus}><StateDot state={status.dot} />{status.text}</span>
                        {probe !== undefined && <span className={css.settingsStatus}>{probe.text}</span>}
                        {restart !== undefined && <span className={css.settingsStatus}>{restart.text}</span>}
                      </div>
                    </div>
                    <div className={css.settingsRowControl}>
                      <Switch checked={row.enabled} onChange={() => { toggleServer(row.name) }} label={row.name + ' · ' + t('mcp.form.enabled')} disabled={disabled} />
                      <div className={css.settingsRowActions}>
                        <button type="button" className={css.settingsActionButton} disabled={probe?.text === t('mcp.probe.running')} onClick={() => { probeServer(row.name) }}>{t('mcp.test')}</button>
                        <button type="button" className={css.settingsActionButton} disabled={row.status === undefined || restart?.text === t('mcp.restarting')} onClick={() => { restartServer(row.name) }}>{t('mcp.restart')}</button>
                        <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => {
                          const staged = stagedEntry(row.name)
                          if (staged !== undefined) {
                            const hosts = hostOptions.map(option => option.value)
                            open(draftOf(row.name, staged.entry, staged.transport, hosts), row.name)
                          }
                        }}>{t('mcp.edit')}</button>
                        <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { removeServer(row.name) }}>{t('mcp.delete')}</button>
                      </div>
                    </div>
                  </div>
                )
              })}
              {current === undefined && (
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.add')}</div></div>
                  <div className={css.settingsRowControl}>
                    <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { open({ ...EMPTY_DRAFT, host: hostOptions[0]?.value ?? '' }, undefined) }}>{t('mcp.add')}</button>
                  </div>
                </div>
              )}
            </div>
            {current !== undefined && (
              <div className={css.settingsCard}>
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.transport')}</div></div>
                  <div className={css.settingsRowControl}>
                    <SegmentedControl id={headingId + '-transport'} label={t('mcp.form.transport')} value={current.transport} disabled={disabled}
                      options={[{ value: 'stdio', label: transportLabel.stdio }, { value: 'streamable-http', label: transportLabel['streamable-http'] }, { value: 'ssh', label: transportLabel.ssh }]}
                      onChange={(transport) => { setForm({ ...current, transport }) }} />
                  </div>
                </div>
                <div className={css.settingsFields}>{field(current, 'name', t('mcp.form.name'), '')}</div>
                {current.transport === 'ssh' && (
                  <div className={css.settingsRow}>
                    <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.host')}</div><div className={css.settingsRowDescription}>{t('mcp.form.hostHint')}</div></div>
                    <div className={css.settingsRowControl}>
                      <SelectMenu id={headingId + '-host'} label={t('mcp.form.host')} value={current.text.host} options={hostOptions} disabled={disabled} fallback={t('mcp.form.needsHost')}
                        onChange={(host) => { setForm({ ...current, text: { ...current.text, host } }) }} />
                    </div>
                  </div>
                )}
                {current.transport !== 'streamable-http' && field(current, 'command', t('mcp.form.command'), '')}
                {current.transport === 'streamable-http' && field(current, 'url', t('mcp.form.url'), '')}
                {current.transport !== 'streamable-http' && field(current, 'args', t('mcp.form.args'), t('mcp.form.argsHint'), true)}
                {current.transport === 'streamable-http' && field(current, 'headers', t('mcp.form.headers'), t('mcp.form.headersHint'), true)}
                {current.transport === 'stdio' && field(current, 'env', t('mcp.form.env'), t('mcp.form.envHint'), true)}
                {current.transport === 'ssh' && field(current, 'env', t('mcp.form.env'), t('mcp.form.remoteEnvHint'), true)}
                {current.transport === 'stdio' && field(current, 'cwd', t('mcp.form.cwd'), '')}
                {field(current, 'timeout', t('mcp.form.startupTimeout'), '')}
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.toolLoading')}</div></div>
                  <div className={css.settingsRowControl}>
                    <SegmentedControl id={headingId + '-tool-loading'} label={t('mcp.form.toolLoading')} value={current.toolLoading} disabled={disabled}
                      options={[{ value: 'eager', label: t('mcp.form.toolLoading.eager') }, { value: 'on-demand', label: t('mcp.form.toolLoading.on-demand') }]}
                      onChange={(toolLoading) => { setForm({ ...current, toolLoading }) }} />
                  </div>
                </div>
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.enabled')}</div></div>
                  <div className={css.settingsRowControl}><Switch checked={current.enabled} onChange={(enabled) => { setForm({ ...current, enabled }) }} label={t('mcp.form.enabled')} disabled={disabled} /></div>
                </div>
                {formError !== undefined && (
                  <div className={css.settingsRow}><div className={css.settingsRowDescription}>{formError}</div></div>
                )}
                <div className={css.settingsFormActions}>
                  <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { setForm(undefined); setFormError(undefined) }}>{t('mcp.form.cancel')}</button>
                  <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { submit(current) }}>{t('mcp.form.stage')}</button>
                </div>
              </div>
            )}
          </section>
          <div className={css.settingsFormActions}>
            <button type="button" className={css.settingsActionButton} disabled={!state.dirty && !state.failed} onClick={() => { discard(); setForm(undefined) }}>{t('common.discard')}</button>
          </div>
        </SettingsForm>
      )}
    </div>
  )
}
