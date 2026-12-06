// @vitest-environment jsdom
/**
 * Tasks-page behavior over injected Remote doubles: the GitLab list-kind
 * tabs read the project's open merge requests and show their loading,
 * failure, and empty states, and the assigned view reads the open issues
 * assigned to the signed-in account in place of the repository query.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import type { TasksIssue, TasksIssuePage, TasksMergeRequest, TasksMergeRequestPage, TasksSource } from '@cinlan/clh-cinlan-tasks/types'
import { en } from '../src/client/locales.ts'
import { TasksPage, type TasksPageProps } from '../src/client/TasksPage.tsx'
import type { TasksPanelSettings } from '../src/client/tasks-settings.ts'
import type { CinlanTasksKey } from '../src/client/locales.ts'

// The page's props type carries the namespace-bound `t` seat only once the plugin entry merges the key;
// the spec imports the page directly, so it repeats that one-line merge instead of loading the entry.
declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'cinlanTasks': CinlanTasksKey
  }
}

const text = (key: keyof typeof en, vars?: Record<string, unknown>): string => {
  const template = en[key]
  return vars === undefined ? template : template.replace(/\{(\w+)\}/g, (match, name: string) => name in vars ? String(vars[name]) : match)
}

const issue = (number: string, title: string, repo: string | undefined): TasksIssue => ({
  number, title, url: 'https://example.invalid/issues/' + number, state: 'open', author: 'octocat', labels: [], assignees: ['me'], comments: 0,
  updatedAt: new Date().toISOString(), ...(repo === undefined ? {} : { repo }),
})

const pageOf = (issues: readonly TasksIssue[]): TasksIssuePage =>
  ({ issues, page: 1, perPage: 30, totalCount: issues.length, hasMore: false })

const mergeRequest = (number: string, title: string): TasksMergeRequest => ({
  number, title, url: 'https://example.invalid/merge_requests/' + number, state: 'opened', sourceBranch: 'feature/' + number, targetBranch: 'main',
  updatedAt: new Date().toISOString(),
})

const mergePage = (items: readonly TasksMergeRequest[]): TasksMergeRequestPage =>
  ({ items, page: 1, perPage: 20, totalCount: items.length, hasMore: false })

const source = (provider: TasksSource['provider'], repo: string | undefined): TasksSource => ({
  workspaceId: provider + '-' + repo, title: repo ?? provider, path: '/repo', provider, state: 'ready', ...(repo === undefined ? {} : { repo }),
})

/** The Remote doubles the page reads through, typed by the injected face they stand in for. */
function taskCalls(issues: readonly TasksIssue[]) {
  const page = pageOf(issues)
  return {
    loadIssues: vi.fn<TasksPageProps['loadIssues']>(async () => page),
    listMergeRequests: vi.fn<TasksPageProps['listMergeRequests']>(async () => mergePage([])),
    listAssigned: vi.fn<TasksPageProps['listAssigned']>(async () => pageOf([])),
    listIssueLinks: vi.fn<TasksPageProps['listIssueLinks']>(async () => []),
    openIssueSession: vi.fn<TasksPageProps['openIssueSession']>(async () => 'started'),
  }
}

type Calls = ReturnType<typeof taskCalls>

/** Mount the page on the default provider over the detected sources; every Remote answers through a recorded double. */
function mount(
  panel: Partial<TasksPanelSettings>, sources: readonly TasksSource[], issues: readonly TasksIssue[] = [],
): { readonly calls: Calls } {
  const settings: TasksPanelSettings = {
    visibleProviders: ['github', 'gitlab'], defaultProvider: 'gitlab', repoPaths: [], gitlabTokenEnv: 'CINLAN_GITLAB_TOKEN', giteeTokenEnv: 'CINLAN_GITEE_TOKEN',
    defaultStatus: 'open', rememberRepos: false, ...panel,
  }
  const calls = taskCalls(issues)
  const props: TasksPageProps = {
    usePanel: bindSnapshotSelector(createSnapshotStore(settings)),
    loadAuthStatus: async () => ({ cliInstalled: true, authenticated: true, account: 'me' }),
    loadGitlabStatus: async () => ({ reachable: true, authenticated: true, account: 'me', host: 'gitlab.com' }),
    loadGiteeStatus: async () => ({ reachable: true, authenticated: true, account: 'me', host: 'gitee.com' }),
    loadSources: async () => sources,
    loadIssues: calls.loadIssues,
    listMergeRequests: calls.listMergeRequests,
    listAssigned: calls.listAssigned,
    listIssueLinks: calls.listIssueLinks,
    loadIssue: vi.fn<TasksPageProps['loadIssue']>(), createIssue: vi.fn<TasksPageProps['createIssue']>(),
    openIssueSession: calls.openIssueSession,
    loadChoices: vi.fn<TasksPageProps['loadChoices']>(), loadActivity: vi.fn<TasksPageProps['loadActivity']>(), updateIssue: vi.fn<TasksPageProps['updateIssue']>(),
    setAssignees: vi.fn<TasksPageProps['setAssignees']>(), setLabels: vi.fn<TasksPageProps['setLabels']>(), addComment: vi.fn<TasksPageProps['addComment']>(),
    t: makeTranslate(en),
  }
  render(<TasksPage {...props} />)
  return { calls }
}

