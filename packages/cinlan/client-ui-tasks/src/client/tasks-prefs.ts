/**
 * Browser-local viewing preferences of the Tasks page: the status filter the
 * page opens on and whether the provider and repository selection is
 * remembered, both kept in localStorage.
 */
import { createSnapshotStore, type ObservableSnapshot } from '@cinlan/clh-client-store'

/** Issue states the page lists before the user filters: open issues, or every state. */
export type TasksDefaultStatus = 'open' | 'all'

/** Local storage key of the default status filter. */
const DEFAULT_STATUS_KEY = 'clh.tasks.defaultStatus'

/** Local storage key of the remember-selection switch; absent storage remembers. */
const REMEMBER_REPOS_KEY = 'clh.tasks.rememberRepos'

/** Browser-local preferences of the Tasks page; one handle per plugin fiber. */
export interface TasksViewingPrefs {
  /** The status filter a freshly opened page lists. */
  readonly defaultStatus: ObservableSnapshot<TasksDefaultStatus>
  /** Store the default status filter. @param value - the status filter a freshly opened page lists. */
  setDefaultStatus(value: TasksDefaultStatus): void
  /** Whether the page restores and keeps the provider and repository selection. */
  readonly rememberRepos: ObservableSnapshot<boolean>
  /** Store whether the selection is remembered. @param value - whether the page restores and keeps the selection. */
  setRememberRepos(value: boolean): void
}

/** Store one preference; unavailable storage leaves the choice lasting for this page. */
function writePreference(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch (_storageUnavailable) { /* storage unavailable: the choice lasts for this page */ }
}

/** The stored default status filter; absent or unreadable storage reads as open issues. */
function readDefaultStatus(): TasksDefaultStatus {
  try { return localStorage.getItem(DEFAULT_STATUS_KEY) === 'all' ? 'all' : 'open' } catch { return 'open' }
}

/** The stored remember-selection switch; absent or unreadable storage reads as on. */
function readRememberRepos(): boolean {
  try { return localStorage.getItem(REMEMBER_REPOS_KEY) !== '0' } catch { return true }
}

/**
 * Create the page's browser-local preferences from their stored values.
 * @returns the preference sources and their writers.
 */
export function createTasksViewingPrefs(): TasksViewingPrefs {
  const defaultStatus = createSnapshotStore<TasksDefaultStatus>(readDefaultStatus())
  const rememberRepos = createSnapshotStore<boolean>(readRememberRepos())
  return {
    defaultStatus,
    rememberRepos,
    setDefaultStatus(value) {
      writePreference(DEFAULT_STATUS_KEY, value)
      defaultStatus.set(value)
    },
    setRememberRepos(value) {
      writePreference(REMEMBER_REPOS_KEY, value ? '1' : '0')
      rememberRepos.set(value)
    },
  }
}
