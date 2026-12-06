/**
 * The Tasks settings section: one card per task provider (its connection
 * state, the connect step, and whether the page shows it), then the defaults
 * the page opens with. Host fields are staged and saved; the two viewing
 * preferences apply at once.
 */

import { useEffect, useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { TasksAuthStatus, TasksGiteeStatus, TasksGitlabStatus } from '@cinlan/clh-cinlan-tasks/types'
import {
  IconCheckCircleFillRegular, IconRefreshOutlineRegular, SegmentedControl, StateDot, SettingsForm, SettingsValueField, Switch, Tooltip,
  type SettingsFormLabels, type StateDotState,
} from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type { TasksDefaultStatus } from './tasks-prefs.ts'
import { defaultProviderOf, visibleProvidersOf, type TasksSettingsInjected } from './tasks-settings.ts'
import { TASK_PROVIDERS, type TasksProvider } from './repos-selection.ts'
import { NS } from './locales.ts'
import css from './TasksPage.module.css'

type Translate = (key: never, vars?: Record<string, unknown>) => string

export type { Probe }

/** Full props of the tasks settings section. */
export type TasksSettingsCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<typeof NS>
  & InjectFace<TasksSettingsInjected>

/** One provider's resolved connection line. */
interface ProviderStatus {
  readonly dot: StateDotState
  readonly text: string
  /** Whether the connect step is complete. */
  readonly connected: boolean
}

/** One connection probe's outcome: a value, or a failed probe. */
interface Probe<Value> {
  readonly value: Value | undefined
  readonly failed: boolean
}

/** Resolve the GitHub card's status line from the gh CLI facts. */
function pendingStatus(probe: Probe<unknown>, t: Translate): ProviderStatus {
  return probe.failed
    ? { dot: 'error', text: t('settings.unavailable' as never), connected: false }
    : { dot: 'ongoing', text: t('settings.checking' as never), connected: false }
}

/** Resolve the GitHub card's status line from the gh CLI facts. */
export function githubStatus(probe: Probe<TasksAuthStatus>, t: Translate): ProviderStatus {
  if (probe.value === undefined) return pendingStatus(probe, t)
  if (!probe.value.cliInstalled) return { dot: 'warning', text: t('settings.cliMissing' as never), connected: false }
  if (!probe.value.authenticated) return { dot: 'warning', text: t('settings.notConnected' as never), connected: false }
  return { dot: 'done', text: t('settings.connected' as never, { account: probe.value.account ?? '' }), connected: true }
}

/** Resolve one REST forge card's status line. */
function restStatus(probe: Probe<TasksGitlabStatus | TasksGiteeStatus>, t: Translate): ProviderStatus {
  if (probe.value === undefined) return pendingStatus(probe, t)
  if (!probe.value.reachable) return { dot: 'error', text: t('settings.unreachable' as never), connected: false }
  if (!probe.value.authenticated) return { dot: 'warning', text: t('settings.notConnected' as never), connected: false }
  return { dot: 'done', text: t('settings.connected' as never, { account: probe.value.account ?? '' }), connected: true }
}

/**
 * Run one connection probe on mount and on every recheck.
 * @param load - the Remote status probe.
 * @returns the probe's outcome and its recheck action.
 */
export function useProbe<Value>(load: () => Promise<Value>): Probe<Value> & { readonly recheck: () => void } {
  const [outcome, setOutcome] = useState<Probe<Value>>({ value: undefined, failed: false })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    load().then(
      (value) => { if (!cancelled) setOutcome({ value, failed: false }) },
      () => { if (!cancelled) setOutcome({ value: undefined, failed: true }) },
    )
    return () => { cancelled = true }
  }, [load, tick])
  return {
    ...outcome,
    recheck: () => { setOutcome({ value: undefined, failed: false }); setTick(current => current + 1) },
  }
}

/** The form frame's copy. */
function formLabels(t: Translate): SettingsFormLabels {
  return {
    unavailable: t('settings.unavailable' as never), readOnly: t('settings.readOnly' as never), saveFailed: t('settings.saveFailed' as never),
    save: t('settings.save' as never), saving: t('settings.saving' as never),
  }
}

