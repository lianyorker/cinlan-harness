/**
 * The SSH settings section: the host list in two groups (the OpenSSH configuration and the hosts added by hand) with a
 * connection test and a row menu, the add and edit host dialog, and the advanced settings as one staged form that starts
 * folded behind a disclosure while the pinned fingerprints stay visible.
 */

import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  Button, IconChevronDownOutlineRegular, IconChevronUpOutlineRegular, IconEllipsisOutlineRegular, Menu, Modal,
  SegmentedControl, SettingsForm, SettingsValueField, StateDot, Tag, type SettingsFieldState, type SettingsFormLabels,
  type StateDotState,
} from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type { SshHostView, SshManualHost, SshProbeResult } from '@cinlan/clh-cinlan-mcp-ssh/types'
import { LinesField } from './McpSshControls.tsx'
import { manualHostError, type SshProbeState, type SshSettingsInjected } from './mcp-ssh-settings.ts'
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

/**
 * One probe result's status line: its dot and its text.
 * @param probe - the finished probe's result.
 * @param t - the namespace-bound translate.
 * @returns the status the row shows beside its actions.
 */
export function probeStatus(probe: SshProbeResult, t: Translate): { readonly dot: StateDotState; readonly text: string } {
  switch (probe.verdict) {
    case 'reachable': return { dot: 'done', text: t('ssh.probe.reachable') }
    case 'unknown-key': return { dot: 'warning', text: t('ssh.probe.unknown') }
    case 'changed-key': return { dot: 'error', text: t('ssh.probe.changed') }
    default: return { dot: 'error', text: t('ssh.probe.unreachable') }
  }
}

/** The status line of one host: the probe in flight, a failed probe, or the probe result. */
function probeStatusOf(
  probe: SshProbeState | undefined, result: SshProbeResult | undefined, t: Translate,
): { readonly dot: StateDotState; readonly text: string } | undefined {
  if (probe?.state === 'running') return { dot: 'ongoing', text: t('ssh.testing') }
  if (probe?.state === 'failed') return { dot: 'error', text: t('ssh.probe.failed', { message: probe.message }) }
  return result === undefined ? undefined : probeStatus(result, t)
}

/** The add and edit host dialog's text fields. */
interface HostText {
  readonly label: string
  readonly alias: string
  readonly target: string
  readonly identityFile: string
  readonly proxyJump: string
}

/** The dialog's text for one host; an add starts blank. */
function textOf(host: SshManualHost | undefined): HostText {
  return {
    label: host?.label ?? '', alias: host?.alias ?? '', target: host?.target ?? '',
    identityFile: host?.identityFile ?? '', proxyJump: host?.proxyJump ?? '',
  }
}

/** The dialog's text as a manual host, with blank optionals left out. */
function hostOf(text: HostText): SshManualHost {
  return {
    alias: text.alias.trim(), target: text.target.trim(),
    ...text.label.trim() === '' ? {} : { label: text.label.trim() },
    ...text.identityFile.trim() === '' ? {} : { identityFile: text.identityFile.trim() },
    ...text.proxyJump.trim() === '' ? {} : { proxyJump: text.proxyJump.trim() },
  }
}

/** The monospace detail line of one host: target, identity file, and jump host. */
function detailOf(host: SshHostView): string {
  return [host.target, host.identityFile ?? '', host.proxyJump === undefined ? '' : '↳ ' + host.proxyJump].filter(part => part !== '').join(' · ')
}

/**
 * Render the SSH section.
 * @param props - the staged form, the host list, the probes, the actions, and the namespace-bound translate.
 * @returns the section element.
 */
