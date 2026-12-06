/**
 * The Tasks settings model: the staged form over the Host's cinlan-tasks
 * section (token environment variable names, visible providers, the default
 * provider) and the one snapshot the page reads back from that section and
 * the browser-local viewing preferences.
 */

import { createSnapshotStore, type ObservableSnapshot, type SnapshotStore } from '@cinlan/clh-client-store'
import { SettingsFormModel } from '@cinlan/clh-client-ui-primitives/client'
import type {
  SettingsFieldSpec, SettingsFormActions, SettingsFormScope, SettingsFormShell, SettingsFieldState,
} from '@cinlan/clh-client-ui-primitives/client'
import type { TasksAuthStatus, TasksGiteeStatus, TasksGitlabStatus, TasksRepoPath } from '@cinlan/clh-cinlan-tasks/types'
import type { TasksDefaultStatus, TasksViewingPrefs } from './tasks-prefs.ts'
import { isTasksProvider, TASK_PROVIDERS, type TasksProvider } from './repos-selection.ts'

/** The Host's cinlan-tasks fields this section reads and edits. */
export interface TasksSettingsSection {
  /** Environment variable the Host reads the GitLab token from. */
  readonly gitlabTokenEnv: string
  /** Environment variable the Host reads the Gitee token from. */
  readonly giteeTokenEnv: string
  /** Providers the task page offers, in display order. */
  readonly visibleProviders: readonly TasksProvider[]
  /** Provider the task page opens on when nothing remembered names one. */
  readonly defaultProvider: TasksProvider
  /** Local directories of issue repositories, as `owner/name` pairs. */
  readonly repoPaths: readonly TasksRepoPath[]
}

/** What the task page reads back from the settings and the browser-local preferences. */
export interface TasksPanelSettings {
  /** Providers the task page offers. */
  readonly visibleProviders: readonly TasksProvider[]
  /** Provider the task page opens on when nothing remembered names one. */
  readonly defaultProvider: TasksProvider
  /** Local directories of issue repositories, as owner/name pairs; the issue-to-session flow opens Sessions there. */
  readonly repoPaths: readonly TasksRepoPath[]
  /** Environment variable the Host reads the GitLab token from. */
  readonly gitlabTokenEnv: string
  /** Environment variable the Host reads the Gitee token from. */
  readonly giteeTokenEnv: string
  /** The status filter a freshly opened page lists. */
  readonly defaultStatus: TasksDefaultStatus
  /** Whether the page restores and keeps the provider and repository selection. */
  readonly rememberRepos: boolean
}

/** The repository-path table as the integrations card reads it: the rows and whether the Host document accepts writes. */
export interface TasksRepoPathsState {
  readonly rows: readonly TasksRepoPath[]
  readonly writable: boolean
  /** Whether a write is crossing the wire. */
  readonly saving: boolean
  /** Whether the last write was not accepted. */
  readonly failed: boolean
}

/** Actions and observable state the integrations card binds. */
export interface TasksIntegrationsInjected extends TasksProbes {
  hooks: {
    repoPaths: SnapshotStore<TasksRepoPathsState>
  }
  /**
   * Add one repository's local directory.
   * @param repo - the repository as `owner/name`.
   * @param path - absolute local directory.
   * @returns whether the Host accepted it.
   */
  addRepoPath(repo: string, path: string): Promise<boolean>
  /** Remove one repository's local directory. @param repo - the repository as `owner/name`. @returns whether the Host accepted it. */
  removeRepoPath(repo: string): Promise<boolean>
}

/** Effective values and drafts the settings card presents. */
export interface TasksSettingsState extends SettingsFormShell {
  gitlabTokenEnv: SettingsFieldState
  giteeTokenEnv: SettingsFieldState
  visibleProviders: SettingsFieldState
  defaultProvider: SettingsFieldState
}

/** Connection probes the settings cards run on mount and on recheck. */
export interface TasksProbes {
  /** Read the Host gh CLI's installation and authentication facts. */
  readonly loadAuthStatus: () => Promise<TasksAuthStatus>
  /** Read the configured GitLab API's reachability and token facts. */
  readonly loadGitlabStatus: () => Promise<TasksGitlabStatus>
  /** Read the configured Gitee API's reachability and token facts. */
  readonly loadGiteeStatus: () => Promise<TasksGiteeStatus>
}