/** One step line: its completion marker ahead of the step's text. */
function StepText({ done, children }: { readonly done: boolean; readonly children: ReactNode }): ReactNode {
  return (
    <>
      <span className={done ? css.settingsStepMarkerDone : css.settingsStepMarker} aria-hidden="true">
        {done ? <IconCheckCircleFillRegular size={18} /> : null}
      </span>
      <div className={css.settingsStepBody}>{children}</div>
    </>
  )
}

/**
 * Render the Tasks settings: the provider cards, then the defaults.
 * @param props - the staged form, the page's settings snapshot, the probes, and the namespace-bound translate.
 * @returns the section element.
 */
export function TasksSettingsCard({
  loadAuthStatus, loadGitlabStatus, loadGiteeStatus, useSettings, usePanel, edit, resetField, save, discard,
  setDefaultStatus, setRememberRepos, t,
}: TasksSettingsCardProps): ReactNode {
  const state = useSettings(snapshot => snapshot)
  const defaultStatus = usePanel(snapshot => snapshot.defaultStatus)
  const rememberRepos = usePanel(snapshot => snapshot.rememberRepos)
  const github = useProbe(loadAuthStatus)
  const gitlab = useProbe(loadGitlabStatus)
  const gitee = useProbe(loadGiteeStatus)
  const headingId = useId()

  const visible = visibleProvidersOf(state)
  const draftDefault = defaultProviderOf(state)
  const disabled = !state.writable || state.saving
  const providerTitle: Record<TasksProvider, string> = {
    github: t('settings.github' as never), gitlab: t('settings.gitlab' as never), gitee: t('settings.gitee' as never),
  }
  const cards: readonly {
    readonly id: TasksProvider
    readonly status: ProviderStatus
    readonly recheck: () => void
    /** The token environment variable field this card edits; undefined for the CLI-backed provider. */
    readonly tokenEnv: 'gitlabTokenEnv' | 'giteeTokenEnv' | undefined
  }[] = [
    { id: 'github', status: githubStatus(github, t), recheck: github.recheck, tokenEnv: undefined },
    { id: 'gitlab', status: restStatus(gitlab, t), recheck: gitlab.recheck, tokenEnv: 'gitlabTokenEnv' },
    { id: 'gitee', status: restStatus(gitee, t), recheck: gitee.recheck, tokenEnv: 'giteeTokenEnv' },
  ]

  // Staging hides or shows one provider; a hidden default moves to the first provider left.
  const setVisible = (id: TasksProvider, shown: boolean): void => {
    const next = shown
      ? TASK_PROVIDERS.filter(entry => entry === id || visible.includes(entry))
      : visible.filter(entry => entry !== id)
    edit('visibleProviders', next.join(','))
    const fallback = next[0]
    if (fallback !== undefined && (draftDefault === undefined || !next.includes(draftDefault))) edit('defaultProvider', fallback)
  }

  const defaultOptions = visible.map(id => ({ value: id, label: providerTitle[id] }))
  const shownDefault = draftDefault ?? defaultOptions[0]?.value
  const statusOptions: readonly { readonly value: TasksDefaultStatus; readonly label: string }[] = [
    { value: 'open', label: t('preset.open' as never) },
    { value: 'all', label: t('preset.all' as never) },
  ]

  return (
    <div className={css.settingsSection}>
      <h2 className={css.settingsPageTitle}>{t('settings.title' as never)}</h2>
      {state.available && (
        <SettingsForm labels={formLabels(t)} state={state} onSave={save} onDiscard={discard}>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-sources'}>
            <h3 className={css.settingsHeading} id={headingId + '-sources'}>{t('settings.sourcesTitle' as never)}</h3>
            {cards.map((card) => {
              const shown = visible.includes(card.id)
              const locked = shown && visible.length === 1
              return (
                <div key={card.id} className={css.settingsCard}>
                  <div className={css.settingsRow}>
                    <div className={css.settingsRowText}>
                      <div className={css.settingsRowTitle}>{providerTitle[card.id]}</div>
                    </div>
                    <div className={css.settingsRowControl}>
                      <span className={css.settingsStatus}>
                        <StateDot state={card.status.dot} />
                        {card.status.text}
                      </span>
                      <Tooltip label={t('settings.recheck' as never)}>
                        <button
                          type="button"
                          className={css.settingsRecheck}
                          onClick={card.recheck}
                          aria-label={t('settings.recheck' as never)}
                        >
                          <IconRefreshOutlineRegular size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                  <div className={css.settingsStep}>
                    <StepText done={card.status.connected}>
                      <div className={css.settingsRowTitle}>{t('settings.stepConnect' as never, { provider: providerTitle[card.id] })}</div>
                      <div className={css.settingsRowDescription}>
                        {card.tokenEnv === undefined ? t('settings.githubHint' as never) : t('settings.restHint' as never)}
                      </div>
                      {card.tokenEnv !== undefined && (
                        <div className={css.settingsEnvField}>
                          <SettingsValueField
                            id={'tasks-settings-' + card.tokenEnv}
                            label={t('settings.tokenEnvLabel' as never)}
                            hint={t('settings.tokenEnvHint' as never)}
                            overriddenLabel={t('settings.overridden' as never)}
                            resetLabel={t('settings.reset' as never)}
                            invalidLabel={t('settings.tokenEnvInvalid' as never)}
                            numeric={false}
                            disabled={disabled}
                            {...state[card.tokenEnv]}
                            onEdit={(text) => { if (card.tokenEnv !== undefined) edit(card.tokenEnv, text) }}
                            onReset={() => { if (card.tokenEnv !== undefined) resetField(card.tokenEnv) }}
                          />
                        </div>
                      )}
                    </StepText>
                  </div>
                  <div className={css.settingsStep}>
                    <StepText done={shown}>
                      <div className={css.settingsRowTitle}>{t('settings.stepShow' as never)}</div>
                      <div className={css.settingsRowDescription}>
                        {locked ? t('settings.lastProviderHint' as never) : t('settings.stepShowHint' as never)}
                      </div>
                    </StepText>
                    <div className={css.settingsStepControl}>
                      <Switch
                        checked={shown}
                        onChange={(next) => { setVisible(card.id, next) }}
                        label={providerTitle[card.id] + ' · ' + t('settings.stepShow' as never)}
                        disabled={disabled || locked}
                        title={locked ? t('settings.lastProviderHint' as never) : undefined}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </section>
        </SettingsForm>
      )}
      <section className={css.settingsGroup} aria-labelledby={headingId + '-defaults'}>
        <h3 className={css.settingsHeading} id={headingId + '-defaults'}>{t('settings.defaultsTitle' as never)}</h3>
        <div className={css.settingsCard}>
          {state.available && shownDefault !== undefined && (
            <div className={css.settingsRow}>
              <div className={css.settingsRowText}>
                <div className={css.settingsRowTitle}>{t('settings.defaultProvider' as never)}</div>
                <div className={css.settingsRowDescription}>{t('settings.defaultProviderHint' as never)}</div>
              </div>
              <div className={css.settingsRowControl}>
                {defaultOptions.length > 1
                  ? (
                    <SegmentedControl
                      id={headingId + '-default-provider'}
                      value={shownDefault}
                      options={defaultOptions}
                      onChange={(next) => { edit('defaultProvider', next) }}
                      label={t('settings.defaultProvider' as never)}
                      disabled={disabled}
                    />
                  )
                  : <span className={css.settingsStatus}>{defaultOptions[0]?.label}</span>}
              </div>
            </div>
          )}
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('settings.defaultStatus' as never)}</div>
              <div className={css.settingsRowDescription}>{t('settings.defaultStatusHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <SegmentedControl
                id={headingId + '-default-status'}
                value={defaultStatus}
                options={statusOptions}
                onChange={setDefaultStatus}
                label={t('settings.defaultStatus' as never)}
              />
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('settings.rememberRepos' as never)}</div>
              <div className={css.settingsRowDescription}>{t('settings.rememberReposHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <Switch checked={rememberRepos} onChange={setRememberRepos} label={t('settings.rememberRepos' as never)} />
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
