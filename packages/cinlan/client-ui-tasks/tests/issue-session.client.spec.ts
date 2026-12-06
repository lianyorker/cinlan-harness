/**
 * Issue-to-session opening over injected doubles: a linked Session that still
 * exists opens again, a link to a gone Session is forgotten before a new one
 * starts, the new Session is named by the main view and linked, and an
 * unmapped repository answers without starting anything.
 */
import { describe, expect, it, vi } from 'vitest'
import type { TasksIssueLink, TasksIssueLinkRequest } from '@cinlan/clh-cinlan-tasks/types'
import { openIssueSession, sameDirectory, type IssueSessionDeps, type IssueWorkspace } from '../src/client/issue-session.ts'

const ISSUE = { number: '12', title: 'Fix login', url: 'https://example.invalid/issues/12', state: 'open', labels: [], assignees: [], comments: 0, updatedAt: '2026-12-07T00:00:00.000Z' }
const TARGET = { provider: 'gitlab' as const, repo: 'group/one' }
const COORDINATES: TasksIssueLinkRequest = { ...TARGET, number: '12' }

/** Doubles recording every call; the main view names the started Session once the start is submitted. */
function harness(options: { link?: TasksIssueLink; exists?: boolean; workspaces?: boolean; shown?: string } = {}) {
  const rows: IssueWorkspace[] = [{ workspaceId: 'ws-1', path: '/repo', sessionIds: ['blank'] }]
  const shown = { value: options.shown }
  const listeners = new Set<() => void>()
  const calls = {
    listLinks: vi.fn(async () => options.link === undefined ? [] : [options.link]),
    forgetLink: vi.fn(async () => true),
    link: vi.fn(async (write: TasksIssueLinkRequest & { sessionId: string; title: string }) =>
      ({ ...write, linkedAt: 'now' }) as TasksIssueLink),
    openSession: vi.fn(),
    startSession: vi.fn((_workspaceId: string) => {
      shown.value = 'blank'
      for (const listener of listeners) listener()
    }),
    create: vi.fn(async () => 'ws-2'),
  }
  const deps: IssueSessionDeps = {
    repoPaths: () => [{ repo: 'group/one', path: '/Repo/' }],
    listLinks: calls.listLinks,
    forgetLink: calls.forgetLink,
    link: calls.link,
    sessionExists: () => options.exists ?? true,
    openSession: calls.openSession,
    workspaces: options.workspaces === false ? undefined : { list: () => rows, create: calls.create },
    startSession: calls.startSession,
    mounted: {
      getSnapshot: () => shown.value,
      subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    },
    prompt: (issue, repo) => 'Work on ' + issue.title + ' in ' + repo,
    settleMs: 20,
  }
  return { deps, calls, rows }
}

describe('openIssueSession', () => {
  it('opens the linked Session again and writes nothing', async () => {
    const { deps, calls } = harness({ link: { ...COORDINATES, sessionId: 'session-a', title: 'Fix login', linkedAt: 'now' } })

    expect(await openIssueSession(deps, ISSUE, { ...TARGET, workspaceId: 'ws-1' }, 'linked')).toBe('resumed')
    expect(calls.openSession).toHaveBeenCalledWith('session-a')
    expect(calls.startSession).not.toHaveBeenCalled()
    expect(calls.link).not.toHaveBeenCalled()
  })

  it('starts a new Session in the page-known workspace, carries the issue, and links it', async () => {
    const { deps, calls } = harness()

    expect(await openIssueSession(deps, ISSUE, { ...TARGET, workspaceId: 'ws-1' }, 'new')).toBe('started')
    expect(calls.listLinks).not.toHaveBeenCalled()
    expect(calls.startSession).toHaveBeenCalledWith('ws-1', 'Work on Fix login in group/one')
    expect(calls.link).toHaveBeenCalledWith({ ...COORDINATES, sessionId: 'blank', title: 'Fix login' })
  })

  it('forgets a link whose Session is gone, then starts and links a new one', async () => {
    const { deps, calls } = harness({ link: { ...COORDINATES, sessionId: 'gone', title: 'old', linkedAt: 'now' }, exists: false })

    expect(await openIssueSession(deps, ISSUE, TARGET, 'linked')).toBe('started')
    expect(calls.forgetLink).toHaveBeenCalledWith(COORDINATES)
    expect(calls.openSession).not.toHaveBeenCalled()
  })

  it('answers unmapped without starting when the repository has no directory or no workspace service', async () => {
    const unmapped = harness()
    expect(await openIssueSession({ ...unmapped.deps, repoPaths: () => [] }, ISSUE, TARGET, 'linked')).toBe('unmapped')
    const noService = harness({ workspaces: false })
    expect(await openIssueSession(noService.deps, ISSUE, TARGET, 'linked')).toBe('unmapped')
    expect(unmapped.calls.startSession).not.toHaveBeenCalled()
    expect(noService.calls.startSession).not.toHaveBeenCalled()
  })

  it('reuses the workspace of the mapped directory, or creates one, and leaves an unnamed Session unlinked', async () => {
    const reused = harness()
    await openIssueSession(reused.deps, ISSUE, TARGET, 'linked')
    expect(reused.calls.startSession).toHaveBeenCalledWith('ws-1', expect.any(String))
    expect(reused.calls.create).not.toHaveBeenCalled()

    const created = harness({ shown: 'other' })
    created.rows.length = 0
    const still = { ...created.deps, startSession: vi.fn() }
    await openIssueSession(still, ISSUE, TARGET, 'new')
    // The directory is created exactly as the table spells it.
    expect(created.calls.create).toHaveBeenCalledWith('/Repo/')
    expect(still.startSession).toHaveBeenCalledWith('ws-2', expect.any(String))
    // The view kept showing a Session of another workspace: the start is not linked to it.
    expect(created.calls.link).not.toHaveBeenCalled()
  })

  it('keeps a start unlinked when the view names no Session', async () => {
    const { deps, calls } = harness()
    const silent = { ...deps, mounted: { getSnapshot: () => undefined, subscribe: () => () => {} } }
    expect(await openIssueSession(silent, ISSUE, TARGET, 'new')).toBe('started')
    expect(calls.link).not.toHaveBeenCalled()
  })
})

describe('sameDirectory', () => {
  it('ignores separators, a trailing slash, and case', () => {
    expect(sameDirectory('C:\\Repo', 'c:/repo/')).toBe(true)
    expect(sameDirectory('/repo', '/repo/other')).toBe(false)
  })
})
