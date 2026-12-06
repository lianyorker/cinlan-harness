/**
 * The tasks main panel: GitHub issue browsing across the registered
 * workspaces. The list renders as a table (number, title with context,
 * assignee avatars, state badge, updated instant) with a sticky header; the
 * toolbar edits the raw GitHub search query structurally through preset
 * chips, facet filters, and full qualifier syntax. Read-only in this slice;
 * the start-work affordance is present but disabled until the
 * session-creation slice lands.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type {
  TasksActivityEntry, TasksAuthStatus, TasksGiteeStatus, TasksGitlabStatus, TasksIssue,
  TasksIssueChoices, TasksIssueLink, TasksIssueLinkRequest, TasksMergeRequestPage,
  TasksIssueComment, TasksIssueDetail, TasksIssuePage, TasksIssueUpdateRequest, TasksSource,
} from '@cinlan/clh-cinlan-tasks/types'
import {
  Checkbox,
  IconChevronDownOutlineRegular,
  Menu,
  IconCloseCircleFillRegular,
  IconPlusOutlineRegular,
  IconRefreshOutlineRegular,
  IconRightUpOutlineRegular,
  IconSearchOutlineRegular,
  IconWarningTriangleOutlineRegular,
  Tooltip,
} from '@cinlan/clh-client-ui-primitives/client'
import { TextSearchIndex } from '@cinlan/clh-util-text-search'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import type { InjectFace, PropsLocale } from '@cinlan/clh-client-ui-slots/client'
import { TasksIssueDetail as TasksIssueDetailPage } from './TasksIssueDetail.tsx'
import type { TasksPanelSettings } from './tasks-settings.ts'
import type { IssueOpenMode, IssueOpenOutcome, IssueTarget } from './issue-session.ts'
import { NS } from './locales.ts'
import {
  clearSelection,
  firstProvider,
  initialQuery,
  initialSelection,
  readSelection,
  reconcileSelection,
  writeSelection,
  type Selection,
  type TasksProvider,
} from './repos-selection.ts'
import { parseTaskQuery, sameTaskQuery, withQualifier } from './task-query.ts'
import css from './TasksPage.module.css'

/** Host default when a request carries no query; the preset chips target it. */
const DEFAULT_QUERY = 'is:issue is:open'

/** Query each GitHub and GitLab preset chip writes; ids pair with the preset.* locale keys. */
const PRESETS: readonly { readonly id: 'open' | 'assigned' | 'all'; readonly query: string }[] = [
  { id: 'open', query: DEFAULT_QUERY },
  { id: 'assigned', query: 'is:issue is:open assignee:@me' },
  { id: 'all', query: 'is:issue' },
]

/** Gitee's own preset chips: its issue states are four, not two. */
const GITEE_PRESETS: readonly { readonly id: 'open' | 'progressing' | 'closed' | 'rejected'; readonly query: string }[] = [
  { id: 'open', query: DEFAULT_QUERY },
  { id: 'progressing', query: 'is:issue state:progressing' },
  { id: 'closed', query: 'is:issue is:closed' },
  { id: 'rejected', query: 'is:issue state:rejected' },
]

/** Registration-side business face of the tasks page. */
export interface TasksInjected {
  /** Read the Host gh CLI's installation and authentication facts. */
  readonly loadAuthStatus: () => Promise<TasksAuthStatus>
  /** Read the configured GitLab API's reachability and token facts. */
  readonly loadGitlabStatus: () => Promise<TasksGitlabStatus>
  /** Read the configured Gitee API's reachability and token facts. */
  readonly loadGiteeStatus: () => Promise<TasksGiteeStatus>
  /** Detect every registered workspace's task sources on both forges. */
  readonly loadSources: () => Promise<readonly TasksSource[]>
  /** Read one page of GitLab project merge requests. */
  readonly listMergeRequests: (repos: readonly string[], state: 'opened' | 'closed' | 'all', page: number) => Promise<TasksMergeRequestPage>
  /** Read one page of the open issues assigned to the signed-in account across every repository. */
  readonly listAssigned: (provider: 'github' | 'gitlab', page: number) => Promise<TasksIssuePage>
  /** Read one page of the selected repositories' issues under a raw search query. */
  readonly loadIssues: (provider: TasksProvider, repos: readonly string[], page: number, query: string) => Promise<TasksIssuePage>
  /** Read one issue with its body and comment discussion. */
  readonly loadIssue: (provider: TasksProvider, repo: string, number: string) => Promise<TasksIssueDetail>
  /** Create one issue on one repository; the created issue returns as the list reports it. */
  readonly createIssue: (provider: TasksProvider, repo: string, title: string, body: string) => Promise<TasksIssue>
  /**
   * Open an issue's work: the linked Session when it still exists, else a new one in the
   * repository's directory that becomes the link.
   */
  readonly openIssueSession: (
    issue: TasksIssue, target: IssueTarget, mode: IssueOpenMode,
  ) => Promise<IssueOpenOutcome>
  /** Read the issue-to-session links of the listed issues. */
  readonly listIssueLinks: (issues: readonly TasksIssueLinkRequest[]) => Promise<readonly TasksIssueLink[]>
  /** Read the repository's selectable assignees and labels. */
  readonly loadChoices: (provider: TasksProvider, repo: string) => Promise<TasksIssueChoices>
  /** Read the issue's timeline. */
  readonly loadActivity: (provider: TasksProvider, repo: string, number: string) => Promise<readonly TasksActivityEntry[]>
  /** Edit the issue's title, body, or state. */
  readonly updateIssue: (request: TasksIssueUpdateRequest) => Promise<TasksIssue>
  /** Replace the issue's assignees. */
  readonly setAssignees: (provider: TasksProvider, repo: string, number: string, values: readonly string[]) => Promise<TasksIssue>
  /** Replace the issue's labels. */
  readonly setLabels: (provider: TasksProvider, repo: string, number: string, values: readonly string[]) => Promise<TasksIssue>
  /** Add one comment. */
  readonly addComment: (provider: TasksProvider, repo: string, number: string, body: string) => Promise<TasksIssueComment>
  hooks: {
    /**
     * The settings and preferences the page follows: visible providers, the default provider,
     * token variable names, and the viewing defaults.
     */
    panel: ObservableSnapshot<TasksPanelSettings>
  }
}

