/**
 * The MCP settings section: the server list with live status, test, and restart (immediate actions), and the
 * add, edit, delete, and enable edits a save writes as one configuration change. The add and edit form is local
 * state until it is staged.
 */

import { useId, useState, type ReactNode } from 'react'
import { Button, Modal, SegmentedControl, SettingsForm, StateDot, Switch, Tag, type StateDotState } from '@cinlan/clh-client-ui-primitives/client'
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
import { ServerMenu } from './McpSshControls.tsx'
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

/** One server action's outcome beside the status, when it has one. */
function ServerAction({ action }: { readonly action: { readonly failed: boolean; readonly text: string } | undefined }): ReactNode {
  return action === undefined ? null : <span className={css.settingsStatus}>{action.text}</span>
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
  const probeRunning = (name: string): boolean => actions[name + ':probe']?.state === 'running'
  const restartRunning = (name: string): boolean => actions[name + ':restart']?.state === 'running'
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
  const field = (state: FormState, key: keyof FormText, label: string, hint: string, example: string, lines = false) => (
    <div className={css.settingsRowStack}>
      <div className={css.settingsRowText}>
        <div className={css.settingsRowTitle}>{label}</div>
        {hint !== '' && <div className={css.settingsRowDescription}>{hint}</div>}
      </div>
      {lines
        ? <LinesField id={headingId + '-form-' + key} label={label} value={state.text[key]} placeholder={example} disabled={disabled} onChange={(value) => { edit(state, key, value) }} />
        : <input id={headingId + '-form-' + key} className={css.settingsInput} aria-label={label} placeholder={example} value={state.text[key]} disabled={disabled} onChange={(event) => { edit(state, key, event.target.value) }} />}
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
              {servers.rows.map(row => (
                <div key={row.name} className={css.settingsRow}>
                  <div className={css.settingsRowText}>
                    <div className={css.settingsRowTitle}>{row.name}<Tag tone="quiet">{transportLabel[row.transport]}</Tag></div>
                    <div className={css.settingsMono}>{row.target}</div>
                    <div className={css.settingsRowDescription}>
                      <span className={css.settingsStatus}><StateDot state={statusLine(row, t).dot} />{statusLine(row, t).text}</span>
                      <ServerAction action={actionText(actions[row.name + ':probe'], 'probe', t)} />
                      <ServerAction action={actionText(actions[row.name + ':restart'], 'restart', t)} />
                    </div>
                  </div>
                  <div className={css.settingsRowControl}>
                    <Switch checked={row.enabled} onChange={() => { toggleServer(row.name) }} label={row.name + ' · ' + t('mcp.form.enabled')} disabled={disabled} />
                    <button type="button" className={css.settingsTextButton} disabled={probeRunning(row.name)} onClick={() => { probeServer(row.name) }}>{t('mcp.test')}</button>
                    <ServerMenu disabled={disabled} restarting={restartRunning(row.name)}
                      labels={{ menu: t('mcp.menu'), restart: t('mcp.restart'), edit: t('mcp.edit'), remove: t('mcp.delete') }}
                      onRestart={() => { restartServer(row.name) }}
                      onEdit={() => {
                        const staged = stagedEntry(row.name)
                        if (staged !== undefined) {
                          open(draftOf(row.name, staged.entry, staged.transport, hostOptions.map(option => option.value)), row.name)
                        }
                      }}
                      onRemove={() => { removeServer(row.name) }} />
                  </div>
                </div>
              ))}
              {current === undefined && (
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.add')}</div></div>
                  <div className={css.settingsRowControl}>
                    <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { open({ ...EMPTY_DRAFT, host: hostOptions[0]?.value ?? '' }, undefined) }}>{t('mcp.add')}</button>
                  </div>
                </div>
              )}
            </div>
            <Modal open={current !== undefined} onClose={() => { setForm(undefined); setFormError(undefined) }}
              title={current?.editing === undefined ? t('mcp.form.titleAdd') : t('mcp.form.titleEdit')} description={t('mcp.form.intro')}
              closeLabel={t('common.cancel')}
              {...css.settingsModalScroll === undefined ? {} : { contentClassName: css.settingsModalScroll }}
              footer={(
                <div className={css.settingsModalFooter}>
                  <button type="button" className={css.settingsActionButton} onClick={() => { setForm(undefined); setFormError(undefined) }}>{t('mcp.form.cancel')}</button>
                  <Button variant="primary" size="sm" disabled={disabled} onClick={() => { if (current !== undefined) submit(current) }}>{t('mcp.form.stage')}</Button>
                </div>
              )}>
              {current !== undefined && (
                <div className={css.settingsModalBody}>
                  <div className={css.settingsRow}>
                    <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.transport')}</div></div>
                    <div className={css.settingsRowControl}>
                      <SegmentedControl id={headingId + '-transport'} label={t('mcp.form.transport')} value={current.transport} disabled={disabled}
                        options={[{ value: 'stdio', label: transportLabel.stdio }, { value: 'streamable-http', label: transportLabel['streamable-http'] }, { value: 'ssh', label: transportLabel.ssh }]}
                        onChange={(transport) => { setForm({ ...current, transport }) }} />
                    </div>
                  </div>
                  <div className={css.settingsFields}>{field(current, 'name', t('mcp.form.name'), '', t('mcp.form.nameExample'))}</div>
                  {current.transport === 'ssh' && (
                    <div className={css.settingsRow}>
                      <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t('mcp.form.host')}</div><div className={css.settingsRowDescription}>{t('mcp.form.hostHint')}</div></div>
                      <div className={css.settingsRowControl}>
                        <SelectMenu id={headingId + '-host'} label={t('mcp.form.host')} value={current.text.host} options={hostOptions} disabled={disabled} fallback={t('mcp.form.needsHost')}
                          onChange={(host) => { setForm({ ...current, text: { ...current.text, host } }) }} />
                      </div>
                    </div>
                  )}
                  {current.transport !== 'streamable-http' && field(current, 'command', t('mcp.form.command'), '', t('mcp.form.commandExample'))}
                  {current.transport === 'streamable-http' && field(current, 'url', t('mcp.form.url'), '', t('mcp.form.urlExample'))}
                  {current.transport !== 'streamable-http' && field(current, 'args', t('mcp.form.args'), t('mcp.form.argsHint'), t('mcp.form.argsExample'), true)}
                  {current.transport === 'streamable-http' && field(current, 'headers', t('mcp.form.headers'), t('mcp.form.headersHint'), t('mcp.form.headersExample'), true)}
                  {current.transport === 'stdio' && field(current, 'env', t('mcp.form.env'), t('mcp.form.envHint'), t('mcp.form.envExample'), true)}
                  {current.transport === 'ssh' && field(current, 'env', t('mcp.form.env'), t('mcp.form.remoteEnvHint'), t('mcp.form.envExample'), true)}
                  {current.transport === 'stdio' && field(current, 'cwd', t('mcp.form.cwd'), '', t('mcp.form.cwdExample'))}
                  {field(current, 'timeout', t('mcp.form.startupTimeout'), '', t('mcp.form.timeoutExample'))}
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
                </div>
              )}
            </Modal>
          </section>
          <div className={css.settingsFormActions}>
            <button type="button" className={css.settingsActionButton} disabled={!state.dirty && !state.failed} onClick={() => { discard(); setForm(undefined) }}>{t('common.discard')}</button>
          </div>
        </SettingsForm>
      )}
    </div>
  )
}
