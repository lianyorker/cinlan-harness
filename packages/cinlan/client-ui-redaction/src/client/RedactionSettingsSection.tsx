/**
 * The Redaction settings page. The status card reads whether redaction is on,
 * the rule version, and the last seven days; the cards below it switch the
 * master switches and the categories the moment they are toggled, and save the
 * keyword, rule, and exception lists on Enter or when a field loses focus.
 * Every write carries the revision the page last read: a write another page
 * moved past is refused, the page says so, and it reads the settings again.
 */

import { useCallback, useState, type ReactNode } from 'react'
import type { RedactionAction, RedactionCustomRule, RedactionDescribe, RedactionSettingChange } from '@cinlan/clh-cinlan-redaction/types'
// Type-only: the global `useRemoteAccess` seat the page gates its writes with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Button, Menu } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import { Card } from './Card.tsx'
import { PreviewCard } from './PreviewCard.tsx'
import { RuleListEditor, StringListEditor, SwitchRow } from './editors.tsx'
import {
  ACTION_KIND_GROUPS, ACTION_LABEL, ACTIONS, kindLabel, PENETRATION_TEST_KINDS, PERSONAL_KINDS, RedactionCallError, SHOWN_FINGERPRINT,
  type RedactionFailure, type RedactionSettingsInjected,
} from './definition.ts'
import type { CinlanRedactionKey, NS } from './locales.ts'
import { messageOf, useRead } from './useRead.ts'
import css from './Redaction.module.css'

/** Full props of the Redaction settings page body. */
export type RedactionSettingsSectionProps = PropsRuntime<'settings.section'>
  & InjectFace<RedactionSettingsInjected>
  & PropsLocale<typeof NS>

/** What the page says about the last write. */
type SaveNotice =
  | { readonly kind: 'saved' }
  | { readonly kind: 'error'; readonly failure: RedactionFailure; readonly message: string }

/** Dictionary key of each kind switch's label. */
const KIND_LABEL = {
  EMAIL: 'kind.EMAIL', PHONE: 'kind.PHONE', ID_CARD: 'kind.ID_CARD', BANK_CARD: 'kind.BANK_CARD',
  ssn: 'kind.ssn', passport: 'kind.passport', iban: 'kind.iban', birthday: 'kind.birthday', mac: 'kind.mac', serial: 'kind.serial',
  home: 'kind.home', userhost: 'kind.userhost', ip: 'kind.ip', bucket: 'kind.bucket',
} as const satisfies Record<(typeof PERSONAL_KINDS)[number], CinlanRedactionKey>

/** The message key of each refusal. */
const FAILURE_KEY: Readonly<Record<RedactionFailure, CinlanRedactionKey>> = {
  invalid: 'save.invalid', conflict: 'save.conflict', unavailable: 'save.readonly', failed: 'save.failed',
}

/**
 * Render the action chooser of one kind.
 * @param props.kind - the placeholder kind name the chooser edits.
 * @param props.value - the action stored for the kind.
 * @param props.disabled - whether the chooser takes no gesture.
 * @param props.onSelect - receives the chosen action.
 * @param props.t - the namespace-bound `t` seat.
 * @returns the chooser.
 */
function ActionPicker({ kind, value, disabled, onSelect, t }: {
  readonly kind: string
  readonly value: RedactionAction
  readonly disabled: boolean
  readonly onSelect: (action: RedactionAction) => void
  readonly t: RedactionSettingsSectionProps['t']
}): ReactNode {
  const [open, setOpen] = useState(false)
  return (
    <Menu
      open={open}
      anchor={(
        <Button
          variant="outline"
          size="sm"
          aria-label={t('actions.of', { kind })}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => { setOpen(!open) }}
        >
          {t(ACTION_LABEL[value])}
        </Button>
      )}
      items={ACTIONS.map(action => ({ id: action, label: t(ACTION_LABEL[action]) }))}
      selectedId={value}
      onSelect={(id) => {
        setOpen(false)
        onSelect(id as RedactionAction)
      }}
      onClose={() => { setOpen(false) }}
    />
  )
}

