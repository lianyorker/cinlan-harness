/**
 * The SSH settings section: the host list with its connection tests and fingerprint pins (immediate actions), the
 * connection settings and the key policies (one staged form with Save and Discard).
 */

import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  SegmentedControl, SettingsForm, SettingsValueField, StateDot,
  type SettingsFieldState, type SettingsFormLabels, type StateDotState,
} from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type { SshHostView, SshProbeResult } from '@cinlan/clh-cinlan-mcp-ssh/types'
import { LinesField, SelectMenu } from './McpSshControls.tsx'
import { manualHostError, type SshSettingsInjected } from './mcp-ssh-settings.ts'
import { NS } from './locales.ts'
import css from './McpSsh.module.css'

type Translate = PropsLocale<typeof NS>['t']

/** Full props of the SSH settings section. */
export type SshSettingsCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<typeof NS>
  & InjectFace<SshSettingsInjected>

/** The form frame's copy. */
export function formLabels(t: Translate): SettingsFormLabels {
  return {
    unavailable: t('common.unavailable'), readOnly: t('common.readOnly'), saveFailed: t('common.saveFailed'),
    save: t('common.save'), saving: t('common.saving'),
  }
}

/** One probe's status line: its dot and its text. */
export function probeStatus(
  probe: SshProbeResult | undefined, pinned: boolean, t: Translate,
): { readonly dot: StateDotState; readonly text: string } {
  if (pinned) return { dot: 'done', text: t('ssh.pinned') }
  if (probe === undefined) return { dot: 'idle', text: t('ssh.unpinned') }
  switch (probe.verdict) {
    case 'reachable': return { dot: 'done', text: t('ssh.probe.reachable') }
    case 'unknown-key': return { dot: 'warning', text: t('ssh.probe.unknown') }
    case 'changed-key': return { dot: 'error', text: t('ssh.probe.changed') }
    default: return { dot: 'error', text: t('ssh.probe.unreachable') }
  }
}

/**
 * Render the SSH section.
 * @param props - the staged form, the host list, the probes, the actions, and the namespace-bound translate.
 * @returns the section element.
 */