export function SshSettingsCard({
  useSettings, useHosts, useProbes, edit, resetField, save, discard, refreshHosts, probeHost, pinHost, unpinHost,
  addHost, updateHost, removeHost, t,
}: SshSettingsCardProps): ReactNode {
  const state = useSettings(snapshot => snapshot)
  const hosts = useHosts(snapshot => snapshot)
  const probes = useProbes(snapshot => snapshot)
  const headingId = useId()
  const [dialog, setDialog] = useState<{ readonly text: HostText; readonly editing: string | undefined } | undefined>(undefined)
  // `advanced` folds the host dialog's own fields; `showAdvanced` folds the section's advanced settings.
  const [advanced, setAdvanced] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const [writeFailed, setWriteFailed] = useState(false)
  useEffect(() => { refreshHosts() }, [refreshHosts])
  const disabled = !state.writable || state.saving
  const configHosts = hosts.hosts.filter(host => host.source === 'config')
  const manualHosts = hosts.hosts.filter(host => host.source === 'manual')
  const field = (id: string, label: string, hint: string, invalid: string, stateOf: SettingsFieldState, name: string) => (
    <SettingsValueField id={id} label={label} hint={hint} overriddenLabel={t('common.overridden')} resetLabel={t('common.reset')}
      invalidLabel={invalid} numeric disabled={disabled} {...stateOf}
      onEdit={(text) => { edit(name, text) }} onReset={() => { resetField(name) }} />
  )
  const open = (host: SshManualHost | undefined, editing: string | undefined): void => {
    setFormError(undefined)
    setAdvanced(false)
    setDialog({ text: textOf(host), editing })
  }
  const submit = (): void => {
    if (dialog === undefined) return
    const host = hostOf(dialog.text)
    const taken = hosts.hosts.map(entry => entry.alias).filter(alias => alias !== dialog.editing)
    const error = manualHostError(host, taken)
    if (error !== undefined) { setFormError(t(error)); return }
    setFormError(undefined)
    const write = dialog.editing === undefined ? addHost(host) : updateHost(dialog.editing, host)
    void write.then((accepted) => {
      if (accepted) { setDialog(undefined); refreshHosts() } else setWriteFailed(true)
    })
  }
  const input = (key: keyof HostText, label: string, example: string, hint?: string) => (
    <div className={css.settingsModalField}>
      <label className={css.settingsModalLabel} htmlFor={headingId + '-host-' + key}>{label}</label>
      <input id={headingId + '-host-' + key} className={css.settingsInput} aria-label={label} placeholder={example} value={dialog?.text[key] ?? ''}
        data-modal-autofocus={key === 'target' ? true : undefined} disabled={!state.writable}
        onChange={(event) => { if (dialog !== undefined) setDialog({ ...dialog, text: { ...dialog.text, [key]: event.target.value } }) }} />
      {hint !== undefined && <div className={css.settingsRowDescription}>{hint}</div>}
    </div>
  )
  const row = (host: SshHostView): ReactNode => {
    const probe = probes[host.alias]
    const pinned = hosts.pins[host.alias] !== undefined
    const result = probe?.state === 'done' ? probe.result : undefined
    const status = probeStatusOf(probe, result, t)
    const trustable = result?.verdict === 'unknown-key' && result.fingerprint !== undefined && !pinned
    return (
      <div key={host.alias} className={css.settingsRow} data-host={host.alias}>
        <div className={css.settingsRowText}>
          <div className={css.settingsRowTitle}>
            {host.label ?? host.alias}
            {host.label !== undefined && <span className={css.settingsAlias}>{host.alias}</span>}
            {pinned && <Tag tone="neutral">{t('ssh.trusted')}</Tag>}
          </div>
          <div className={css.settingsMono}>{detailOf(host)}</div>
          {result?.fingerprint !== undefined && (
            <div className={css.settingsRowDescription}>
              {t('ssh.fingerprint', { fingerprint: result.fingerprint })}
              {trustable && <button type="button" className={css.settingsLinkButton} disabled={!state.writable}
                onClick={() => { if (result.fingerprint !== undefined) void pinHost(host.alias, result.fingerprint).then(setWriteFailed) }}>{t('ssh.trust')}</button>}
            </div>
          )}
          {result?.output !== undefined && result.verdict === 'unreachable' && <div className={css.settingsRowDescription}>{result.output}</div>}
        </div>
        <div className={css.settingsRowControl}>
          {status !== undefined && <span className={css.settingsStatus}><StateDot state={status.dot} />{status.text}</span>}
          <button type="button" className={css.settingsTextButton} disabled={probe?.state === 'running'} onClick={() => { probeHost(host.alias) }}>{t('ssh.test')}</button>
          <HostMenu host={host} pinned={pinned} trustable={trustable} disabled={disabled} t={t}
            onTrust={() => { if (result?.fingerprint !== undefined) void pinHost(host.alias, result.fingerprint).then(setWriteFailed) }}
            onUnpin={() => { void unpinHost(host.alias).then(setWriteFailed) }}
            onEdit={() => { open(host, host.alias) }}
            onRemove={() => {
              void removeHost(host.alias).then((accepted) => { if (accepted) refreshHosts(); else setWriteFailed(true) })
            }} />
        </div>
      </div>
    )
  }
  return (
    <div className={css.settingsSection}>
      <div className={css.settingsHeader}>
        <h2 className={css.settingsPageTitle}>{t('ssh.title')}</h2>
        <div className={css.settingsRowActions}>
          <button type="button" className={css.settingsActionButton} disabled={hosts.loading} onClick={refreshHosts}>{t('ssh.refresh')}</button>
          <button type="button" className={css.settingsActionButton} disabled={!state.writable} onClick={() => { open(undefined, undefined) }}>+ {t('ssh.addTitle')}</button>
        </div>
      </div>
      <p className={css.settingsIntro}>{t('ssh.intro')}</p>
      {state.available && (
        <SettingsForm labels={formLabels(t)} state={state} onSave={save} onDiscard={discard}>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-hosts'}>
            <h3 className={css.settingsHeading} id={headingId + '-hosts'}>{t('ssh.count', { count: hosts.hosts.length })}</h3>
            <div className={css.settingsCard}>
              {hosts.loading && hosts.hosts.length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.loading')}</div></div>}
              {hosts.failed && (
                <div className={css.settingsRow}>
                  <div className={css.settingsRowText}><div className={css.settingsRowDescription}>{t('ssh.failed')}</div></div>
                  <div className={css.settingsRowControl}><button type="button" className={css.settingsActionButton} onClick={refreshHosts}>{t('ssh.retry')}</button></div>
                </div>
              )}
              {!hosts.loading && !hosts.failed && hosts.hosts.length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.empty')}</div></div>}
              {configHosts.length > 0 && (
                <>
                  <div className={css.settingsGroupHeader}>{t('ssh.fromConfig')} · {configHosts.length}</div>
                  {configHosts.map(row)}
                </>
              )}
              {manualHosts.length > 0 && (
                <>
                  <div className={css.settingsGroupHeader}>{t('ssh.fromManual')} · {manualHosts.length}</div>
                  {manualHosts.map(row)}
                </>
              )}
              {writeFailed && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('ssh.writeFailed')}</div></div>}
            </div>
          </section>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-advanced'}>
            <h3 className={css.settingsHeading} id={headingId + '-advanced'}>{t('ssh.advancedTitle')}</h3>
            <button type="button" className={css.settingsDisclosure} aria-expanded={showAdvanced}
              aria-controls={headingId + '-advanced-panel'} onClick={() => { setShowAdvanced(!showAdvanced) }}>
              {showAdvanced ? t('ssh.advanced.hide') : t('ssh.advanced.show')}
              {showAdvanced ? <IconChevronUpOutlineRegular size={12} /> : <IconChevronDownOutlineRegular size={12} />}
            </button>
            {/* The fields stay mounted while folded, so a staged draft survives a fold. */}
            <div className={css.settingsCard} id={headingId + '-advanced-panel'} hidden={!showAdvanced}>
              <div className={css.settingsRowStack}>
                <div className={css.settingsFields}>
                  {field(headingId + '-timeout', t('ssh.connectTimeout'), t('ssh.connectTimeoutHint'), t('common.invalidNumber'), state.connectTimeoutSec, 'connectTimeoutSec')}
                  {field(headingId + '-keepalive', t('ssh.keepalive'), t('ssh.keepaliveHint'), t('common.invalidNumber'), state.keepaliveSec, 'keepaliveSec')}
                </div>
              </div>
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
              <div className={css.settingsRowStack}>
                <div className={css.settingsRowText}>
                  <div className={css.settingsRowTitle}>{t('ssh.extraOptions')}</div>
                  <div className={css.settingsRowDescription}>{state.extraSshOptions.invalid ? t('ssh.invalidOption') : t('ssh.extraOptionsHint')}</div>
                </div>
                <LinesField id={headingId + '-extra-options'} label={t('ssh.extraOptions')} value={state.extraSshOptions.text} placeholder={t('ssh.extraOptionsExample')} disabled={disabled}
                  onChange={(text) => { edit('extraSshOptions', text) }} />
              </div>
            </div>
          </section>
          {Object.keys(hosts.pins).length > 0 && (
            <section className={css.settingsGroup} aria-labelledby={headingId + '-pins'}>
              <h3 className={css.settingsHeading} id={headingId + '-pins'}>{t('ssh.pinsTitle')}</h3>
              <div className={css.settingsCard}>
                {Object.entries(hosts.pins).map(([pinned, fingerprint]) => (
                  <div key={pinned} className={css.settingsRow}>
                    <div className={css.settingsRowText}>
                      <div className={css.settingsRowTitle}>{pinned}</div>
                      <div className={css.settingsMono}>{fingerprint}</div>
                    </div>
                    <div className={css.settingsRowControl}>
                      <button type="button" className={css.settingsTextButton} disabled={!state.writable} onClick={() => { void unpinHost(pinned).then(setWriteFailed) }}>{t('ssh.unpin')}</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </SettingsForm>
      )}
      <Modal open={dialog !== undefined} onClose={() => { setDialog(undefined) }} title={dialog?.editing === undefined ? t('ssh.form.titleAdd') : t('ssh.form.titleEdit')}
        closeLabel={t('common.cancel')}
        {...dialog?.editing === undefined ? { description: t('ssh.form.intro') } : {}}
        footer={(
          <div className={css.settingsModalFooter}>
            <button type="button" className={css.settingsActionButton} onClick={() => { setDialog(undefined) }}>{t('common.cancel')}</button>
            <Button variant="primary" size="sm" data-modal-autofocus disabled={!state.writable || dialog?.text.alias.trim() === '' || dialog?.text.target.trim() === ''} onClick={submit}>
              {dialog?.editing === undefined ? t('ssh.form.add') : t('ssh.form.apply')}
            </Button>
          </div>
        )}>
        <div className={css.settingsModalFields}>
          {input('label', t('ssh.form.label'), t('ssh.form.labelExample'))}
          {input('alias', t('ssh.form.alias'), t('ssh.form.aliasExample'))}
          {input('target', t('ssh.form.target'), t('ssh.form.targetExample'))}
        </div>
        <button type="button" className={css.settingsDisclosure} aria-expanded={advanced} onClick={() => { setAdvanced(!advanced) }}>{t('ssh.form.advanced')} <IconChevronDownOutlineRegular size={12} /></button>
        {advanced && (
          <div className={css.settingsModalFields}>
            {input('identityFile', t('ssh.form.identityFile'), t('ssh.form.identityExample'), t('ssh.form.identityFileHint'))}
            {input('proxyJump', t('ssh.form.proxyJump'), t('ssh.form.jumpExample'), t('ssh.form.proxyJumpHint'))}
          </div>
        )}
        {formError !== undefined && <div className={css.settingsNotice} role="alert">{formError}</div>}
      </Modal>
    </div>
  )
}

/** The row menu: trust actions, edit, and remove, each present only when it applies. */
function HostMenu({ host, pinned, trustable, disabled, t, onTrust, onUnpin, onEdit, onRemove }: {
  host: SshHostView
  pinned: boolean
  /** Whether a probe offered a fingerprint this host can trust. */
  trustable: boolean
  disabled: boolean
  t: Translate
  onTrust: () => void
  onUnpin: () => void
  onEdit: () => void
  onRemove: () => void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const manual = host.source === 'manual'
  const items = [
    ...!pinned ? [{ id: 'trust', label: t('ssh.trust'), disabled: !trustable }] : [],
    ...pinned ? [{ id: 'unpin', label: t('ssh.unpin') }] : [],
    ...manual ? [{ id: 'edit', label: t('ssh.edit') }] : [],
    ...manual ? [{ id: 'remove', label: t('ssh.remove'), danger: true }] : [],
  ]
  if (items.length === 0) return <span className={css.settingsRowSpacer} />
  return (
    <Menu open={open} align="end" portal onClose={() => { setOpen(false) }} items={items}
      onSelect={(id) => {
        setOpen(false)
        if (id === 'trust') onTrust()
        else if (id === 'unpin') onUnpin()
        else if (id === 'edit') onEdit()
        else onRemove()
      }}
      anchor={<button type="button" className={css.settingsIconMore} aria-haspopup="menu" aria-label={t('ssh.menu')} disabled={disabled}
        onClick={() => { setOpen(!open) }}><IconEllipsisOutlineRegular size={14} /></button>} />
  )
}