/** Full props of the tasks main panel. */
export type TasksPageProps = PropsLocale<typeof NS> & InjectFace<TasksInjected>

/** Load phase of one independent region; regions fail and retry separately. */
type Phase = 'loading' | 'ready' | 'error'

interface SourcesState {
  readonly phase: Phase
  readonly sources: readonly TasksSource[]
  readonly error?: string
}

interface IssuesState {
  readonly phase: Phase
  readonly page: TasksIssuePage | undefined
  readonly error?: string
}

type Translate = (key: never, vars?: Record<string, unknown>) => string

/** Compact relative instant such as a minutes-ago phrase; falls back to a short date beyond a week. */
function relativeTime(iso: string, t: Translate): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000))
  if (seconds < 60) return t('time.now' as never)
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('time.minutes' as never, { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hours' as never, { count: hours })
  const days = Math.floor(hours / 24)
  if (days < 7) return t('time.days' as never, { count: days })
  const date = new Date(then)
  const two = (value: number): string => String(value).padStart(2, '0')
  return date.getFullYear() + '-' + two(date.getMonth() + 1) + '-' + two(date.getDate())
}

/** Up to three assignee avatars with an overflow count; an initial when no URL. */
function AvatarStack({ logins, avatars }: {
  readonly logins: readonly string[]
  readonly avatars: readonly string[] | undefined
}): ReactNode {
  if (logins.length === 0) return <span className={css.avatarNone} aria-hidden>—</span>
  const shown = logins.slice(0, 3)
  return (
    <span className={css.avatarStack}>
      {shown.map((login, index) => {
        const url = avatars?.[index]
        return url !== undefined
          ? <img key={login} className={css.avatar} src={url} alt={login} title={login} loading="lazy" />
          : <span key={login} className={css.avatarInitial} title={login}>{login.slice(0, 1).toUpperCase()}</span>
      })}
      {logins.length > 3 && <span className={css.avatarMore}>+{logins.length - 3}</span>}
    </span>
  )
}

/** State badge with a leading dot: open, progressing, closed, or rejected. */
function StateBadge({ state, t }: { readonly state: string; readonly t: Translate }): ReactNode {
  const closed = state === 'closed'
  const progressing = state === 'progressing'
  const rejected = state === 'rejected'
  const className = closed ? css.stateClosed : progressing ? css.stateProgressing : rejected ? css.stateRejected : css.stateOpen
  const label = closed
    ? t('state.closed' as never)
    : progressing
      ? t('state.progressing' as never)
      : rejected
        ? t('state.rejected' as never)
        : t('state.open' as never)
  return (
    <span className={className}>
      <span className={css.stateDot} aria-hidden />
      {label}
    </span>
  )
}

/** One issue row of the table: cells match the sticky header's columns; the whole row opens the issue's detail. */
function IssueRow({ issue, repo, linked, t, onOpen, onStart }: {
  readonly issue: TasksIssue
  readonly repo: string
  /** Whether a Session is linked to the issue; the row then offers to continue it. */
  readonly linked: boolean
  readonly t: Translate
  readonly onOpen: () => void
  readonly onStart: (mode: IssueOpenMode) => void
}): ReactNode {
  return (
    <div
      className={css.row}
      role="row"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') onOpen() }}
    >
      <span className={css.cellNumber} role="cell">#{issue.number}</span>
      <div className={css.cellTitle} role="cell">
        <div className={css.issueTitleLine}>
          <span className={css.issueTitle} title={issue.title}>{issue.title}</span>
          {issue.labels.slice(0, 3).map(label => (
            <span key={label} className={css.issueLabel}>{label}</span>
          ))}
        </div>
        <div className={css.issueMeta}>
          <span>{repo}</span>
          {issue.author !== undefined && <span>{issue.author}</span>}
          {issue.comments > 0 && <span>{t('issue.comments' as never, { count: issue.comments })}</span>}
        </div>
      </div>
      <span className={css.cellAssignees} role="cell">
        <AvatarStack logins={issue.assignees} avatars={issue.assigneeAvatars} />
      </span>
      <span className={css.cellState} role="cell">
        <StateBadge state={issue.state} t={t} />
      </span>
      <span className={css.cellUpdated} role="cell">{relativeTime(issue.updatedAt, t)}</span>
      <span className={css.cellActions} role="cell">
        {linked ? (
          <>
            <Tooltip label={t('issue.resumeHint' as never)}>
              <button
                type="button"
                className={css.startButton}
                onClick={(event) => { event.stopPropagation(); onStart('linked') }}
              >
                {t('issue.resume' as never)}
              </button>
            </Tooltip>
            <Tooltip label={t('issue.startNewHint' as never)}>
              <button
                type="button"
                className={css.startButton}
                onClick={(event) => { event.stopPropagation(); onStart('new') }}
              >
                {t('issue.startNew' as never)}
              </button>
            </Tooltip>
          </>
        ) : (
          <Tooltip label={t('issue.startHint' as never)}>
            <button
              type="button"
              className={css.startButton}
              onClick={(event) => { event.stopPropagation(); onStart('linked') }}
            >
              {t('issue.start' as never)}
            </button>
          </Tooltip>
        )}
        <a
          className={css.openLink}
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          aria-label={t('issue.openBrowser' as never)}
          title={t('issue.openBrowser' as never)}
          onClick={(event) => { event.stopPropagation() }}
        >
          <IconRightUpOutlineRegular size={14} />
        </a>
      </span>
    </div>
  )
}

/** One facet section of the filter popover: values with counts and checkboxes. */
function FilterSection({ title, entries, selected, onToggle, exclusive }: {
  readonly title: string
  readonly entries: readonly (readonly [string, number])[]
  readonly selected: readonly string[]
  readonly onToggle: (value: string) => void
  readonly exclusive: boolean
}): ReactNode {
  if (entries.length === 0) return null
  return (
    <div className={css.filterSection}>
      <div className={css.filterSectionTitle}>{title}</div>
      {entries.map(([value, count]) => (
        <Checkbox
          key={value}
          checked={exclusive ? selected[0] === value : selected.includes(value)}
          onChange={() => { onToggle(value) }}
          label={value + ' (' + count + ')'}
        />
      ))}
    </div>
  )
}

/** Shimmer placeholder rows while one issue page loads. */
function SkeletonRows({ t }: { readonly t: Translate }): ReactNode {
  return (
    <div className={css.skeleton} role="status" aria-label={t('skeleton.aria' as never)}>
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} className={css.skeletonRow} aria-hidden>
          <span className={css.skeletonNumber} />
          <span className={css.skeletonTitle} />
          <span className={css.skeletonAvatars} />
          <span className={css.skeletonState} />
          <span className={css.skeletonUpdated} />
        </div>
      ))}
    </div>
  )
}