afterEach(cleanup)

describe('merge requests', () => {
  const gitlab = [source('gitlab', 'group/one')]

  it('lists the selected project open merge requests once the tab is chosen', async () => {
    const { calls } = mount({}, gitlab)
    await waitFor(() => { expect(calls.loadIssues).toHaveBeenCalledWith('gitlab', ['group/one'], 1, '') })
    const pending = Promise.withResolvers<TasksMergeRequestPage>()
    calls.listMergeRequests.mockReturnValueOnce(pending.promise)
    const tab = await screen.findByRole('tab', { name: text('list.mergeRequests') })
    expect(tab.getAttribute('aria-selected')).toBe('false')

    fireEvent.click(tab)

    expect(calls.listMergeRequests).toHaveBeenCalledWith(['group/one'], 'opened', 1)
    expect(tab.getAttribute('aria-selected')).toBe('true')
    const table = screen.getByRole('table', { name: text('list.mergeRequests') })
    expect(table.textContent).toContain(text('skeleton.aria'))
    pending.resolve(mergePage([mergeRequest('12', 'Fix login'), mergeRequest('14', 'Add export')]))

    const link = await screen.findByRole('link', { name: 'Fix login' })
    expect(link.getAttribute('href')).toBe('https://example.invalid/merge_requests/12')
    expect(screen.getByRole('link', { name: 'Add export' })).toBeTruthy()
    expect(screen.getByText('!12')).toBeTruthy()
    expect(screen.getAllByText('opened')).toHaveLength(2)
    expect(screen.getByText('feature/12 → main')).toBeTruthy()
    // The merge-request list replaces the issue table.
    expect(screen.queryByRole('table', { name: text('table.aria') })).toBeNull()
  })

  it('returns to the issue list it already loaded, without reading again', async () => {
    const { calls } = mount({}, gitlab, [issue('3', 'Setup CI', undefined)])
    await screen.findByRole('table', { name: text('table.aria') })
    fireEvent.click(screen.getByRole('tab', { name: text('list.mergeRequests') }))
    await screen.findByRole('table', { name: text('list.mergeRequests') })
    const reads = calls.loadIssues.mock.calls.length

    fireEvent.click(screen.getByRole('tab', { name: text('list.issues') }))

    expect(screen.getByText('Setup CI')).toBeTruthy()
    expect(screen.queryByRole('table', { name: text('list.mergeRequests') })).toBeNull()
    expect(calls.loadIssues.mock.calls.length).toBe(reads)
  })

  it('shows the empty state and a failed read', async () => {
    const { calls } = mount({}, gitlab)
    fireEvent.click(await screen.findByRole('tab', { name: text('list.mergeRequests') }))
    expect((await screen.findByText(text('mr.empty'))).textContent).toBe(text('mr.empty'))
    calls.listMergeRequests.mockRejectedValueOnce(new Error('cinlan-tasks/gitlab-failed: 503 Service Unavailable'))

    fireEvent.click(screen.getByRole('button', { name: text('refresh') }))

    expect((await screen.findByText(/503 Service Unavailable/)).textContent).toContain('cinlan-tasks/gitlab-failed')
  })

  it('offers no list-kind tabs outside GitLab', async () => {
    mount({ defaultProvider: 'github' }, [source('github', 'me/one')])
    await screen.findByRole('tab', { name: 'GitHub' })
    expect(screen.queryByRole('tab', { name: text('list.mergeRequests') })).toBeNull()
    expect(screen.queryByRole('tab', { name: text('list.issues') })).toBeNull()
  })
})

