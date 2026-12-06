/**
 * Persisted selection of the tasks panel: the active provider and the repos
 * the human pinned in the multi-select combobox survive reloads through
 * localStorage, validated on read and reconciled against the live source list
 * by the page; the opening selection and the reconciliation against the
 * detected sources resolve here.
 * @module @cinlan/clh-client-ui-tasks/src/client/repos-selection
 */
import type { TasksSource } from '@cinlan/clh-cinlan-tasks/types'
import type { TasksDefaultStatus } from './tasks-prefs.ts'
import type { TasksPanelSettings } from './tasks-settings.ts'

/** The forge families the panel browses. */
export type TasksProvider = 'github' | 'gitlab' | 'gitee'

/** Every provider in display order. */
export const TASK_PROVIDERS: readonly TasksProvider[] = ['github', 'gitlab', 'gitee']

/**
 * Whether a value names a provider the panel browses.
 * @param value - a wire or draft value.
 * @returns whether it names a provider.
 */
export function isTasksProvider(value: unknown): value is TasksProvider {
  return value === 'github' || value === 'gitlab' || value === 'gitee'
}

/** One persisted selection snapshot. */
export interface SelectionSnapshot {
  readonly provider: TasksProvider
  readonly repos: readonly string[]
}

/** Persistence namespace of the panel selection. */
const SELECTION_PERSISTENCE = 'clh.tasks.selection.v1'

/**
 * Read the persisted selection.
 * @returns the saved provider and repository entries, or undefined when absent, inaccessible, or malformed.
 */
export function readSelection(): SelectionSnapshot | undefined {
  if (typeof localStorage === 'undefined') return undefined
  let raw: string | null
  try {
    raw = localStorage.getItem(SELECTION_PERSISTENCE)
  } catch (_storageUnavailable) {
    return undefined
  }
  if (raw === null) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const { provider, repos } = parsed as { provider?: unknown; repos?: unknown }
    if (provider !== 'github' && provider !== 'gitlab' && provider !== 'gitee') return undefined
    if (!Array.isArray(repos)) return undefined
    const entries = repos.filter((entry): entry is string => typeof entry === 'string')
    return { provider, repos: [...new Set(entries)] }
  } catch (_malformedJson) {
    return undefined
  }
}

/**
 * Persist the current selection.
 * @param selection - provider and repositories to save; the write is best-effort.
 */
export function writeSelection(selection: SelectionSnapshot): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(SELECTION_PERSISTENCE, JSON.stringify(selection))
  } catch (_storageUnavailable) {
    // The selection stays session-local when storage is unavailable.
  }
}

/** Forget the stored selection; a page opened afterwards starts from the configured default. */
export function clearSelection(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(SELECTION_PERSISTENCE)
  } catch (_storageUnavailable) { /* storage unavailable: nothing stored can be restored either */ }
}

/** The page's chosen provider and repositories. */
export interface Selection {
  readonly provider: TasksProvider
  readonly repos: readonly string[]
}

/**
 * The first provider of a non-empty list; the Host schema requires at least one visible provider.
 * @param visible - the providers the settings show.
 * @returns the first one.
 */
export function firstProvider(visible: readonly TasksProvider[]): TasksProvider {
  const first = visible[0]
  if (first === undefined) throw new Error('cinlan-tasks lists no visible provider')
  return first
}

/**
 * Resolve the selection a freshly opened page starts from.
 * @param stored - the remembered selection, or undefined when nothing is remembered.
 * @param panel - the settings the page follows.
 * @returns the remembered selection while its provider is visible, else the default provider with no repositories.
 */
export function initialSelection(stored: Selection | undefined, panel: TasksPanelSettings): Selection {
  const provider = stored !== undefined && panel.visibleProviders.includes(stored.provider)
    ? stored.provider
    : panel.visibleProviders.includes(panel.defaultProvider) ? panel.defaultProvider : firstProvider(panel.visibleProviders)
  return { provider, repos: stored !== undefined && stored.provider === provider ? stored.repos : [] }
}

/**
 * Keep a selection inside the provider's ready repositories: gone ones drop, and an empty selection takes the first ready one.
 * @param selection - the selection to reconcile.
 * @param sources - every detected task source.
 * @returns the selection, or a narrowed one when sources left the list.
 */
export function reconcileSelection(selection: Selection, sources: readonly TasksSource[]): Selection {
  const available = sources.flatMap(source =>
    source.state === 'ready' && source.provider === selection.provider && source.repo !== undefined ? [source.repo] : [])
  const kept = selection.repos.filter(repo => available.includes(repo))
  if (kept.length > 0) return kept.length === selection.repos.length ? selection : { ...selection, repos: kept }
  const first = available[0]
  return first === undefined
    ? (selection.repos.length === 0 ? selection : { ...selection, repos: [] })
    : { ...selection, repos: [first] }
}

/** Query listing every issue state; the preset chips' `all` query. */
const ALL_QUERY = 'is:issue'

/**
 * Resolve the query a freshly opened page lists issues with.
 * @param status - the default status filter.
 * @param provider - the provider the page opens on.
 * @returns every issue state for an `all` default, else the Host's open-issues default; Gitee lists open issues only.
 */
export function initialQuery(status: TasksDefaultStatus, provider: TasksProvider): string {
  return status === 'all' && provider !== 'gitee' ? ALL_QUERY : ''
}