/** Windowed page numbers with gaps: first, last, and neighbours of the current page. */
function pageWindow(current: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const wanted = [1, 2, current - 1, current, current + 1, total - 1, total]
    .filter(page => page >= 1 && page <= total)
  const unique = [...new Set(wanted)].sort((left, right) => left - right)
  const out: (number | 'gap')[] = []
  let previous = 0
  for (const page of unique) {
    if (page - previous > 1) out.push('gap')
    out.push(page)
    previous = page
  }
  return out
}

/** Counted facet values from the current page's issues, alphabetical. */
function facetValues(issues: readonly TasksIssue[]): {
  readonly authors: readonly (readonly [string, number])[]
  readonly labels: readonly (readonly [string, number])[]
  readonly assignees: readonly (readonly [string, number])[]
} {
  const count = (values: Iterable<string>): readonly (readonly [string, number])[] => {
    const counts = new Map<string, number>()
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
    return [...counts.entries()].sort((left, right) => left[0].localeCompare(right[0]))
  }
  return {
    authors: count(issues.flatMap(issue => issue.author === undefined ? [] : [issue.author])),
    labels: count(issues.flatMap(issue => issue.labels)),
    assignees: count(issues.flatMap(issue => issue.assignees)),
  }
}

/**
 * The tasks page body: auth guidance when the CLI chain is broken, source
 * chips for the ready workspaces, the query toolbar with preset chips, facet
 * filters, and the search box, per-source error rows, and the selected
 * repository's paged issue table.
 * @param props - injected loaders and the namespace-bound translate.
 * @returns the page element.
 */
