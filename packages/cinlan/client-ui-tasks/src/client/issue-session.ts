/**
 * Issue-to-session opening: an issue's linked Session opens again while it still
 * exists; otherwise a new Session starts in the repository's directory and
 * becomes the issue's link. The plugin body supplies every dependency as plain
 * data or a callback, so the decision is testable without a Context.
 */
import type { TasksIssue, TasksIssueLink, TasksIssueLinkRequest, TasksIssueLinkWrite, TasksRepoPath } from '@cinlan/clh-cinlan-tasks/types'

/** How an issue's work opens: continue the linked Session when there is one, or always start a new one. */
export type IssueOpenMode = 'linked' | 'new'

/** What opening an issue's work did. */
export type IssueOpenOutcome = 'resumed' | 'started' | 'unmapped'

/** Which issue opens where: the forge and repository, and the registered workspace when the page knows it. */
export interface IssueTarget {
  readonly provider: 'github' | 'gitlab' | 'gitee'
  readonly repo: string
  /** The workspace whose directory hosts the repository; absent when only the path table can name it. */
  readonly workspaceId?: string | undefined
}

/** One workspace row the opener reads: its id, its directory, and the Sessions it holds. */
export interface IssueWorkspace {
  readonly workspaceId: string
  readonly path: string
  readonly sessionIds: readonly string[]
}

/** What the opener needs; every member is plain data or a callback. */
export interface IssueSessionDeps {
  /** The repository path table as the settings hold it now. */
  readonly repoPaths: () => readonly TasksRepoPath[]
  /** Read the links of the listed issues. */
  readonly listLinks: (issues: readonly TasksIssueLinkRequest[]) => Promise<readonly TasksIssueLink[]>
  /** Remove one issue's link. */
  readonly forgetLink: (issue: TasksIssueLinkRequest) => Promise<boolean>
  /** Record one issue's link, replacing an earlier one. */
  readonly link: (write: TasksIssueLinkWrite) => Promise<TasksIssueLink>
  /** Whether a Session still exists in the client's Session list. */
  readonly sessionExists: (sessionId: string) => boolean
  /** Select a Session and show its Conversation. */
  readonly openSession: (sessionId: string) => void
  /** The workspace list and creator; undefined without the workspace service. */
  readonly workspaces: {
    readonly list: () => readonly IssueWorkspace[]
    readonly create: (path: string) => Promise<string>
  } | undefined
  /** Start a Session in a workspace with the composer carrying the issue. */
  readonly startSession: (workspaceId: string, prompt: string) => void
  /** The Session the main view shows, and its change notifications. */
  readonly mounted: {
    getSnapshot(): string | undefined
    subscribe(listener: () => void): () => void
  }
  /** The composer text an issue's new Session opens with. */
  readonly prompt: (issue: TasksIssue, repo: string) => string
  /** How long to wait for the main view to name the started Session; two seconds unless given. */
  readonly settleMs?: number | undefined
}

/**
 * Whether two Host paths name the same directory: separators and a trailing slash aside, compared case-insensitively as Windows does.
 * @param left - one Host path.
 * @param right - the other Host path.
 * @returns whether both name one directory.
 */
export function sameDirectory(left: string, right: string): boolean {
  const normalize = (path: string): string => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return normalize(left) === normalize(right)
}

/** The default wait for the main view to name a started Session. */
const SETTLE_MS = 2000

/**
 * Resolve the Session the main view shows after a start: the newly selected
 * Session, or, once the wait passes, the Session shown before when it belongs
 * to the workspace (the start reused the Session already on screen).
 * @param deps - the opener dependencies.
 * @param workspaceId - the workspace the Session starts in.
 * @param start - submits the start once the selection is watched.
 * @returns the started or reused Session id; undefined when the view names none.
 */
function settleStarted(deps: IssueSessionDeps, workspaceId: string, start: () => void): Promise<string | undefined> {
  const before = deps.mounted.getSnapshot()
  return new Promise((resolve) => {
    let done = false
    let unsubscribe = (): void => {}
    const finish = (sessionId: string | undefined): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      unsubscribe()
      resolve(sessionId)
    }
    const check = (): void => {
      const shown = deps.mounted.getSnapshot()
      if (shown !== undefined && shown !== before) finish(shown)
    }
    unsubscribe = deps.mounted.subscribe(check)
    const timer = setTimeout(() => {
      const reused = before !== undefined
        && (deps.workspaces?.list() ?? []).some(row => row.workspaceId === workspaceId && row.sessionIds.includes(before))
      finish(reused ? before : undefined)
    }, deps.settleMs ?? SETTLE_MS)
    start()
    check()
  })
}

/**
 * Open an issue's work: its linked Session again when the mode allows one and
 * it still exists, else a new Session that becomes the link.
 * @param deps - the opener dependencies.
 * @param issue - the issue whose work opens.
 * @param target - the forge, the repository, and the workspace when the page knows it.
 * @param mode - whether a linked Session may be continued.
 * @returns whether a linked Session resumed, a new Session started, or no directory is mapped.
 */
export async function openIssueSession(
  deps: IssueSessionDeps, issue: TasksIssue, target: IssueTarget, mode: IssueOpenMode,
): Promise<IssueOpenOutcome> {
  const coordinates: TasksIssueLinkRequest = { provider: target.provider, repo: target.repo, number: issue.number }
  if (mode === 'linked') {
    const [link] = await deps.listLinks([coordinates])
    if (link !== undefined) {
      if (deps.sessionExists(link.sessionId)) {
        deps.openSession(link.sessionId)
        return 'resumed'
      }
      // A link to a Session that is gone names nothing to continue.
      await deps.forgetLink(coordinates)
    }
  }
  let workspaceId = target.workspaceId
  if (workspaceId === undefined) {
    const mapping = deps.repoPaths().find(row => row.repo === target.repo)
    if (mapping === undefined || deps.workspaces === undefined) return 'unmapped'
    const existing = deps.workspaces.list().find(row => sameDirectory(row.path, mapping.path))
    workspaceId = existing !== undefined ? existing.workspaceId : await deps.workspaces.create(mapping.path)
  }
  const host: string = workspaceId
  const started = await settleStarted(deps, host, () => { deps.startSession(host, deps.prompt(issue, target.repo)) })
  // A Session whose id the view never named still started; it only stays unlinked.
  if (started === undefined) return 'started'
  await deps.link({ ...coordinates, sessionId: started, title: issue.title })
  return 'started'
}