export function SshSettingsCard({
  useSettings, useHosts, useProbes, edit, resetField, save, discard, refreshHosts, probeHost, pinHost, unpinHost, addHost, removeHost, t,
}: SshSettingsCardProps): ReactNode {
  const state = useSettings(snapshot => snapshot)
  const hosts = useHosts(snapshot => snapshot)
  const probes = useProbes(snapshot => snapshot)
  const headingId = useId()
  const [alias, setAlias] = useState('')
  const [target, setTarget] = useState('')
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const [writeFailed, setWriteFailed] = useState(false)
  useEffect(() => { refreshHosts() }, [refreshHosts])
  const disabled = !state.writable || state.saving
  const hostOptions = hosts.hosts.map(host => ({ value: host.alias, label: host.alias + (host.target === host.alias ? '' : ' · ' + host.target) }))
  const stagedDefault = state.defaultHost.text
  const defaultOptions = [{ value: '', label: t('ssh.noDefault') }, ...hostOptions]
  const field = (id: string, label: string, hint: string, invalid: string, stateOf: SettingsFieldState, name: string, numeric: boolean) => (
    <SettingsValueField id={id} label={label} hint={hint} overriddenLabel={t('common.overridden')} resetLabel={t('common.reset')}
      invalidLabel={invalid} numeric={numeric} disabled={disabled} {...stateOf}
      onEdit={(text) => { edit(name, text) }} onReset={() => { resetField(name) }} />
  )
  const submitHost = (): void => {
    const error = manualHostError(alias.trim(), target.trim(), hosts.hosts.map(host => host.alias))
    if (error !== undefined) { setFormError(t(error)); return }
    setFormError(undefined)
    void addHost(alias.trim(), target.trim()).then((accepted) => {
      if (accepted) { setAlias(''); setTarget('') } else setWriteFailed(true)
    })
  }
  const row = (host: SshHostView): ReactNode => {
    const probe = probes[host.alias]
    const pin = hosts.pins[host.alias]
    const status = probe?.state === 'running'
      ? { dot: 'ongoing' as const, text: t('ssh.testing') }
      : probe?.state === 'failed'
        ? { dot: 'error' as const, text: t('ssh.probe.failed', { message: probe.message }) }
        : probeStatus(probe?.state === 'done' ? probe.result : undefined, pin !== undefined, t)
    const fingerprint = probe?.state === 'done' ? probe.result.fingerprint : undefined
    return (
      <div key={host.alias} className={css.settingsRow}>
        <div className={css.settingsRowText}>
          <div className={css.settingsRowTitle}>{host.alias}{host.source === 'manual' ? ' · ' + t('ssh.manual') : ''}</div>
          <div className={css.settingsRowDescription}>{host.target}{host.proxyJump === undefined ? '' : ' · ' + t('ssh.via', { host: host.proxyJump })}</div>
          {fingerprint !== undefined && <div className={css.settingsRowDescription}>{t('ssh.fingerprint', { fingerprint })}</div>}
          {probe?.state === 'done' && probe.result.output !== undefined && <div className={css.settingsRowDescription}>{probe.result.output}</div>}
        </div>
        <div className={css.settingsRowControl}>
          <span className={css.settingsStatus}><StateDot state={status.dot} />{status.text}</span>
          <div className={css.settingsRowActions}>
            <button type="button" className={css.settingsActionButton} disabled={probe?.state === 'running'} onClick={() => { probeHost(host.alias) }}>{t('ssh.test')}</button>
            {pin === undefined
              ? <button type="button" className={css.settingsActionButton} disabled={fingerprint === undefined} onClick={() => { if (fingerprint !== undefined) void pinHost(host.alias, fingerprint).then(setWriteFailed) }}>{t('ssh.pin')}</button>
              : <button type="button" className={css.settingsActionButton} onClick={() => { void unpinHost(host.alias).then(setWriteFailed) }}>{t('ssh.unpin')}</button>}
            {host.source === 'manual' && <button type="button" className={css.settingsActionButton} onClick={() => { void removeHost(host.alias).then(setWriteFailed) }}>{t('ssh.remove')}</button>}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className={css.settingsSection}>
      <h2 className={css.settingsPageTitle}>{t('ssh.title')}</h2>
      {state.available && (
        <SettingsForm labels={formLabels(t)} state={state} onSave={save} onDiscard={discard}>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-hosts'}>
            <h3 className={css.settingsHeading} id={headingId + '-hosts'}>{t('ssh.hostsTitle')}</h3>
            <div className={css.settingsCard}>
              <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.hostsHint')}</div></div>
              {hosts.loading && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.loading')}</div></div>}
              {hosts.failed && (
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowDescription}>{t('ssh.failed')}</div></div>
                  <div className={css.settingsRowControl}><button type="button" className={css.settingsActionButton} onClick={refreshHosts}>{t('ssh.retry')}</button></div>
                </div>
              )}
              {!hosts.loading && !hosts.failed && hosts.hosts.length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.empty')}</div></div>}
              {hosts.hosts.map(row)}
              <div className={css.settingsRowStack}>
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}>
                    <div className={css.settingsRowTitle}>{t('ssh.addTitle')}</div>
                    <div className={css.settingsRowDescription}>{t('ssh.invalidTarget')}</div>
                  </div>
                </div>
                <div className={css.settingsFields}>
                  <input className={css.settingsInput} aria-label={t('ssh.aliasLabel')} placeholder={t('ssh.aliasLabel')} value={alias} disabled={!state.writable} onChange={(event) => { setAlias(event.target.value) }} />
                  <input className={css.settingsInput} aria-label={t('ssh.targetLabel')} placeholder={t('ssh.targetLabel')} value={target} disabled={!state.writable} onChange={(event) => { setTarget(event.target.value) }} />
                </div>
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}>
                    {formError !== undefined && <div className={css.settingsRowDescription}>{formError}</div>}
                  </div>
                  <div className={css.settingsRowControl}>
                    <button type="button" className={css.settingsActionButton} disabled={!state.writable || alias.trim() === '' || target.trim() === ''} onClick={submitHost}>{t('ssh.add')}</button>
                  </div>
                </div>
              </div>
              {writeFailed && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.writeFailed')}</div></div>}
            </div>
          </section>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-connection'}>
            <h3 className={css.settingsHeading} id={headingId + '-connection'}>{t('ssh.connectionTitle')}</h3>
            <div className={css.settingsCard}>
              <div className={css.settingsRowStack}>
                <div className={css.settingsFields}>
                  {field(headingId + '-timeout', t('ssh.connectTimeout'), t('ssh.connectTimeoutHint'), t('common.invalidNumber'), state.connectTimeoutSec, 'connectTimeoutSec', true)}
                  {field(headingId + '-keepalive', t('ssh.keepalive'), t('ssh.keepaliveHint'), t('common.invalidNumber'), state.keepaliveSec, 'keepaliveSec', true)}
                </div>
              </div>
              <div className={css.settingsRow}>
                <div className={css.settingsRowText}>
                  <div className={css.settingsRowTitle}>{t('ssh.defaultHost')}</div>
                  <div className={css.settingsRowDescription}>{t('ssh.defaultHostHint')}</div>
                </div>
                <div className={css.settingsRowControl}>
                  <SelectMenu id={headingId + '-default-host'} label={t('ssh.defaultHost')} value={stagedDefault} options={defaultOptions} disabled={disabled}
                    onChange={(next) => { edit('defaultHost', next) }} fallback={t('ssh.noDefault')} />
                </div>
              </div>
              <div className={css.settingsRowStack}>
                <div className={css.settingsRowText}>
                  <div className={css.settingsRowTitle}>{t('ssh.extraOptions')}</div>
                  <div className={css.settingsRowDescription}>{state.extraSshOptions.invalid ? t('ssh.invalidOption') : t('ssh.extraOptionsHint')}</div>
                </div>
                <LinesField id={headingId + '-extra-options'} label={t('ssh.extraOptions')} value={state.extraSshOptions.text} placeholder={t('ssh.extraOptionsHint')} disabled={disabled}
                  onChange={(text) => { edit('extraSshOptions', text) }} />
              </div>
            </div>
          </section>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-security'}>
            <h3 className={css.settingsHeading} id={headingId + '-security'}>{t('ssh.securityTitle')}</h3>
            <div className={css.settingsCard}>
              <div className={css.settingsRow}>
                <div className={css.settingsRowText}>
                  <div className={css.settingsRowTitle}>{t('ssh.unknownKeyPolicy')}</div>
                  <div className={css.settingsRowDescription}>{state.unknownKeyPolicy.text === 'pin' ? t('ssh.policyHint.pin') : t('ssh.policyHint.confirm')}</div>
                </div>
                <div className={css.settingsRowControl}>
                  <SegmentedControl id={headingId + '-unknown-key'} label={t('ssh.unknownKeyPolicy')} value={state.unknownKeyPolicy.text} disabled={disabled}
                    options={[{ value: 'confirm', label: t('ssh.policy.confirm') }, { value: 'pin', label: t('ssh.policy.pin') }]}
                    onChange={(next) => { edit('unknownKeyPolicy', next) }} />
                </div>
              </div>
              <div className={css.settingsRow}>
                <div className={css.settingsRowText}>
                  <div className={css.settingsRowTitle}>{t('ssh.changedKeyPolicy')}</div>
                  <div className={css.settingsRowDescription}>{t('ssh.rejectHint')}</div>
                </div>
                <div className={css.settingsRowControl}><span className={css.settingsStatus}>{t('ssh.policy.reject')}</span></div>
              </div>
            </div>
            <h3 className={css.settingsHeading}>{t('ssh.pinsTitle')}</h3>
            <div className={css.settingsCard}>
              {Object.keys(hosts.pins).length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.noPins')}</div></div>}
              {Object.entries(hosts.pins).map(([pinned, fingerprint]) => (
                <div key={pinned} className={css.settingsRow}>
                  <div className={css.settingsRowText}>
                    <div className={css.settingsRowTitle}>{pinned}</div>
                    <div className={css.settingsRowDescription}>{fingerprint}</div>
                  </div>
                  <div className={css.settingsRowControl}>
                    <button type="button" className={css.settingsActionButton} disabled={!state.writable} onClick={() => { void unpinHost(pinned).then(setWriteFailed) }}>{t('ssh.clearPin')}</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className={css.settingsFormActions}>
            <button type="button" className={css.settingsActionButton} disabled={!state.dirty && !state.failed} onClick={discard}>{t('common.discard')}</button>
          </div>
        </SettingsForm>
      )}
    </div>
  )
}
