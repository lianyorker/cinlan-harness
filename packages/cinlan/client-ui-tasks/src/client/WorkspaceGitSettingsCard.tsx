/**
 * The Settings section for the 变更 page: the Host's git read limits through the
 * shared settings form, plus the browser-local viewing preferences (the
 * generated-file filter's default and the viewed-file marks).
 */

import { useId, type ReactNode } from 'react'
import type { SnapshotStore, ObservableSnapshot } from '@cinlan/clh-client-store'
import { useState } from 'react'
import {
  SegmentedControl, SettingsForm, SettingsFormModel, SettingsValueField, Switch,
  settingsNumberField, settingsTextField,
  type SettingsFieldSpec,
  type SettingsFieldState,
  type SettingsFormActions,
  type SettingsFormLabels,
  type SettingsFormScope,
  type SettingsFormShell,
} from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import { clearViewedMarks, type WorkspaceGitPrefs, type WorkspaceGitView } from './workspace-git-prefs.ts'
import { NS } from './locales.ts'
import css from './TasksPage.module.css'

type Translate = (key: never, vars?: Record<string, unknown>) => string

/** The Host's workspace-git section this card edits. */
export interface WorkspaceGitSettingsSection {
  gitExecutable: string
  maxEntries: number
  maxUntrackedBytes: number
  timeoutMs: number
  /** Commits the branch menu's history lists. */
  historyLimit: number
  /** The commit-draft prompt template; blank turns drafting off. */
  commitDraftPrompt: string
  /** The drafting child's provider/model; blank follows the Session. */
  commitDraftModel: string
}

/** Effective values and drafts presented by the card. */
export interface WorkspaceGitSettingsState extends SettingsFormShell {
  gitExecutable: SettingsFieldState
  maxEntries: SettingsFieldState
  maxUntrackedBytes: SettingsFieldState
  timeoutMs: SettingsFieldState
  historyLimit: SettingsFieldState
  commitDraftPrompt: SettingsFieldState
  commitDraftModel: SettingsFieldState
}

/** Actions and observable state bound by the slot renderer. */
export interface WorkspaceGitSettingsInjected extends SettingsFormActions {
  hooks: {
    gitSettings: SnapshotStore<WorkspaceGitSettingsState>
    /** The generated-file filter's stored default. */
    hideGenerated: ObservableSnapshot<boolean>
    /** The diff view the page opens with. */
    defaultView: ObservableSnapshot<WorkspaceGitView>
    /** Whether long diff lines wrap by default. */
    defaultWrap: ObservableSnapshot<boolean>
    /** Whether a commit is followed by a push hint while the branch is ahead of its upstream. */
    pushHint: ObservableSnapshot<boolean>
  }
  /** Store the opening diff view. @param view - the view the page opens with. */
  setDefaultView(view: WorkspaceGitView): void
  /** Store whether long lines wrap by default. @param value - whether lines wrap. */
  setDefaultWrap(value: boolean): void
  /** Store whether a commit is followed by a push hint. @param value - whether the hint shows. */
  setPushHint(value: boolean): void
  /** Store the generated-file filter's default. */
  readonly setHideGenerated: (value: boolean) => void
  /** Remove every viewed-file mark and report how many went. */
  readonly clearViewed: () => number
}