describe('assigned to me', () => {
  it('replaces the repository query with the assigned read and drops the preset chips', async () => {
    const { calls } = mount({ defaultProvider: 'github' }, [source('github', 'me/one')])
    await waitFor(() => { expect(calls.loadIssues).toHaveBeenCalledWith('github', ['me/one'], 1, '') })
    await screen.findByRole('button', { name: text('preset.open') })
    calls.listAssigned.mockResolvedValueOnce(pageOf([issue('7', 'Crash on export', 'other/repo')]))
    const toggle = screen.getByTitle(text('assigned.hint'))
    expect(toggle.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(toggle)

    expect(calls.listAssigned).toHaveBeenCalledWith('github', 1)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect((await screen.findByText('Crash on export')).textContent).toBe('Crash on export')
    // An assigned issue names its own repository, which need not be among the detected sources.
    expect(screen.getByText('other/repo')).toBeTruthy()
    expect(screen.queryByRole('button', { name: text('preset.open') })).toBeNull()
    const reads = calls.loadIssues.mock.calls.length
    fireEvent.click(toggle)
    await waitFor(() => { expect(calls.loadIssues.mock.calls.length).toBe(reads + 1) })
    expect(screen.getByRole('button', { name: text('preset.open') })).toBeTruthy()
  })

  it('asks GitLab for the assigned view on the GitLab provider', async () => {
    const { calls } = mount({}, [source('gitlab', 'group/one')])
    fireEvent.click(await screen.findByTitle(text('assigned.hint')))

    expect(calls.listAssigned).toHaveBeenCalledWith('gitlab', 1)
    expect((await screen.findByText(text('assigned.empty'))).textContent).toBe(text('assigned.empty'))
  })

  it('shows a failed assigned read with the error banner', async () => {
    const { calls } = mount({ defaultProvider: 'github' }, [source('github', 'me/one')])
    calls.listAssigned.mockRejectedValueOnce(new Error('cinlan-tasks/command-failed: gh: network is down'))
    fireEvent.click(await screen.findByTitle(text('assigned.hint')))

    const banner = await screen.findByText(/network is down/)
    expect(banner.textContent).toContain('cinlan-tasks/command-failed')
  })

  it('offers no assigned view on Gitee and resets the list kind when toggled', async () => {
    mount({ visibleProviders: ['gitlab', 'gitee'], defaultProvider: 'gitlab' }, [source('gitlab', 'group/one'), source('gitee', 'me/one')])
    await screen.findByRole('tab', { name: text('list.mergeRequests') })
    fireEvent.click(screen.getByTitle(text('assigned.hint')))

    // The assigned view is an issue list; choosing it leaves the merge-request list.
    expect(screen.getByRole('tab', { name: text('list.issues') }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: 'Gitee' }))
    await waitFor(() => { expect(screen.queryByTitle(text('assigned.hint'))).toBeNull() })
  })
})

describe('issue sessions', () => {
  const github = [source('github', 'me/one')]
  const linked = { provider: 'github' as const, repo: 'me/one', number: '3', sessionId: 'session-a', title: 'Setup CI', linkedAt: '2026-12-07T00:00:00.000Z' }

  it('starts a new Session from an unlinked issue in its detected workspace', async () => {
    const { calls } = mount({ defaultProvider: 'github' }, github, [issue('3', 'Setup CI', undefined)])
    fireEvent.click(await screen.findByRole('button', { name: en['issue.start'] }))
    expect(calls.listIssueLinks).toHaveBeenCalledWith([{ provider: 'github', repo: 'me/one', number: '3' }])
    expect(calls.openIssueSession).toHaveBeenCalledWith(
      expect.objectContaining({ number: '3' }), { provider: 'github', repo: 'me/one', workspaceId: 'github-me/one' }, 'linked')
    expect(screen.queryByText(en['issue.unmappedTitle'])).toBeNull()
  })

  it('offers to continue the linked Session or to start a new one', async () => {
    const { calls } = mount({ defaultProvider: 'github' }, github, [issue('3', 'Setup CI', undefined)])
    calls.listIssueLinks.mockResolvedValueOnce([linked])
    const resume = await screen.findByRole('button', { name: en['issue.resume'] })
    expect(screen.queryByRole('button', { name: en['issue.start'] })).toBeNull()

    fireEvent.click(resume)
    expect(calls.openIssueSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ number: '3' }), { provider: 'github', repo: 'me/one', workspaceId: 'github-me/one' }, 'linked')

    fireEvent.click(screen.getByRole('button', { name: en['issue.startNew'] }))
    expect(calls.openIssueSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ number: '3' }), { provider: 'github', repo: 'me/one', workspaceId: 'github-me/one' }, 'new')
  })

  it('names the repository without a directory and a failed open', async () => {
    const { calls } = mount({ defaultProvider: 'github' }, github, [issue('3', 'Setup CI', undefined)])
    calls.openIssueSession.mockResolvedValueOnce('unmapped')
    fireEvent.click(await screen.findByRole('button', { name: en['issue.start'] }))
    expect((await screen.findByText(en['issue.unmappedTitle'])).textContent).toBe(en['issue.unmappedTitle'])

    calls.openIssueSession.mockRejectedValueOnce(new Error('cinlan-tasks/command-failed: gh is down'))
    fireEvent.click(screen.getByRole('button', { name: en['issue.start'] }))
    expect(await screen.findByText(en['issue.openFailed'])).toBeTruthy()
    expect((await screen.findByText(/gh is down/)).textContent).toContain('cinlan-tasks/command-failed')
  })
})