/** Actions and observable state bound by the slot renderer. */
export interface TasksSettingsInjected extends SettingsFormActions, TasksProbes {
  hooks: {
    settings: SnapshotStore<TasksSettingsState>
    /** What the task page reads back; the settings card reads the two preferences from it. */
    panel: ObservableSnapshot<TasksPanelSettings>
  }
  /** Store the status filter a freshly opened page lists. @param value - the default status filter. */
  setDefaultStatus(value: TasksDefaultStatus): void
  /** Store whether the selection is remembered. @param value - whether the page keeps the selection. */
  setRememberRepos(value: boolean): void
}

/** Values the page uses until the Host serves its section: every provider, GitHub, and the schema's token variable names. */
const PENDING_PANEL: TasksPanelSettings = {
  visibleProviders: TASK_PROVIDERS,
  defaultProvider: 'github',
  repoPaths: [],
  gitlabTokenEnv: 'CINLAN_GITLAB_TOKEN',
  giteeTokenEnv: 'CINLAN_GITEE_TOKEN',
  defaultStatus: 'open',
  rememberRepos: true,
}

/** Shape of an environment variable name. */
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * Parse a staged provider list.
 * @param text - comma-separated provider ids.
 * @returns the ids it names, in staging order.
 */
export function parseProviderList(text: string): readonly TasksProvider[] {
  return text.split(',').filter(isTasksProvider)
}

/** One token environment variable name: free text that must name an environment variable. */
function tokenEnvField(field: 'gitlabTokenEnv' | 'giteeTokenEnv'): SettingsFieldSpec {
  const text = { format: (value: unknown): string => typeof value === 'string' ? value : '' }
  return {
    field,
    ...text,
    parse: (draft) => {
      const trimmed = draft.trim()
      if (trimmed === '') return { kind: 'clear' }
      return ENV_NAME.test(trimmed) ? { kind: 'set', value: trimmed } : undefined
    },
  }
}

/** The visible-provider list, staged as comma-separated ids; a draft naming none blocks the save. */
const visibleProvidersField: SettingsFieldSpec = {
  field: 'visibleProviders',
  format: value => Array.isArray(value) ? value.filter(isTasksProvider).join(',') : '',
  parse: (text) => {
    const ids = parseProviderList(text)
    return ids.length > 0 ? { kind: 'set', value: ids } : undefined
  },
}

/** The default provider, staged as one provider id. */
const defaultProviderField: SettingsFieldSpec = {
  field: 'defaultProvider',
  format: value => isTasksProvider(value) ? value : '',
  parse: text => isTasksProvider(text) ? { kind: 'set', value: text } : undefined,
}

/**
 * The visible-provider list a draft would store, or the section's list when nothing is staged.
 * @param state - the card's form state.
 * @returns the providers a save would leave shown.
 */
export function visibleProvidersOf(state: TasksSettingsState): readonly TasksProvider[] {
  return parseProviderList(state.visibleProviders.text)
}

/**
 * The default provider a draft would store, or undefined while the draft names none.
 * @param state - the card's form state.
 * @returns the provider a save would leave as the default.
 */
export function defaultProviderOf(state: TasksSettingsState): TasksProvider | undefined {
  return isTasksProvider(state.defaultProvider.text) ? state.defaultProvider.text : undefined
}

/** Whether two panel settings differ in any member. */
function samePanel(current: TasksPanelSettings, next: TasksPanelSettings): boolean {
  return current.visibleProviders === next.visibleProviders
    && current.defaultProvider === next.defaultProvider && current.repoPaths === next.repoPaths
    && current.gitlabTokenEnv === next.gitlabTokenEnv && current.giteeTokenEnv === next.giteeTokenEnv
    && current.defaultStatus === next.defaultStatus && current.rememberRepos === next.rememberRepos
}

/**
 * Bind the cinlan-tasks section to the settings card and to the page's one
 * settings snapshot.
 */
export class TasksSettingsController {
  private repoPathsSaving = false
  private repoPathsFailed = false
  private readonly form: SettingsFormModel<TasksSettingsSection>
  private readonly settings: SnapshotStore<TasksSettingsState>
  private readonly panel: SnapshotStore<TasksPanelSettings>
  private readonly repoPaths: SnapshotStore<TasksRepoPathsState>
  private readonly unsubscribes: readonly (() => void)[]