function boundedNumberField(field: keyof WorkspaceGitSettingsSection, minimum: number, maximum: number): SettingsFieldSpec {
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

/** Bind the four Host fields to one staged settings form over the workspace-git namespace. */
export class WorkspaceGitSettingsController {
  private readonly form: SettingsFormModel<WorkspaceGitSettingsSection>
  private readonly store: SnapshotStore<WorkspaceGitSettingsState>

  /**
   * @param scope - the `workspace-git` plugin entry's settings section.
   * @param prefs - the page's browser-local preferences.
   */
  constructor(scope: SettingsFormScope<WorkspaceGitSettingsSection>, private readonly prefs: WorkspaceGitPrefs) {
    this.form = new SettingsFormModel(scope, [
      settingsTextField('gitExecutable'),
      boundedNumberField('maxEntries', 1, 1000),
      boundedNumberField('maxUntrackedBytes', 1024, 64 * 1024 * 1024),
      boundedNumberField('timeoutMs', 1000, 120000),
      boundedNumberField('historyLimit', 1, 200),
      settingsTextField('commitDraftPrompt'),
      settingsTextField('commitDraftModel'),
    ])
    this.store = this.form.bind(() => ({
      ...this.form.shell(),
      gitExecutable: this.form.field('gitExecutable'),
      maxEntries: this.form.field('maxEntries'),
      maxUntrackedBytes: this.form.field('maxUntrackedBytes'),
      timeoutMs: this.form.field('timeoutMs'),
      historyLimit: this.form.field('historyLimit'),
      commitDraftPrompt: this.form.field('commitDraftPrompt'),
      commitDraftModel: this.form.field('commitDraftModel'),
    }))
  }

  /** Bind the settings editor to the slot renderer. @returns the form snapshot, the preference source, and the actions. */
  inject(): WorkspaceGitSettingsInjected {
    return {
      hooks: {
        gitSettings: this.store, hideGenerated: this.prefs.hideGenerated, defaultView: this.prefs.defaultView,
        defaultWrap: this.prefs.defaultWrap, pushHint: this.prefs.pushHint,
      },
      ...this.form.actions(),
      setHideGenerated: (value) => { this.prefs.setHideGenerated(value) },
      setDefaultView: (view) => { this.prefs.setDefaultView(view) },
      setDefaultWrap: (value) => { this.prefs.setDefaultWrap(value) },
      setPushHint: (value) => { this.prefs.setPushHint(value) },
      clearViewed: clearViewedMarks,
    }
  }

  /** Release accepted-value subscriptions. */
  dispose(): void { this.form.dispose() }
}

/** Full props of the workspace-git settings section. */
export type WorkspaceGitSettingsCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<typeof NS>
  & InjectFace<WorkspaceGitSettingsInjected>

/** The form frame's copy. */
function formLabels(t: Translate): SettingsFormLabels {
  return {
    unavailable: t('gitSettings.unavailable' as never), readOnly: t('gitSettings.readOnly' as never), saveFailed: t('gitSettings.saveFailed' as never),
    save: t('gitSettings.save' as never), saving: t('gitSettings.saving' as never),
  }
}

/** The form field each input id edits. */
const FIELD_OF: Readonly<Record<string, keyof WorkspaceGitSettingsSection>> = {
  'git-settings-executable': 'gitExecutable', 'git-settings-entries': 'maxEntries', 'git-settings-untracked': 'maxUntrackedBytes', 'git-settings-timeout': 'timeoutMs', 'git-settings-history': 'historyLimit',
  'git-settings-draft-prompt': 'commitDraftPrompt',
  'git-settings-draft-model': 'commitDraftModel',
}

/** The staged Host fields of one group. */
function HostFields({ state, actions, t }: { readonly state: WorkspaceGitSettingsState; readonly actions: Pick<SettingsFormActions, 'edit' | 'resetField'>; readonly t: Translate }): ReactNode {
  const disabled = !state.writable || state.saving
  const field = (id: string, label: string, hint: string, invalid: string, stateOf: SettingsFieldState) => (
    <SettingsValueField id={id} label={label} hint={hint} overriddenLabel={t('gitSettings.overridden' as never)}
      resetLabel={t('gitSettings.reset' as never)} invalidLabel={invalid} numeric={!['git-settings-executable', 'git-settings-draft-prompt', 'git-settings-draft-model'].includes(id)} disabled={disabled} {...stateOf}
      onEdit={(text) => { actions.edit(FIELD_OF[id] ?? 'timeoutMs', text) }}
      onReset={() => { actions.resetField(FIELD_OF[id] ?? 'timeoutMs') }} />
  )
  return (
    <div className={css.settingsFields}>
      {field('git-settings-executable', t('gitSettings.gitExecutable' as never), t('gitSettings.gitExecutableHint' as never), t('gitSettings.invalidText' as never), state.gitExecutable)}
      {field('git-settings-entries', t('gitSettings.maxEntries' as never), t('gitSettings.maxEntriesHint' as never), t('gitSettings.invalidNumber' as never), state.maxEntries)}
      {field('git-settings-untracked', t('gitSettings.maxUntrackedBytes' as never), t('gitSettings.maxUntrackedBytesHint' as never), t('gitSettings.invalidNumber' as never), state.maxUntrackedBytes)}
      {field('git-settings-timeout', t('gitSettings.timeoutMs' as never), t('gitSettings.timeoutMsHint' as never), t('gitSettings.invalidNumber' as never), state.timeoutMs)}
      {field('git-settings-history', t('gitSettings.historyLimit' as never), t('gitSettings.historyLimitHint' as never), t('gitSettings.invalidNumber' as never), state.historyLimit)}
      {field('git-settings-draft-prompt', t('gitSettings.draftPrompt' as never), t('gitSettings.draftPromptHint' as never), t('gitSettings.invalidText' as never), state.commitDraftPrompt)}
      {field('git-settings-draft-model', t('gitSettings.draftModel' as never), t('gitSettings.draftModelHint' as never), t('gitSettings.invalidText' as never), state.commitDraftModel)}
    </div>
  )
}

/** Render the 变更 settings: the Host read limits, then the browser-local preferences. */
export function WorkspaceGitSettingsCard({
  useGitSettings, useHideGenerated, useDefaultView, useDefaultWrap, usePushHint, edit, resetField, save, discard,
  setHideGenerated, setDefaultView, setDefaultWrap, setPushHint, clearViewed, t,
}: WorkspaceGitSettingsCardProps): ReactNode {
  const state = useGitSettings(snapshot => snapshot)
  const hideGenerated = useHideGenerated(value => value)
  const defaultView = useDefaultView(value => value)
  const defaultWrap = useDefaultWrap(value => value)
  const pushHint = usePushHint(value => value)
  const viewOptions: readonly { readonly value: WorkspaceGitView; readonly label: string }[] = [
    { value: 'auto', label: t('gitTab.viewAuto' as never) },
    { value: 'unified', label: t('gitTab.viewUnified' as never) },
    { value: 'split', label: t('gitTab.viewSplit' as never) },
  ]
  const [cleared, setCleared] = useState<number | undefined>(undefined)
  const headingId = useId()
  return (
    <div className={css.settingsSection}>
      <h2 className={css.settingsPageTitle}>{t('gitSettings.title' as never)}</h2>
      {state.available && (
        <SettingsForm labels={formLabels(t)} state={state} onSave={save} onDiscard={discard}>
          <section className={css.settingsGroup} aria-labelledby={headingId + '-read'}>
            <h3 className={css.settingsHeading} id={headingId + '-read'}>{t('gitSettings.readingTitle' as never)}</h3>
            <div className={css.settingsCard}>
              <HostFields state={state} actions={{ edit, resetField }} t={t} />
            </div>
          </section>
        </SettingsForm>
      )}
      <section className={css.settingsGroup} aria-labelledby={headingId + '-view'}>
        <h3 className={css.settingsHeading} id={headingId + '-view'}>{t('gitSettings.viewTitle' as never)}</h3>
        <div className={css.settingsCard}>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('gitSettings.hideGeneratedDefault' as never)}</div>
              <div className={css.settingsRowDescription}>{t('gitSettings.hideGeneratedDefaultHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <Switch checked={hideGenerated} onChange={setHideGenerated} label={t('gitSettings.hideGeneratedDefault' as never)} />
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('gitSettings.defaultView' as never)}</div>
              <div className={css.settingsRowDescription}>{t('gitSettings.defaultViewHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <SegmentedControl id={headingId + '-default-view'} value={defaultView} options={viewOptions} onChange={setDefaultView} label={t('gitSettings.defaultView' as never)} />
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('gitSettings.defaultWrap' as never)}</div>
              <div className={css.settingsRowDescription}>{t('gitSettings.defaultWrapHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <Switch checked={defaultWrap} onChange={setDefaultWrap} label={t('gitSettings.defaultWrap' as never)} />
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('gitSettings.pushHint' as never)}</div>
              <div className={css.settingsRowDescription}>{t('gitSettings.pushHintHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <Switch checked={pushHint} onChange={setPushHint} label={t('gitSettings.pushHint' as never)} />
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('gitSettings.viewedTitle' as never)}</div>
              <div className={css.settingsRowDescription}>{cleared === undefined ? t('gitSettings.viewedHint' as never) : t('gitSettings.viewedCleared' as never, { count: cleared })}</div>
            </div>
            <div className={css.settingsRowControl}>
              <button type="button" className={css.settingsActionButton} onClick={() => { setCleared(clearViewed()) }}>{t('gitSettings.clearViewed' as never)}</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