export function TasksPage({
  usePanel,
  loadAuthStatus,
  loadGitlabStatus,
  loadGiteeStatus,
  loadSources,
  loadIssues,
  loadIssue,
  createIssue,
  openIssueSession,
  listIssueLinks,
  listMergeRequests,
  listAssigned,
  loadChoices, loadActivity, updateIssue, setAssignees, setLabels, addComment, t,
}: TasksPageProps): ReactNode {
  const panel = usePanel(snapshot => snapshot)
  const visibleProviders = usePanel(snapshot => snapshot.visibleProviders)
  const defaultProvider = usePanel(snapshot => snapshot.defaultProvider)
  const rememberRepos = usePanel(snapshot => snapshot.rememberRepos)
  const [auth, setAuth] = useState<TasksAuthStatus | undefined>(undefined)
  const [authError, setAuthError] = useState<string | undefined>(undefined)
  const [sourcesState, setSourcesState] = useState<SourcesState>({ phase: 'loading', sources: [] })
  const [selection, setSelection] = useState<Selection>(() => initialSelection(rememberRepos ? readSelection() : undefined, panel))
  const [gitlab, setGitlab] = useState<TasksGitlabStatus | undefined>(undefined)
  const [gitlabError, setGitlabError] = useState<string | undefined>(undefined)
  const [gitee, setGitee] = useState<TasksGiteeStatus | undefined>(undefined)
  const [giteeError, setGiteeError] = useState<string | undefined>(undefined)
  const { provider, repos: selectedRepos } = selection
  const githubVisible = visibleProviders.includes('github')
  const [reposOpen, setReposOpen] = useState(false)
  const [repoSearch, setRepoSearch] = useState('')
  const [page, setPage] = useState(1)
  const openingQuery = initialQuery(panel.defaultStatus, selection.provider)
  const [query, setQuery] = useState(openingQuery)
  const [draft, setDraft] = useState(openingQuery)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [issuesState, setIssuesState] = useState<IssuesState>({ phase: 'loading', page: undefined })
  const [viewedIssue, setViewedIssue] = useState<TasksIssue | undefined>(undefined)
  const [createOpen, setCreateOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createBody, setCreateBody] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | undefined>(undefined)
  const [refreshTick, setRefreshTick] = useState(0)
  // GitLab shows merge requests beside issues; the assigned view lists what the account is assigned to across every repository.
  const [listView, setListView] = useState<'issues' | 'mergeRequests'>('issues')
  const [assignedOnly, setAssignedOnly] = useState(false)
  const [mergeRequests, setMergeRequests] = useState<{ phase: 'loading' | 'ready' | 'error'; page?: TasksMergeRequestPage; error?: string }>({ phase: 'loading' })
  // The repository whose issue could not open a Session because no local directory is mapped to it.
  const [unmappedRepo, setUnmappedRepo] = useState<string | undefined>(undefined)
  // The issue-to-session links of the listed issues, keyed by forge, repository, and number.
  const [links, setLinks] = useState<ReadonlyMap<string, TasksIssueLink>>(() => new Map())
  // The text of a failed Session open.
  const [openError, setOpenError] = useState<string | undefined>(undefined)

  const refresh = useCallback((): void => {
    setRefreshTick(tick => tick + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    setAuth(undefined)
    setAuthError(undefined)
    loadAuthStatus().then(
      (status) => { if (!cancelled) setAuth(status) },
      (error: unknown) => { if (!cancelled) setAuthError(error instanceof Error ? error.message : String(error)) },
    )
    return () => { cancelled = true }
  }, [loadAuthStatus, refreshTick])

  useEffect(() => {
    let cancelled = false
    setGitlab(undefined)
    setGitlabError(undefined)
    loadGitlabStatus().then(
      (status) => { if (!cancelled) setGitlab(status) },
      (error: unknown) => { if (!cancelled) setGitlabError(error instanceof Error ? error.message : String(error)) },
    )
    return () => { cancelled = true }
  }, [loadGitlabStatus, refreshTick])

  useEffect(() => {
    let cancelled = false
    setGitee(undefined)
    setGiteeError(undefined)
    loadGiteeStatus().then(
      (status) => { if (!cancelled) setGitee(status) },
      (error: unknown) => { if (!cancelled) setGiteeError(error instanceof Error ? error.message : String(error)) },
    )
    return () => { cancelled = true }
  }, [loadGiteeStatus, refreshTick])

  useEffect(() => {
    let cancelled = false
    setSourcesState({ phase: 'loading', sources: [] })
    loadSources().then(
      (sources) => {
        if (cancelled) return
        setSourcesState({ phase: 'ready', sources })
        setSelection(current => reconcileSelection(current, sources))
      },
      (error: unknown) => {
        if (!cancelled) setSourcesState({ phase: 'error', sources: [], error: error instanceof Error ? error.message : String(error) })
      },
    )
    return () => { cancelled = true }
  }, [loadSources, refreshTick])

  useEffect(() => {
    if (!assignedOnly && selectedRepos.length === 0) {
      setIssuesState({ phase: 'ready', page: undefined })
      return
    }
    let cancelled = false
    setIssuesState({ phase: 'loading', page: undefined })
    if (assignedOnly) {
      listAssigned(provider === 'gitlab' ? 'gitlab' : 'github', page).then(
        (result) => { if (!cancelled) setIssuesState({ phase: 'ready', page: result }) },
        (error: unknown) => { if (!cancelled) setIssuesState({ phase: 'error', page: undefined, error: error instanceof Error ? error.message : String(error) }) },
      )
      return () => { cancelled = true }
    }
    const repos = selectedRepos
    loadIssues(provider, repos, page, query).then(
      (result) => { if (!cancelled) setIssuesState({ phase: 'ready', page: result }) },
      (error: unknown) => {
        if (!cancelled) setIssuesState({ phase: 'error', page: undefined, error: error instanceof Error ? error.message : String(error) })
      },
    )
    return () => { cancelled = true }
  }, [loadIssues, listAssigned, assignedOnly, provider, selectedRepos, page, query, refreshTick])

  useEffect(() => {
    if (provider !== 'gitlab' || listView !== 'mergeRequests' || selectedRepos.length === 0) return
    let cancelled = false
    setMergeRequests({ phase: 'loading' })
    listMergeRequests(selectedRepos, 'opened', page).then(
      (result) => { if (!cancelled) setMergeRequests({ phase: 'ready', page: result }) },
      (error: unknown) => { if (!cancelled) setMergeRequests({ phase: 'error', error: error instanceof Error ? error.message : String(error) }) },
    )
    return () => { cancelled = true }
  }, [listMergeRequests, provider, listView, selectedRepos, page, refreshTick])

  const readySources = useMemo(
    () => sourcesState.sources.filter(source => source.state === 'ready' && source.repo !== undefined),
    [sourcesState.sources],
  )
  const brokenSources = useMemo(
    () => sourcesState.sources.filter(source => source.state !== 'ready'),
    [sourcesState.sources],
  )
  const totalCount = sourcesState.sources.length

  // An empty request query is the Host's open-issues default, so preset
  // matching and the empty-filter distinction both read it through this lens.
  const effectiveQuery = query.trim() === '' ? DEFAULT_QUERY : query
  const parsed = useMemo(() => parseTaskQuery(effectiveQuery), [effectiveQuery])
  const activePreset = useMemo(
    () => PRESETS.find(preset => sameTaskQuery(effectiveQuery, preset.query))?.id,
    [effectiveQuery],
  )
  const filtered = !sameTaskQuery(effectiveQuery, DEFAULT_QUERY)
  const facets = useMemo(
    () => facetValues(issuesState.page?.issues ?? []),
    [issuesState.page],
  )
  const activeFacetCount = parsed.authors.length + parsed.labels.length + (parsed.assignee !== null ? 1 : 0)

  const providerSources = useMemo(
    () => readySources.filter(source => source.provider === provider),
    [readySources, provider],
  )
  const availableRepos = useMemo(
    () => providerSources.flatMap(source => source.repo ?? []),
    [providerSources],
  )
  const repoSearchIndex = useMemo(
    () => new TextSearchIndex(providerSources, source => ({ fuzzy: [source.title], substring: [source.repo] })),
    [providerSources],
  )
  const filteredSources = useMemo(
    () => repoSearch.trim() === '' ? providerSources : repoSearchIndex.search(repoSearch),
    [repoSearch, repoSearchIndex, providerSources],
  )
  const anchorLabel = selectedRepos.length === 1
    ? providerSources.find(source => source.repo === selectedRepos[0])?.title ?? selectedRepos[0]
    : selectedRepos.length === 0
      ? t('repos.noneSelected' as never)
      : t('repos.selected' as never, { count: selectedRepos.length })

  // A provider the settings hid cannot stay on screen: the page moves to the default provider, else the first visible one.
  useEffect(() => {
    if (visibleProviders.includes(selection.provider)) return
    const next = visibleProviders.includes(defaultProvider) ? defaultProvider : firstProvider(visibleProviders)
    const first = readySources.find(source => source.provider === next && source.repo !== undefined)?.repo
    setSelection({ provider: next, repos: first === undefined ? [] : [first] })
    setPage(1)
  }, [visibleProviders, defaultProvider, selection.provider, readySources])

  // The stored selection follows the page while remembering is on; turning it off forgets what was stored.
  useEffect(() => {
    if (rememberRepos) writeSelection(selection)
    else clearSelection()
  }, [selection, rememberRepos])

  const changeRepos = (next: readonly string[]): void => {
    setSelection(current => ({ ...current, repos: next }))
    setPage(1)
  }

  const switchProvider = (next: TasksProvider): void => {
    if (next === provider) return
    const first = readySources.find(source => source.provider === next && source.repo !== undefined)?.repo
    setSelection({ provider: next, repos: first === undefined ? [] : [first] })
    setPage(1)
  }

  const onRepoSelect = (id: string): void => {
    if (id === 'repos:all') {
      changeRepos(availableRepos)
      return
    }
    if (id === 'repos:none') {
      changeRepos([])
      return
    }
    changeRepos(selectedRepos.includes(id) ? selectedRepos.filter(repo => repo !== id) : [...selectedRepos, id])
  }

  const applyQuery = (next: string): void => {
    setQuery(next)
    setDraft(next === DEFAULT_QUERY ? '' : next)
    setPage(1)
  }

  const commitDraft = (): void => {
    const next = draft.trim()
    const committed = query === DEFAULT_QUERY ? '' : query
    // An unchanged blur (focus touring through the toolbar) must not reset the page.
    if (next === committed) return
    applyQuery(next)
  }

  const clearSearch = (): void => {
    setDraft('')
    applyQuery('')
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') commitDraft()
  }

  const toggleFacet = (key: 'authors' | 'labels', value: string): void => {
    const current = key === 'authors' ? parsed.authors : parsed.labels
    const next = current.includes(value) ? current.filter(entry => entry !== value) : [...current, value]
    applyQuery(withQualifier(query, key, next))
  }

  const toggleAssignee = (value: string): void => {
    applyQuery(withQualifier(query, 'assignee', parsed.assignee === value ? null : value))
  }

  const clearFacets = (): void => {
    let next = withQualifier(query, 'authors', [])
    next = withQualifier(next, 'labels', [])
    next = withQualifier(next, 'assignee', null)
    applyQuery(next)
  }

  /** The link of one listed issue; undefined when none is recorded or its repository is not known. */
  const linkOf = (issue: TasksIssue): TasksIssueLink | undefined => {
    const repo = issue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? undefined : undefined)
    return repo === undefined ? undefined : links.get(provider + ':' + repo + '#' + issue.number)
  }

  // The links follow the listed issues; a failed read leaves every row offering a new Session.
  useEffect(() => {
    const targets = (issuesState.page?.issues ?? []).flatMap((issue) => {
      const repo = issue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? undefined : undefined)
      return repo === undefined ? [] : [{ provider, repo, number: issue.number }]
    })
    let cancelled = false
    if (targets.length === 0) {
      setLinks(new Map())
      return
    }
    listIssueLinks(targets).then(
      (found) => { if (!cancelled) setLinks(new Map(found.map(link => [provider + ':' + link.repo + '#' + link.number, link]))) },
      (error: unknown) => {
        if (cancelled) return
        // The links could not be read; the rows fall back to starting new Sessions.
        setOpenError(error instanceof Error ? error.message : String(error))
        setLinks(new Map())
      },
    )
    return () => { cancelled = true }
  }, [listIssueLinks, provider, selectedRepos, issuesState.page])

  /**
   * Open an issue's work: a detected workspace hosts the Session directly, a mapped
   * repository in its directory, and a linked Session again unless a new one is asked for.
   */
  const startIssue = (issue: TasksIssue, mode: IssueOpenMode): void => {
    const repo = issue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? undefined : undefined)
    if (repo === undefined) return
    const source = sourcesState.sources.find(entry => entry.repo === repo && entry.provider === provider)
    setUnmappedRepo(undefined)
    setOpenError(undefined)
    void openIssueSession(issue, { provider, repo, ...(source === undefined ? {} : { workspaceId: source.workspaceId }) }, mode).then(
      (outcome) => { if (outcome === 'unmapped') setUnmappedRepo(repo) },
      (error: unknown) => { setOpenError(error instanceof Error ? error.message : String(error)) },
    )
  }

  /** Show one issue's detail page; the page owns its own loading. */
  const openDetail = (issue: TasksIssue): void => {
    const repo = issue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? undefined : undefined)
    if (repo === undefined) return
    setViewedIssue(issue)
  }

  const closeDetail = (): void => {
    setViewedIssue(undefined)
  }

  /** Title of the workspace that owns the viewed issue's repository. */
  const viewedWorkspaceTitle = viewedIssue === undefined
    ? undefined
    : sourcesState.sources.find(source =>
      source.provider === provider && source.repo === (viewedIssue.repo ?? selectedRepos[0]))?.title

  const createTarget = selectedRepos[0]

  const submitCreate = (): void => {
    if (createTarget === undefined) return
    const title = createTitle.trim()
    if (title.length === 0 || creating) return
    setCreating(true)
    setCreateError(undefined)
    createIssue(provider, createTarget, title, createBody).then(
      () => {
        setCreating(false)
        setCreateOpen(false)
        setCreateTitle('')
        setCreateBody('')
        setPage(1)
        refresh()
      },
      (error: unknown) => {
        setCreating(false)
        setCreateError(error instanceof Error ? error.message : String(error))
      },
    )
  }

  // The pager serves whichever list is on screen: the issue page or the merge-request page.
  const pagerPage = listView === 'mergeRequests' ? mergeRequests.page : issuesState.page
  const totalPages = pagerPage === undefined
    ? 1
    : Math.max(1, Math.ceil(pagerPage.totalCount / pagerPage.perPage))
  const windowedPages = useMemo(
    () => pageWindow(page, totalPages),
    [page, totalPages],
  )

  // A rate-limit refusal is guidance, not a broken panel: it names the token that raises the quota.
  const rateLimited = issuesState.phase === 'error' && (issuesState.error ?? '').includes('cinlan-tasks/rate-limited')
  const rateLimitEnv = provider === 'gitee' ? panel.giteeTokenEnv : panel.gitlabTokenEnv
  const rateLimitProvider = provider === 'gitee' ? 'Gitee' : 'GitLab'

  const showToolbar = sourcesState.phase === 'ready' && readySources.length > 0 && viewedIssue === undefined

  return (
    <div className={css.page}>
      {viewedIssue === undefined && (
        <>
          <header className={css.header}>
            <div className={css.headerTitleGroup}>
              <h1 className={css.title}>{t('title' as never)}</h1>
              <span className={css.subtitle}>
                {provider === 'gitlab'
                  ? gitlab?.authenticated === true && gitlab.account !== undefined
                    ? t('header.gitlabConnected' as never, { account: gitlab.account, host: gitlab.host })
                    : t('header.gitlabHost' as never, { host: gitlab?.host ?? 'gitlab.com' })
                  : provider === 'gitee'
                    ? gitee?.authenticated === true && gitee.account !== undefined
                      ? t('header.giteeConnected' as never, { account: gitee.account, host: gitee.host })
                      : t('header.giteeHost' as never, { host: gitee?.host ?? 'gitee.com' })
                    : auth?.authenticated === true && auth.account !== undefined
                      ? t('header.connected' as never, { account: auth.account, count: totalCount })
                      : t('header.count' as never, { count: totalCount })}
              </span>
            </div>
            <Tooltip label={t('refresh' as never)}>
              <button type="button" className={css.refreshButton} onClick={refresh} aria-label={t('refresh' as never)}>
                <IconRefreshOutlineRegular size={16} />
              </button>
            </Tooltip>
          </header>

          {githubVisible && auth !== undefined && !auth.cliInstalled && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('auth.noCliTitle' as never)}</div>
                <div className={css.noticeBody}>{t('auth.noCliBody' as never)}</div>
              </div>
            </div>
          )}
          {githubVisible && auth !== undefined && auth.cliInstalled && !auth.authenticated && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('auth.noAuthTitle' as never)}</div>
                <div className={css.noticeBody}>{t('auth.noAuthBody' as never)}</div>
              </div>
            </div>
          )}
          {unmappedRepo !== undefined && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('issue.unmappedTitle' as never)}</div>
                <div className={css.noticeBody}>{t('issue.unmappedBody' as never, { repo: unmappedRepo })}</div>
              </div>
            </div>
          )}
          {openError !== undefined && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('issue.openFailed' as never)}</div>
                <div className={css.noticeBody}>{openError}</div>
              </div>
            </div>
          )}
          {githubVisible && authError !== undefined && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('auth.probeFailed' as never)}</div>
                <div className={css.noticeBody}>{authError}</div>
              </div>
            </div>
          )}
          {provider === 'gitlab' && gitlab !== undefined && !gitlab.reachable && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitlab.unreachableTitle' as never)}</div>
                <div className={css.noticeBody}>{t('gitlab.unreachableBody' as never, { host: gitlab.host })}</div>
              </div>
            </div>
          )}
          {provider === 'gitlab' && gitlab !== undefined && gitlab.reachable && !gitlab.authenticated && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitlab.noTokenTitle' as never)}</div>
                <div className={css.noticeBody}>{t('gitlab.noTokenBody' as never, { env: panel.gitlabTokenEnv })}</div>
              </div>
            </div>
          )}
          {provider === 'gitlab' && gitlabError !== undefined && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitlab.unreachableTitle' as never)}</div>
                <div className={css.noticeBody}>{gitlabError}</div>
              </div>
            </div>
          )}
          {provider === 'gitee' && gitee !== undefined && !gitee.reachable && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitee.unreachableTitle' as never)}</div>
                <div className={css.noticeBody}>{t('gitee.unreachableBody' as never, { host: gitee.host })}</div>
              </div>
            </div>
          )}
          {provider === 'gitee' && gitee !== undefined && gitee.reachable && !gitee.authenticated && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitee.noTokenTitle' as never)}</div>
                <div className={css.noticeBody}>{t('gitee.noTokenBody' as never, { env: panel.giteeTokenEnv })}</div>
              </div>
            </div>
          )}
          {provider === 'gitee' && giteeError !== undefined && (
            <div className={css.notice}>
              <IconWarningTriangleOutlineRegular size={16} />
              <div>
                <div className={css.noticeTitle}>{t('gitee.unreachableTitle' as never)}</div>
                <div className={css.noticeBody}>{giteeError}</div>
              </div>
            </div>
          )}
        </>
      )}
      {showToolbar && (
        <div className={css.toolbar}>
          <span className={css.providerToggle} role="tablist" aria-label={t('provider.aria' as never)}>
            {visibleProviders.map(entry => (
              <button
                key={entry}
                type="button"
                role="tab"
                aria-selected={provider === entry}
                className={provider === entry ? css.providerChipActive : css.providerChip}
                onClick={() => { switchProvider(entry) }}
              >
                {t(('provider.' + entry) as never)}
              </button>
            ))}
          </span>
          {provider === 'gitlab' && (
            <span className={css.providerToggle} role="tablist" aria-label={t('list.kind' as never)}>
              <button type="button" role="tab" aria-selected={listView === 'issues'} className={listView === 'issues' ? css.providerChipActive : css.providerChip} onClick={() => { setListView('issues') }}>{t('list.issues' as never)}</button>
              <button type="button" role="tab" aria-selected={listView === 'mergeRequests'} className={listView === 'mergeRequests' ? css.providerChipActive : css.providerChip} onClick={() => { setListView('mergeRequests'); setPage(1) }}>{t('list.mergeRequests' as never)}</button>
            </span>
          )}
          {provider !== 'gitee' && (
            <button type="button" className={assignedOnly ? css.providerChipActive : css.providerChip} aria-pressed={assignedOnly} title={t('assigned.hint' as never)} onClick={() => { setAssignedOnly(current => !current); setPage(1); setListView('issues') }}>{t('assigned.toggle' as never)}</button>
          )}
          <Menu
            open={reposOpen}
            onClose={() => { setReposOpen(false); setRepoSearch('') }}
            selectedIds={selectedRepos}
            items={filteredSources.map(source => ({
              id: source.repo ?? source.workspaceId,
              label: source.title,
              title: source.repo,
            }))}
            footer={[
              { id: 'repos:all', label: t('repos.all' as never) },
              { id: 'repos:none', label: t('repos.clear' as never) },
            ]}
            onSelect={onRepoSelect}
            maxVisibleRows={10}
            search={{
              label: t('repos.search' as never),
              value: repoSearch,
              onChange: setRepoSearch,
              emptyMessage: t('repos.searchEmpty' as never),
            }}
            anchor={
              <button
                type="button"
                className={css.repoButton}
                aria-label={t('repos.aria' as never)}
                aria-haspopup="menu"
                aria-expanded={reposOpen}
                onClick={() => { setReposOpen(open => !open) }}
                title={selectedRepos.join(' ')}
              >
                <span className={css.repoLabel}>{anchorLabel}</span>
                <IconChevronDownOutlineRegular size={12} />
              </button>
            }
          />
          {!assignedOnly && listView === 'issues' && (provider === 'gitee' ? GITEE_PRESETS : PRESETS).map(preset => (
            <button
              key={preset.id}
              type="button"
              className={activePreset === preset.id ? css.presetChipActive : css.presetChip}
              aria-pressed={activePreset === preset.id}
              onClick={() => { applyQuery(preset.query) }}
            >
              {t(('preset.' + preset.id) as never)}
            </button>
          ))}
          <span className={css.filterAnchor}>
            <button
              type="button"
              className={activeFacetCount > 0 ? css.filterButtonActive : css.filterButton}
              aria-expanded={filtersOpen}
              aria-haspopup="dialog"
              onClick={() => { setFiltersOpen(open => !open) }}
            >
              {t('filter.button' as never)}
              {activeFacetCount > 0 && <span className={css.filterCount}>{activeFacetCount}</span>}
              <IconChevronDownOutlineRegular size={12} />
            </button>
            {filtersOpen && (
              <>
                <div className={css.filterBackdrop} onClick={() => { setFiltersOpen(false) }} aria-hidden />
                <div className={css.filterPopover} role="dialog" aria-label={t('filter.button' as never)}>
                  <FilterSection
                    title={t('filter.authors' as never)}
                    entries={facets.authors}
                    selected={parsed.authors}
                    onToggle={(value) => { toggleFacet('authors', value) }}
                    exclusive={false}
                  />
                  <FilterSection
                    title={t('filter.labels' as never)}
                    entries={facets.labels}
                    selected={parsed.labels}
                    onToggle={(value) => { toggleFacet('labels', value) }}
                    exclusive={false}
                  />
                  <FilterSection
                    title={t('filter.assignee' as never)}
                    entries={facets.assignees}
                    selected={parsed.assignee === null ? [] : [parsed.assignee]}
                    onToggle={toggleAssignee}
                    exclusive
                  />
                  {facets.authors.length === 0 && facets.labels.length === 0 && facets.assignees.length === 0 && (
                    <div className={css.filterEmpty}>{t('filter.empty' as never)}</div>
                  )}
                  {activeFacetCount > 0 && (
                    <button type="button" className={css.filterClear} onClick={clearFacets}>
                      {t('filter.clear' as never)}
                    </button>
                  )}
                </div>
              </>
            )}
          </span>
          <Tooltip label={t('create.open' as never)}>
            <button
              type="button"
              className={css.createButton}
              aria-label={t('create.open' as never)}
              aria-expanded={createOpen}
              onClick={() => { setCreateOpen(open => !open); setCreateError(undefined) }}
            >
              <IconPlusOutlineRegular size={14} />
            </button>
          </Tooltip>
          <div className={css.searchBox}>
            <IconSearchOutlineRegular size={14} />
            <input
              className={css.searchInput}
              type="text"
              value={draft}
              placeholder={t('search.placeholder' as never)}
              aria-label={t('search.placeholder' as never)}
              spellCheck={false}
              onChange={(event) => { setDraft(event.currentTarget.value) }}
              onKeyDown={onSearchKeyDown}
              onBlur={commitDraft}
            />
            {draft.length > 0 && (
              <button
                type="button"
                className={css.searchClear}
                onClick={clearSearch}
                aria-label={t('search.clear' as never)}
                title={t('search.clear' as never)}
              >
                <IconCloseCircleFillRegular size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {showToolbar && createOpen && (
        <div className={css.createForm}>
          <div className={css.createTarget}>
            {createTarget !== undefined
              ? t('create.target' as never, { repo: createTarget })
              : t('create.needRepo' as never)}
          </div>
          <input
            className={css.createTitleInput}
            type="text"
            value={createTitle}
            placeholder={t('create.titlePlaceholder' as never)}
            aria-label={t('create.title' as never)}
            spellCheck={false}
            maxLength={256}
            onChange={(event) => { setCreateTitle(event.currentTarget.value) }}
            onKeyDown={(event) => { if (event.key === 'Enter') submitCreate() }}
          />
          <textarea
            className={css.createBodyInput}
            rows={5}
            value={createBody}
            placeholder={t('create.bodyPlaceholder' as never)}
            aria-label={t('create.body' as never)}
            spellCheck={false}
            maxLength={65536}
            onChange={(event) => { setCreateBody(event.currentTarget.value) }}
          />
          {createError !== undefined && (
            <div className={css.createError} role="alert">{createError}</div>
          )}
          <div className={css.createActions}>
            <button
              type="button"
              className={css.createSubmit}
              disabled={creating || createTitle.trim().length === 0 || createTarget === undefined}
              onClick={submitCreate}
            >
              {creating ? t('create.submitting' as never) : t('create.submit' as never)}
            </button>
            <button
              type="button"
              className={css.retryButton}
              onClick={() => { setCreateOpen(false); setCreateError(undefined) }}
            >
              {t('create.cancel' as never)}
            </button>
          </div>
        </div>
      )}

      {brokenSources.map(source => (
        <div key={source.workspaceId} className={css.sourceError}>
          <span className={css.sourceErrorText}>
            {t('source.unresolved' as never, { title: source.title })}
          </span>
          <button type="button" className={css.retryButton} onClick={refresh}>{t('retry' as never)}</button>
        </div>
      ))}

      <div className={viewedIssue === undefined ? css.listRegion : css.listRegionDetail}>
        {viewedIssue !== undefined && (
          <TasksIssueDetailPage
            provider={provider}
            repo={viewedIssue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? '' : '')}
            number={viewedIssue.number}
            workspaceTitle={viewedWorkspaceTitle}
            onBack={closeDetail}
            onStart={(issue: TasksIssue) => { startIssue(issue, 'linked') }}
            loadDetail={loadIssue}
            loadChoices={loadChoices}
            loadActivity={loadActivity}
            updateIssue={updateIssue}
            setAssignees={setAssignees}
            setLabels={setLabels}
            addComment={addComment}
            t={t}
          />
        )}
        {viewedIssue === undefined && issuesState.phase === 'loading' && <SkeletonRows t={t} />}
        {issuesState.phase === 'error' && rateLimited && (
          <div className={css.notice}>
            <IconWarningTriangleOutlineRegular size={16} />
            <div className={css.noticeText}>
              <div className={css.noticeTitle}>{t('rateLimit.title' as never, { provider: rateLimitProvider })}</div>
              <div className={css.noticeBody}>{t('rateLimit.body' as never, { env: rateLimitEnv })}</div>
            </div>
            <button type="button" className={css.retryButton} onClick={refresh}>{t('retry' as never)}</button>
          </div>
        )}
        {issuesState.phase === 'error' && !rateLimited && (
          <div className={css.errorBanner}>
            <IconWarningTriangleOutlineRegular size={16} />
            <div className={css.errorBannerBody}>
              <div className={css.errorBannerTitle}>{t('error.title' as never)}</div>
              <div className={css.errorBannerText}>{issuesState.error}</div>
            </div>
            <button type="button" className={css.retryButton} onClick={refresh}>{t('retry' as never)}</button>
          </div>
        )}
        {viewedIssue === undefined && issuesState.phase === 'ready' && selectedRepos.length === 0 && readySources.length === 0 && sourcesState.phase === 'ready' && (
          <div className={css.centerState}>
            <div className={css.emptyText}>{t('sources.empty' as never)}</div>
          </div>
        )}
        {viewedIssue === undefined && issuesState.phase === 'ready' && selectedRepos.length === 0 && readySources.length > 0 && (
          <div className={css.centerState}>
            <div className={css.emptyText}>
              {provider === 'gitlab' && providerSources.length === 0
                ? t('gitlab.empty' as never)
                : provider === 'gitee' && providerSources.length === 0
                  ? t('gitee.empty' as never)
                  : t('repos.noneSelected' as never)}
            </div>
          </div>
        )}
        {viewedIssue === undefined && issuesState.phase === 'ready' && issuesState.page !== undefined && issuesState.page.issues.length === 0 && (
          <div className={css.centerState}>
            <div className={css.emptyText}>
              {filtered ? t('issues.emptyFiltered' as never) : t((assignedOnly ? 'assigned.empty' : 'issues.empty') as never)}
            </div>
          </div>
        )}
        {viewedIssue === undefined && provider === 'gitlab' && listView === 'mergeRequests' && (
          <div className={css.table} role="table" aria-label={t('list.mergeRequests' as never)}>
            <div className={css.tableHeader} role="row">
              <span role="columnheader" className={css.cellNumber}>!{t('mr.number' as never)}</span>
              <span role="columnheader" className={css.cellTitle}>{t('mr.title' as never)}</span>
              <span role="columnheader" className={css.cellState}>{t('mr.state' as never)}</span>
              <span role="columnheader" className={css.cellUpdated}>{t('mr.branches' as never)}</span>
              <span role="columnheader" className={css.cellActions} aria-hidden />
            </div>
            {mergeRequests.phase === 'loading' && <div className={css.row} role="row"><span role="cell" className={css.cellTitle}>{t('skeleton.aria' as never)}</span></div>}
            {mergeRequests.phase === 'error' && <div className={css.noticeBody}>{mergeRequests.error}</div>}
            {mergeRequests.phase === 'ready' && mergeRequests.page !== undefined && mergeRequests.page.items.length === 0 && <div className={css.noticeBody}>{t('mr.empty' as never)}</div>}
            {mergeRequests.phase === 'ready' && mergeRequests.page?.items.map(item => (
              <div key={item.url} role="row" className={css.row}>
                <span role="cell" className={css.cellNumber}>!{item.number}</span>
                <span role="cell" className={css.cellTitle}><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a></span>
                <span role="cell" className={css.cellState}>{item.state}</span>
                <span role="cell" className={css.cellUpdated} title={item.sourceBranch + ' → ' + item.targetBranch}>{item.sourceBranch} → {item.targetBranch}</span>
                <span role="cell" className={css.cellActions} aria-hidden />
              </div>
            ))}
          </div>
        )}
        {viewedIssue === undefined && listView === 'issues' && issuesState.phase === 'ready' && issuesState.page !== undefined && issuesState.page.issues.length > 0 && (
          <div className={css.table} role="table" aria-label={t('table.aria' as never)}>
            <div className={css.tableHeader} role="row">
              <span role="columnheader" className={css.cellNumber}>{t('column.number' as never)}</span>
              <span role="columnheader" className={css.cellTitle}>{t('column.title' as never)}</span>
              <span role="columnheader" className={css.cellAssignees}>{t('column.assignees' as never)}</span>
              <span role="columnheader" className={css.cellState}>{t('column.state' as never)}</span>
              <span role="columnheader" className={css.cellUpdated}>{t('column.updated' as never)}</span>
              <span role="columnheader" className={css.cellActions} aria-hidden />
            </div>
            {issuesState.page.issues.map(issue => (
              <IssueRow
                key={issue.number}
                issue={issue}
                repo={issue.repo ?? (selectedRepos.length === 1 ? selectedRepos[0] ?? '' : '')}
                t={t}
                onOpen={() => { openDetail(issue) }}
                linked={linkOf(issue) !== undefined}
                onStart={(mode) => { startIssue(issue, mode) }}
              />
            ))}
          </div>
        )}
      </div>

      {viewedIssue === undefined && (listView === 'mergeRequests'
        ? provider === 'gitlab' && mergeRequests.phase === 'ready' && mergeRequests.page !== undefined
        : issuesState.phase === 'ready' && issuesState.page !== undefined && (assignedOnly || selectedRepos.length > 0)) && (
        <footer className={css.pager}>
          <button
            type="button"
            className={css.pagerButton}
            disabled={page <= 1}
            onClick={() => { setPage(current => Math.max(1, current - 1)) }}
          >
            {t('pager.prev' as never)}
          </button>
          <nav className={css.pagerNumbers} aria-label={t('pager.page' as never, { page })}>
            {windowedPages.map((entry, index) => entry === 'gap' ? (
              <span key={'gap-' + index} className={css.pagerEllipsis}>…</span>
            ) : (
              <button
                key={entry}
                type="button"
                className={entry === page ? css.pagerNumberActive : css.pagerNumber}
                aria-current={entry === page ? 'page' : undefined}
                onClick={() => { setPage(entry) }}
              >
                {entry}
              </button>
            ))}
          </nav>
          <button
            type="button"
            className={css.pagerButton}
            disabled={pagerPage?.hasMore !== true}
            onClick={() => { setPage(current => current + 1) }}
          >
            {t('pager.next' as never)}
          </button>
          <span className={css.pagerTotal}>{t('pager.total' as never, { count: pagerPage?.totalCount ?? 0 })}</span>
        </footer>
      )}
    </div>
  )
}