  /**
   * @param scope - the shared configuration form for the `cinlan-tasks` namespace.
   * @param viewing - the page's browser-local preferences.
   */
  constructor(
    private readonly scope: SettingsFormScope<TasksSettingsSection>,
    private readonly viewing: TasksViewingPrefs,
  ) {
    this.form = new SettingsFormModel(scope, [
      tokenEnvField('gitlabTokenEnv'), tokenEnvField('giteeTokenEnv'), visibleProvidersField, defaultProviderField,
    ])
    this.settings = this.form.bind(() => ({
      ...this.form.shell(),
      gitlabTokenEnv: this.form.field('gitlabTokenEnv'),
      giteeTokenEnv: this.form.field('giteeTokenEnv'),
      visibleProviders: this.form.field('visibleProviders'),
      defaultProvider: this.form.field('defaultProvider'),
    }))
    this.panel = createSnapshotStore(this.projectPanel())
    this.repoPaths = createSnapshotStore(this.repoPathsState())
    const publish = (): void => {
      const next = this.projectPanel()
      if (!samePanel(this.panel.getSnapshot(), next)) this.panel.set(next)
      this.repoPaths.set(this.repoPathsState())
    }
    this.unsubscribes = [
      scope.subscribe(publish),
      viewing.defaultStatus.subscribe(publish),
      viewing.rememberRepos.subscribe(publish),
    ]
  }

  /** The page's settings snapshot. */
  get panelSource(): ObservableSnapshot<TasksPanelSettings> {
    return this.panel
  }

  /**
   * Bind the integrations card to the slot renderer.
   * @param probes - the connection probes the card runs.
   * @returns the repository-path table and its writers.
   */
  integrations(probes: TasksProbes): TasksIntegrationsInjected {
    return {
      ...probes,
      hooks: { repoPaths: this.repoPaths },
      addRepoPath: (repo, path) => this.writeRepoPaths(current => [...current, { repo, path }]),
      removeRepoPath: repo => this.writeRepoPaths(current => current.filter(row => row.repo !== repo)),
    }
  }

  private repoPathsState(): TasksRepoPathsState {
    const snapshot = this.scope.getSnapshot()
    return {
      rows: snapshot.value?.repoPaths ?? [],
      writable: snapshot.writable,
      saving: this.repoPathsSaving,
      failed: this.repoPathsFailed,
    }
  }

  /** Replace the whole table in one revision-fenced write; the read-back republishes the state. */
  private async writeRepoPaths(update: (current: readonly TasksRepoPath[]) => readonly TasksRepoPath[]): Promise<boolean> {
    const snapshot = this.scope.getSnapshot()
    if (snapshot.writable === false || this.repoPathsSaving) return false
    this.repoPathsSaving = true
    this.repoPathsFailed = false
    this.repoPaths.set(this.repoPathsState())
    let landed = false
    try {
      landed = await this.scope.mutate([{ op: 'set', path: ['repoPaths'], value: [...update(snapshot.value?.repoPaths ?? [])] }], snapshot.revision)
      this.repoPathsFailed = !landed
    } catch (_writeFailed) {
      // A rejected write leaves the table as the Host last served it.
      this.repoPathsFailed = true
    } finally {
      this.repoPathsSaving = false
      this.repoPaths.set(this.repoPathsState())
    }
    return landed
  }

  /**
   * Bind the settings editor to the slot renderer.
   * @param probes - the connection probes the provider cards run.
   * @returns the form snapshot, the page's snapshot, the probes, and the actions.
   */
  inject(probes: TasksProbes): TasksSettingsInjected {
    return {
      ...probes,
      hooks: { settings: this.settings, panel: this.panel },
      ...this.form.actions(),
      setDefaultStatus: (value) => { this.viewing.setDefaultStatus(value) },
      setRememberRepos: (value) => { this.viewing.setRememberRepos(value) },
    }
  }

  /** Release the accepted-value and preference subscriptions. */
  dispose(): void {
    for (const unsubscribe of this.unsubscribes) unsubscribe()
    this.form.dispose()
  }

  private projectPanel(): TasksPanelSettings {
    const section = this.scope.getSnapshot().value
    const viewing = this.viewing
    return {
      visibleProviders: section?.visibleProviders ?? PENDING_PANEL.visibleProviders,
      defaultProvider: section?.defaultProvider ?? PENDING_PANEL.defaultProvider,
      repoPaths: section?.repoPaths ?? PENDING_PANEL.repoPaths,
      gitlabTokenEnv: section?.gitlabTokenEnv ?? PENDING_PANEL.gitlabTokenEnv,
      giteeTokenEnv: section?.giteeTokenEnv ?? PENDING_PANEL.giteeTokenEnv,
      defaultStatus: viewing.defaultStatus.getSnapshot(),
      rememberRepos: viewing.rememberRepos.getSnapshot(),
    }
  }
}