/**
 * Render the Redaction settings page.
 * @param props - the Remote calls, the access seat, and the namespace-bound `t` seat.
 * @returns the page body.
 */
export function RedactionSettingsSection({
  describe, update, preview, useRemoteAccess, t,
}: RedactionSettingsSectionProps): ReactNode {
  const canUpdate = useRemoteAccess('redaction/update')
  const [generation, setGeneration] = useState(0)
  const read = useRead(describe, generation)
  // The settings the last accepted write answered; the page shows them until it reads again.
  const [applied, setApplied] = useState<{ readonly settings: RedactionDescribe['settings']; readonly revision: number; readonly fingerprint: string } | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<SaveNotice | undefined>(undefined)
  const loadAgain = useCallback((): void => {
    setApplied(undefined)
    setGeneration((token) => { return token + 1 })
  }, [])
  const settings = applied?.settings ?? read.value?.settings
  const commit = (changes: readonly RedactionSettingChange[]): void => {
    const revision = applied?.revision ?? read.value?.revision
    if (revision === undefined || saving) return
    setSaving(true)
    setNotice(undefined)
    void update(changes, revision).then(
      (result) => {
        setSaving(false)
        setApplied({ settings: result.settings, revision: result.revision, fingerprint: result.fingerprint })
        setNotice({ kind: 'saved' })
      },
      (error: unknown) => {
        const failure = error instanceof RedactionCallError ? error.failure : 'failed'
        setSaving(false)
        setNotice({ kind: 'error', failure, message: messageOf(error) })
        if (failure === 'conflict') loadAgain()
      },
    )
  }
  // Redaction acts while a master switch is on or a keyword or custom rule is named, whatever a single request found.
  const enabled = settings !== undefined
    && (settings.secrets || settings.personal || settings.words.length > 0 || settings.rules.length > 0)
  const summary = read.value?.summary ?? []
  const total = (field: 'requests' | 'replaced' | 'warned' | 'blocked'): number =>
    summary.reduce((sum, day) => sum + day[field], 0)
  const disabled = !canUpdate || saving
  const fingerprint = (applied?.fingerprint ?? read.value?.fingerprint ?? '').slice(0, SHOWN_FINGERPRINT)
  const actionOf = (kind: string): RedactionAction => settings?.actions[kind] ?? 'redact'
  const actionChange = (kind: string, action: RedactionAction): RedactionSettingChange[] =>
    [{ path: ['actions'], value: { ...settings?.actions, [kind]: action } }]
  const customKinds = [...new Set((settings?.rules ?? []).map(rule => rule.kind))]
  const saveRules = (rules: readonly RedactionCustomRule[]): void => {
    commit([{ path: ['rules'], value: rules.map(rule => ({ ...rule })) }])
  }

  return (
    <div className={css.page}>
      <h2 className={css.pageTitle}>{t('settings.title')}</h2>
      {read.phase === 'error' && (
        <p className={css.error} role="alert">{t('load.failed', { message: read.error ?? '' })}</p>
      )}
      {read.phase !== 'error' && settings === undefined && <p className={css.hint}>{t('load.loading')}</p>}
      {settings !== undefined && read.value !== undefined && (
        <>
          <Card title={t('status.title')}>
            <ul className={css.facts} aria-label={t('status.title')}>
              <li>{enabled ? t('status.on') : t('status.off')}</li>
              <li>{t('status.fingerprint', { version: fingerprint })}</li>
              <li>{read.value.placeholderKeyReady ? t('status.keyReady') : t('status.keyMissing')}</li>
              <li>
                {t('status.sevenDays')}
                {': '}
                {t('status.requests', { count: total('requests') })}
                {' · '}
                {t('status.replaced', { count: total('replaced') })}
                {' · '}
                {t('status.warned', { count: total('warned') })}
                {' · '}
                {t('status.blocked', { count: total('blocked') })}
              </li>
            </ul>
          </Card>

          <Card title={t('switches.title')}>
            <SwitchRow
              label={t('switches.secrets')}
              hint={t('switches.secrets.hint')}
              checked={settings.secrets}
              disabled={disabled}
              onChange={(next) => { commit([{ path: ['secrets'], value: next }]) }}
            />
            <SwitchRow
              label={t('switches.personal')}
              hint={t('switches.personal.hint')}
              checked={settings.personal}
              disabled={disabled}
              onChange={(next) => { commit([{ path: ['personal'], value: next }]) }}
            />
          </Card>

          <Card title={t('kinds.title')} hint={t('kinds.hint')}>
            {PERSONAL_KINDS.map(kind => (
              <SwitchRow
                key={kind}
                label={t(KIND_LABEL[kind])}
                hint={PENETRATION_TEST_KINDS.has(kind) ? t('kinds.pentest') : undefined}
                checked={settings.kinds[kind]}
                disabled={disabled}
                onChange={(next) => { commit([{ path: ['kinds', kind], value: next }]) }}
              />
            ))}
          </Card>

          <Card title={t('words.title')} hint={t('words.hint')}>
            <StringListEditor
              idPrefix="redaction-word"
              value={settings.words}
              addLabel={t('words.add')}
              entryLabel={(position) => { return t('words.entry', { index: position }) }}
              disabled={disabled}
              onSave={(next) => { commit([{ path: ['words'], value: [...next] }]) }}
              t={t}
            />
            <SwitchRow
              label={t('words.anyCase')}
              checked={settings.wordsAnyCase}
              disabled={disabled}
              onChange={(next) => { commit([{ path: ['wordsAnyCase'], value: next }]) }}
            />
            <SwitchRow
              label={t('words.whole')}
              checked={settings.wordsWhole}
              disabled={disabled}
              onChange={(next) => { commit([{ path: ['wordsWhole'], value: next }]) }}
            />
          </Card>

          <Card title={t('rules.title')} hint={t('rules.hint')}>
            <RuleListEditor value={settings.rules} disabled={disabled} onSave={saveRules} t={t} />
          </Card>

          <Card title={t('allow.title')} hint={t('allow.hint')}>
            <StringListEditor
              idPrefix="redaction-allow"
              value={settings.allow}
              addLabel={t('allow.add')}
              entryLabel={(position) => { return t('allow.entry', { index: position }) }}
              disabled={disabled}
              onSave={(next) => { commit([{ path: ['allow'], value: [...next] }]) }}
              t={t}
            />
          </Card>

          <Card title={t('actions.title')} hint={t('actions.hint')}>
            {[...ACTION_KIND_GROUPS, ...customKinds.length === 0 ? [] : [{ group: 'rules.title' as const, kinds: customKinds }]].map(group => (
              <div key={group.group} className={css.group}>
                <h4 className={css.subTitle}>{t(group.group)}</h4>
                {group.kinds.map(kind => (
                  <div key={kind} className={css.item}>
                    <span className={css.itemTitle}>{kindLabel(t, kind)}</span>
                    <ActionPicker
                      kind={kind}
                      value={actionOf(kind)}
                      disabled={disabled}
                      onSelect={(action) => { commit(actionChange(kind, action)) }}
                      t={t}
                    />
                  </div>
                ))}
              </div>
            ))}
          </Card>
        </>
      )}

      <PreviewCard preview={preview} t={t} />

      {!canUpdate && <p className={css.denied}>{t('save.readonly')}</p>}
      {saving && <span className={css.status} role="status">{t('save.saving')}</span>}
      {notice?.kind === 'saved' && <span className={css.status} role="status">{t('save.saved')}</span>}
      {notice?.kind === 'error' && (
        <p className={css.error} role="alert">{t(FAILURE_KEY[notice.failure], { message: notice.message })}</p>
      )}
      <div className={css.actions}>
        <Button size="sm" variant="ghost" disabled={read.phase === 'loading'} onClick={loadAgain}>{t('common.refresh')}</Button>
      </div>
    </div>
  )
}
