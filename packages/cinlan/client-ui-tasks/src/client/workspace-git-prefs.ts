/**
 * Browser-local preferences of the 变更 page, kept in localStorage: the
 * generated-file filter's default, the file tree's width, the opening diff
 * view and wrap, the post-commit push hint, and the viewed-file marks.
 */
import { createSnapshotStore, type ObservableSnapshot } from '@cinlan/clh-client-store'

/** Local storage key of the generated-file filter's default. */
export const HIDE_GENERATED_KEY = 'clh.workspaceGit.hideGenerated'

/** Local storage key of the file tree column's width in pixels. */
const TREE_WIDTH_KEY = 'clh.workspaceGit.treeWidth'

/** Local storage keys of the opening diff view, the wrap default, and the post-commit push hint. */
const DEFAULT_VIEW_KEY = 'clh.workspaceGit.defaultView'
const DEFAULT_WRAP_KEY = 'clh.workspaceGit.defaultWrap'
const PUSH_HINT_KEY = 'clh.workspaceGit.pushHint'

/** The diff view the page opens with. */
export type WorkspaceGitView = 'auto' | 'unified' | 'split'

/** Local storage key prefix of one workspace's viewed-file marks. */
const VIEWED_PREFIX = 'clh.workspaceGit.viewed.'

/**
 * Local storage key of one workspace's viewed-file marks.
 * @param workspaceId - the workspace the marks belong to.
 * @returns the storage key.
 */
export const viewedKey = (workspaceId: string): string => VIEWED_PREFIX + workspaceId

/**
 * Read one workspace's viewed-file marks; unreadable storage reads as none.
 * @param workspaceId - the workspace whose marks to read.
 * @returns path to the commit the file was viewed at.
 */
export function readViewed(workspaceId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(viewedKey(workspaceId))
    return raw === null ? {} : JSON.parse(raw) as Record<string, string>
  } catch { return {} }
}

/** Read one stored value; unreadable storage reads as absent. */
function readStored(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined
  } catch (_storageUnavailable) { /* storage unavailable: the preference's default applies */ return undefined }
}

/** Store one preference; unavailable storage leaves the choice lasting for this page. */
function writeStored(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch (_storageUnavailable) { /* storage unavailable: the choice lasts for this page */ }
}

/** The generated-file filter's stored default; absent or unreadable storage reads as shown. */
function readHideGenerated(): boolean {
  return readStored(HIDE_GENERATED_KEY) === '1'
}

/** The file tree column's stored width; absent, unreadable, or out-of-range storage reads as the default. */
function readTreeWidth(): number {
  const stored = Number(readStored(TREE_WIDTH_KEY))
  return Number.isFinite(stored) && stored >= 180 && stored <= 900 ? stored : 280
}

/** The stored default view; a value naming none of the three views reads as auto. */
function readDefaultView(): WorkspaceGitView {
  const stored = readStored(DEFAULT_VIEW_KEY)
  return stored === 'unified' || stored === 'split' ? stored : 'auto'
}

/** One stored flag; absent or unreadable storage reads as the given default. */
function readFlag(key: string, fallback: boolean): boolean {
  const stored = readStored(key)
  return stored === undefined ? fallback : stored === '1'
}

/** Browser-local preferences of the 变更 page; one handle per plugin fiber. */
export interface WorkspaceGitPrefs {
  /** The generated-file filter's default, shared by the settings card and the page. */
  readonly hideGenerated: ObservableSnapshot<boolean>
  /** The file tree column's width in pixels. */
  readonly treeWidth: ObservableSnapshot<number>
  /** The diff view the page opens with. */
  readonly defaultView: ObservableSnapshot<WorkspaceGitView>
  /** Whether long diff lines wrap by default. */
  readonly defaultWrap: ObservableSnapshot<boolean>
  /** Whether a commit is followed by a push hint while the branch is ahead of its upstream. */
  readonly pushHint: ObservableSnapshot<boolean>
  /** Store the generated-file filter's default. @param value - whether generated files start hidden. */
  setHideGenerated(value: boolean): void
  /** Store the file tree column's width. @param width - column width in pixels. */
  setTreeWidth(width: number): void
  /** Store the opening diff view. @param view - the view the page opens with. */
  setDefaultView(view: WorkspaceGitView): void
  /** Store whether long lines wrap by default. @param value - whether lines wrap. */
  setDefaultWrap(value: boolean): void
  /** Store whether a commit is followed by a push hint. @param value - whether the hint shows. */
  setPushHint(value: boolean): void
}

/**
 * Create the page's browser-local preferences from their stored values.
 * @returns the preference sources and their writers.
 */
export function createWorkspaceGitPrefs(): WorkspaceGitPrefs {
  const hideGenerated = createSnapshotStore<boolean>(readHideGenerated())
  const treeWidth = createSnapshotStore<number>(readTreeWidth())
  const defaultView = createSnapshotStore<WorkspaceGitView>(readDefaultView())
  const defaultWrap = createSnapshotStore<boolean>(readFlag(DEFAULT_WRAP_KEY, true))
  const pushHint = createSnapshotStore<boolean>(readFlag(PUSH_HINT_KEY, true))
  const flag = (store: { set(value: boolean): void }, key: string) => (value: boolean): void => {
    writeStored(key, value ? '1' : '0')
    store.set(value)
  }
  return {
    hideGenerated, treeWidth, defaultView, defaultWrap, pushHint,
    setHideGenerated: flag(hideGenerated, HIDE_GENERATED_KEY),
    setDefaultWrap: flag(defaultWrap, DEFAULT_WRAP_KEY),
    setPushHint: flag(pushHint, PUSH_HINT_KEY),
    setTreeWidth(width) {
      writeStored(TREE_WIDTH_KEY, String(width))
      treeWidth.set(width)
    },
    setDefaultView(view) {
      writeStored(DEFAULT_VIEW_KEY, view)
      defaultView.set(view)
    },
  }
}

/**
 * Remove every workspace's viewed-file marks; storage failures leave the remaining marks as they are.
 * @returns how many workspaces' marks went.
 */
export function clearViewedMarks(): number {
  let removed = 0
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key !== null && key.startsWith(VIEWED_PREFIX)) keys.push(key)
    }
    for (const key of keys) { localStorage.removeItem(key); removed += 1 }
  } catch (_storageUnavailable) { /* storage unavailable: the marks that remain stay */ return removed }
  return removed
}
