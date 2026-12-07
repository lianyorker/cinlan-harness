// @vitest-environment jsdom
/**
 * Changes-page behavior over injected Remote doubles: the file tree stages
 * and unstages listed paths and shows the returned snapshot, the commit box
 * commits the staged changes with the typed message, and the sync menu runs
 * fetch, pull, and push and reports git's own output or failure.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@cinlan/clh-client-test-runtime'
import { createSnapshotStore } from '@cinlan/clh-client-store'
import type {
  WorkspaceGitEntry, WorkspaceGitSnapshot, WorkspaceGitSyncOutcome,
} from '@cinlan/clh-api-workspace-git/types'
import { en } from '../src/client/locales.ts'
import { WorkspaceGitTab, type WorkspaceGitInjected, type WorkspaceGitTabProps } from '../src/client/WorkspaceGitTab.tsx'

/** Delivers one visible intersection per observed target, so a section reads its diff as it would on screen. */
class VisibleIntersectionObserver implements IntersectionObserver {
  readonly root = null
  readonly rootMargin = '0px'
  readonly scrollMargin = '0px'
  readonly thresholds = [0]
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element): void {
    const rect = new DOMRect(0, 0, 400, 100)
    queueMicrotask(() => {
      this.callback(
        [{
          target, isIntersecting: true, intersectionRatio: 1, time: 0,
          boundingClientRect: rect, intersectionRect: rect, rootBounds: null,
        }],
        this,
      )
    })
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] { return [] }
}

/** The tab the page is mounted in; only its actions reach the component. */
type TabInfo = ReturnType<WorkspaceGitTabProps['useTabInfo']>

/** One live tab record for the page's actions and layout facts. */
const tabInfo = (openResource: TabInfo['tab']['actions']['openResource']): TabInfo => ({
  sidebar: { expanded: true, fullscreen: false },
  panel: { id: 'pane' as TabInfo['panel']['id'], isFloating: false },
  tab: {
    id: 'tab-1' as TabInfo['tab']['id'], kind: 'workspace-git', title: 'Changes', contentId: 'clh-resource://file/session-1/a.txt', visible: true,
    navigation: { address: 'clh-resource://file/session-1/a.txt', params: undefined, revision: 0 },
    signal: new AbortController().signal,
    actions: { bindCommands: () => () => {}, openResource, openTab: () => {}, close: () => {} },
  },
})

const HEAD = '0123456789abcdef0123456789abcdef01234567'

/** One listed file with its status and counts filled in. */
const entry = (path: string, changes: Partial<WorkspaceGitEntry>): WorkspaceGitEntry => ({ path, status: 'modified', added: 1, deleted: 0, ...changes })

/** A snapshot of the workspace over the given entries. */
const snapshotOf = (entries: readonly WorkspaceGitEntry[], extra: Partial<WorkspaceGitSnapshot> = {}): WorkspaceGitSnapshot =>
  ({ entries, total: entries.length, head: HEAD, branch: 'main', base: 'HEAD', ...extra })

const text = (key: keyof typeof en, vars?: Record<string, unknown>): string => {
  const template = en[key]
  return vars === undefined ? template : template.replace(/\{(\w+)\}/g, (match, name: string) => name in vars ? String(vars[name]) : match)
}

/** The Remote doubles the page writes through, typed by the injected face they stand in for. */
function gitCalls() {
  return {
    loadStatus: vi.fn<WorkspaceGitInjected['loadStatus']>(async () => current),
    loadLog: vi.fn<WorkspaceGitInjected['loadLog']>(async () => ({ items: [] })),
    loadDiff: vi.fn<WorkspaceGitInjected['loadDiff']>(async () => ({ kind: 'text', path: 'a.txt', hunks: [], patch: '' })),
    stage: vi.fn<WorkspaceGitInjected['stage']>(async () => current),
    unstage: vi.fn<WorkspaceGitInjected['unstage']>(async () => current),
    discard: vi.fn<WorkspaceGitInjected['discard']>(async () => current),
    stageHunks: vi.fn<WorkspaceGitInjected['stageHunks']>(async () => current),
    discardHunks: vi.fn<WorkspaceGitInjected['discardHunks']>(async () => current),
    draftCommit: vi.fn<WorkspaceGitInjected['draftCommit']>(async () => ({ message: 'feat: drafted', childSessionId: 'child-1' })),
    commit: vi.fn<WorkspaceGitInjected['commit']>(async () => ({ commit: 'fedcba9876543210fedcba9876543210fedcba98', branch: 'main', summary: 'feat: shipped' })),
    sync: vi.fn<WorkspaceGitInjected['sync']>(async (): Promise<WorkspaceGitSyncOutcome> => ({ snapshot: current, output: '' })),
  }
}

type Calls = ReturnType<typeof gitCalls>

/** Standard session props the page never reads; a read fails loud instead of answering a guessed value. */
const unread = (): never => { throw new Error('the changes page reads no Session state') }

/** The snapshot the next status read answers; a test moves it before a write whose result it checks. */
let current: WorkspaceGitSnapshot

/** Mount the tab over one workspace whose Remote doubles answer from `current`. */
function mount(snapshot: WorkspaceGitSnapshot, pushHint = true): { readonly calls: Calls } {
  current = snapshot
  const calls = gitCalls()
  const openResource = vi.fn<TabInfo['tab']['actions']['openResource']>()
  const source = <Value,>(value: Value) => bindSnapshotSelector(createSnapshotStore(value))
  const props = {
    setTreeWidth: vi.fn<WorkspaceGitInjected['setTreeWidth']>(),
    useHideGenerated: source(false), useTreeWidth: source(280), useDefaultView: source('auto'), useDefaultWrap: source(true), usePushHint: source(pushHint),
    loadStatus: calls.loadStatus,
    loadDiff: calls.loadDiff,
    loadBranches: vi.fn<WorkspaceGitInjected['loadBranches']>(async () => ({ current: 'main', items: [] })),
    loadLog: calls.loadLog,
    stage: calls.stage,
    unstage: calls.unstage,
    loadTurnPaths: vi.fn<WorkspaceGitInjected['loadTurnPaths']>(async () => ({ paths: [], cwd: '/repo' })),
    sync: calls.sync,
    discard: calls.discard,
    stageHunks: calls.stageHunks,
    discardHunks: calls.discardHunks,
    draftCommit: calls.draftCommit,
    commit: calls.commit,
    workspaceOf: () => ({ workspaceId: 'ws', path: '/repo' }),
    sessionId: 'session-1' as WorkspaceGitTabProps['sessionId'],
    useTabInfo: () => tabInfo(openResource),
    useSession: unread as never, useProjection: unread as never, useAccess: unread as never,
    useConversation: unread as never, useInput: unread as never, inputActions: unread as never, useTrajectory: unread as never,
    t: makeTranslate(en),
  } as WorkspaceGitTabProps
  render(<WorkspaceGitTab {...props} />)
  return { calls }
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', VisibleIntersectionObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('staging', () => {
  it('stages every unstaged path and shows the snapshot the Host returned', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' }), entry('b.txt', { status: 'untracked', unstaged: 'added' })]))
    await screen.findByTitle('a.txt')
    expect(screen.getByText(text('gitTab.stagedCount', { count: 0 }))).toBeTruthy()
    current = snapshotOf([entry('a.txt', { staged: 'modified' }), entry('b.txt', { status: 'added', staged: 'added' })])

    fireEvent.click(screen.getByRole('button', { name: text('gitTab.stageAll') }))

    await waitFor(() => { expect(screen.getByText(text('gitTab.stagedCount', { count: 2 }))).toBeTruthy() })
    expect(calls.stage).toHaveBeenCalledWith('ws', ['a.txt', 'b.txt'])
    expect(screen.getByTitle(text('gitTab.unstageFile', { path: 'b.txt' }))).toBeTruthy()
    // A row whose index matches HEAD offers staging again once the unstage lands.
    current = snapshotOf([entry('a.txt', { unstaged: 'modified' }), entry('b.txt', { status: 'untracked', unstaged: 'added' })])

    fireEvent.click(screen.getByRole('button', { name: text('gitTab.unstageAll') }))

    await waitFor(() => { expect(screen.getByText(text('gitTab.stagedCount', { count: 0 }))).toBeTruthy() })
    expect(calls.unstage).toHaveBeenCalledWith('ws', ['a.txt', 'b.txt'])
  })

  it('stages one file from its row and unstages it from the same place', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    await screen.findByTitle(text('gitTab.stageFile', { path: 'a.txt' }))
    // The Host answers the stage with the snapshot the working tree has after it.
    current = snapshotOf([entry('a.txt', { staged: 'modified' })])
    fireEvent.click(screen.getByTitle(text('gitTab.stageFile', { path: 'a.txt' })))

    expect(calls.stage).toHaveBeenCalledWith('ws', ['a.txt'])
    current = snapshotOf([entry('a.txt', { unstaged: 'modified' })])
    fireEvent.click(await screen.findByTitle(text('gitTab.unstageFile', { path: 'a.txt' })))

    expect(calls.unstage).toHaveBeenCalledWith('ws', ['a.txt'])
    expect(await screen.findByTitle(text('gitTab.stageFile', { path: 'a.txt' }))).toBeTruthy()
  })

  it('shows the failure of a refused stage and keeps the list', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    calls.stage.mockRejectedValueOnce(new Error('workspace-git/unknown-file: the status does not list "a.txt"'))
    await screen.findByTitle('a.txt')

    fireEvent.click(screen.getByTitle(text('gitTab.stageFile', { path: 'a.txt' })))

    expect((await screen.findByText(/workspace-git\/unknown-file/)).textContent).toContain('"a.txt"')
    expect(screen.getByTitle('a.txt')).toBeTruthy()
  })

  it('narrows the list to the staged files from the scope menu', async () => {
    mount(snapshotOf([entry('a.txt', { staged: 'modified' }), entry('b.txt', { unstaged: 'modified' })]))
    await screen.findByTitle('b.txt')

    fireEvent.click(screen.getByTitle(HEAD))
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.scopeStaged') }))

    await waitFor(() => { expect(screen.queryByTitle('b.txt')).toBeNull() })
    expect(screen.getByTitle('a.txt')).toBeTruthy()
  })

  it('asks before discarding a file, and only a confirmed discard reaches the Host', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    fireEvent.click(await screen.findByTitle(text('gitTab.moreActions')))
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.discard') }))
    const dialog = await screen.findByRole('alertdialog', { name: text('gitTab.discardConfirmTitle', { count: 1 }) })
    fireEvent.click(screen.getByRole('button', { name: text('gitTab.cancel') }))
    expect(calls.discard).not.toHaveBeenCalled()
    expect(dialog.isConnected).toBe(false)

    fireEvent.click(screen.getByTitle(text('gitTab.moreActions')))
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.discard') }))
    current = snapshotOf([])
    fireEvent.click(await screen.findByRole('button', { name: text('gitTab.discardConfirmYes') }))

    expect(calls.discard).toHaveBeenCalledWith('ws', ['a.txt'])
    expect((await screen.findAllByText(text('gitTab.empty'))).length).toBeGreaterThan(0)
  })

  it('opens the selected file and shows its diff', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    calls.loadDiff.mockResolvedValueOnce({
      kind: 'text', path: 'a.txt', patch: '',
      hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: [' one', '+two', '-three'] }],
    })
    fireEvent.click(await screen.findByTitle('a.txt'))

    expect(await screen.findByText('two')).toBeTruthy()
    expect(calls.loadDiff).toHaveBeenCalledWith('ws', 'a.txt', undefined)
    expect(screen.getByText('three')).toBeTruthy()
    // The unified gutter shows both numbers on a context line and the one number a deleted or added line has.
    expect(screen.getByText('1 1')).toBeTruthy()
    expect(screen.getAllByText('2')).toHaveLength(2)
  })

  it('stages one hunk and reverses another after confirmation', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    calls.loadDiff.mockResolvedValue({
      kind: 'text', path: 'a.txt', patch: '',
      hunks: [
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: [' one', '+two', '-three'] },
        { oldStart: 9, oldLines: 1, newStart: 10, newLines: 2, lines: [' nine', '+ten', '-eleven'] },
      ],
    })
    fireEvent.click(await screen.findByTitle('a.txt'))
    await screen.findByText('two')

    fireEvent.click(screen.getAllByRole('button', { name: text('gitTab.stageHunk') })[0] as HTMLElement)
    expect(calls.stageHunks).toHaveBeenCalledWith('ws', 'a.txt', [0])
    // The hunk buttons stay disabled until the write settles.
    await waitFor(() => { expect(screen.getAllByRole('button', { name: text('gitTab.revertHunk') })[1]?.hasAttribute('disabled')).toBe(false) })

    fireEvent.click(screen.getAllByRole('button', { name: text('gitTab.revertHunk') })[1] as HTMLElement)
    const dialog = await screen.findByRole('alertdialog', { name: text('gitTab.revertHunkConfirmTitle') })
    fireEvent.click(within(dialog).getByRole('button', { name: text('gitTab.cancel') }))
    expect(calls.discardHunks).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: text('gitTab.revertHunk') })[1] as HTMLElement)
    fireEvent.click(await screen.findByRole('button', { name: text('gitTab.revertHunkConfirmYes') }))

    expect(calls.discardHunks).toHaveBeenCalledWith('ws', 'a.txt', [1])
  })

  it('offers no hunk actions for an untracked file and names a refused selection', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' }), entry('new.txt', { status: 'untracked', unstaged: 'added' })]))
    calls.loadDiff.mockResolvedValue({
      kind: 'text', path: 'new.txt', patch: '',
      hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 1, lines: ['+new'] }],
    })
    calls.stageHunks.mockRejectedValueOnce(new Error('workspace-git/hunk-conflict: the hunks of "a.txt" cannot be selected: conflict'))
    fireEvent.click(await screen.findByTitle('new.txt'))
    await screen.findByText('new')
    expect(screen.queryByRole('button', { name: text('gitTab.stageHunk') })).toBeNull()

    fireEvent.click(screen.getByTitle('a.txt'))
    await screen.findByText('new')
    fireEvent.click(screen.getAllByRole('button', { name: text('gitTab.stageHunk') })[0] as HTMLElement)
    expect((await screen.findByText(en['gitTab.hunkConflict'])).textContent).toBe(en['gitTab.hunkConflict'])
  })
})

describe('commit', () => {
  const staged = (): WorkspaceGitSnapshot => snapshotOf([entry('a.txt', { staged: 'modified' })], { upstream: { name: 'origin/main', ahead: 1, behind: 0 } })

  it('commits the staged changes with the typed message, then reads the status and history again', async () => {
    const { calls } = mount(staged())
    await screen.findByTitle('a.txt')
    const statusReads = calls.loadStatus.mock.calls.length
    const historyReads = calls.loadLog.mock.calls.length
    const submit = screen.getByRole('button', { name: text('gitTab.commit') })
    expect(submit.hasAttribute('disabled')).toBe(true)

    const box = screen.getByRole('textbox', { name: text('gitTab.commitPlaceholder') })
    fireEvent.change(box, { target: { value: 'feat: add a\n\nBody line.' } })
    expect(submit.hasAttribute('disabled')).toBe(false)
    fireEvent.click(submit)

    expect(calls.commit).toHaveBeenCalledWith('ws', 'feat: add a\n\nBody line.')
    expect((await screen.findByText(text('gitTab.committed', { commit: 'fedcba9', summary: 'feat: shipped' }))).textContent).toBe(
      'Committed fedcba9: feat: shipped')
    await waitFor(() => { expect(calls.loadStatus.mock.calls.length).toBe(statusReads + 1) })
    expect(calls.loadLog.mock.calls.length).toBe(historyReads + 1)
    expect((screen.getByRole('textbox', { name: text('gitTab.commitPlaceholder') }) as HTMLTextAreaElement).value).toBe('')
  })

  it('keeps the message and shows the reason when git refuses the commit', async () => {
    const { calls } = mount(staged())
    calls.commit.mockRejectedValueOnce(new Error('workspace-git/nothing-staged: the index matches HEAD, so there is nothing to commit'))
    const box = await screen.findByRole('textbox', { name: text('gitTab.commitPlaceholder') })
    fireEvent.change(box, { target: { value: 'feat: nothing' } })
    fireEvent.click(screen.getByRole('button', { name: text('gitTab.commit') }))

    expect((await screen.findByText('Nothing is staged.')).textContent).toBe('Nothing is staged.')
    expect((screen.getByRole('textbox', { name: text('gitTab.commitPlaceholder') }) as HTMLTextAreaElement).value).toBe('feat: nothing')
  })

  it('offers a push after a commit while the branch is ahead of its upstream', async () => {
    const { calls } = mount(staged())
    fireEvent.change(await screen.findByRole('textbox', { name: text('gitTab.commitPlaceholder') }), { target: { value: 'feat: add a' } })
    fireEvent.click(screen.getByRole('button', { name: text('gitTab.commit') }))

    fireEvent.click(await screen.findByRole('button', { name: text('gitTab.pushHint', { count: 1 }) }))

    expect(calls.sync).toHaveBeenCalledWith('ws', 'push')
  })


  it('puts the drafted message in the box, or names why no draft could run', async () => {
    const { calls } = mount(staged())
    calls.draftCommit.mockResolvedValueOnce({ message: 'feat: shipped the staged change', childSessionId: 'child-1' })
    await screen.findByTitle('a.txt')
    const draft = await screen.findByRole('button', { name: en['gitTab.draft'] })

    fireEvent.click(draft)
    expect(calls.draftCommit).toHaveBeenCalledWith('ws', 'session-1')
    await waitFor(() => { expect((screen.getByRole('textbox', { name: en['gitTab.commitPlaceholder'] }) as HTMLTextAreaElement).value).toBe('feat: shipped the staged change') })

    calls.draftCommit.mockRejectedValueOnce(new Error('workspace-git/commit-draft-unavailable: the commit draft cannot run: disabled'))
    fireEvent.click(screen.getByRole('button', { name: en['gitTab.draft'] }))
    expect((await screen.findByText(en['gitTab.draftUnavailable'])).textContent).toBe(en['gitTab.draftUnavailable'])
  })

  it('offers no draft without a staged file', async () => {
    mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    await screen.findByTitle('a.txt')
    expect((await screen.findByRole('button', { name: en['gitTab.draft'] })).hasAttribute('disabled')).toBe(true)
  })

  it('offers no push when the push hint is turned off', async () => {
    mount(staged(), false)
    fireEvent.change(await screen.findByRole('textbox', { name: text('gitTab.commitPlaceholder') }), { target: { value: 'feat: add a' } })
    fireEvent.click(screen.getByRole('button', { name: text('gitTab.commit') }))

    await screen.findByText(text('gitTab.committed', { commit: 'fedcba9', summary: 'feat: shipped' }))
    expect(screen.queryByRole('button', { name: text('gitTab.pushHint', { count: 1 }) })).toBeNull()
  })
})

describe('sync', () => {
  const open = (): HTMLElement => screen.getByRole('button', { name: new RegExp('^' + text('gitTab.sync')) })

  it('runs the chosen fetch, pull, or push and shows git own output', async () => {
    const { calls } = mount(snapshotOf([entry('a.txt', { unstaged: 'modified' })]))
    await screen.findByTitle('a.txt')
    const pending = Promise.withResolvers<WorkspaceGitSyncOutcome>()
    calls.sync.mockReturnValueOnce(pending.promise)

    fireEvent.click(open())
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.push') }))

    expect(calls.sync).toHaveBeenCalledWith('ws', 'push')
    const busy = screen.getByRole('button', { name: text('gitTab.syncing', { action: text('gitTab.push') }) })
    expect(busy.hasAttribute('disabled')).toBe(true)
    await act(async () => { pending.resolve({ snapshot: snapshotOf([]), output: 'To /repo\n   ' + HEAD.slice(0, 7) + '..fedcba9  main -> main' }) })

    expect((await screen.findByText(/main -> main/)).textContent).toContain(HEAD.slice(0, 7))
    expect(screen.getByRole('button', { name: text('gitTab.sync') }).hasAttribute('disabled')).toBe(false)
    expect(screen.queryAllByText(text('gitTab.empty')).length).toBeGreaterThan(0)
  })

  it('names the action when git printed nothing', async () => {
    mount(snapshotOf([]))
    await screen.findAllByText(text('gitTab.empty'))
    fireEvent.click(open())
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.fetch') }))

    expect((await screen.findByText('Fetch finished')).textContent).toBe('Fetch finished')
  })

  it('shows the failure and frees the menu for the next sync', async () => {
    const { calls } = mount(snapshotOf([]))
    await screen.findAllByText(text('gitTab.empty'))
    calls.sync.mockRejectedValueOnce(new Error('workspace-git/busy: a fetch, pull, or push is already running for this workspace'))

    fireEvent.click(open())
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.pull') }))

    expect((await screen.findByText('The previous sync operation is still running.')).textContent).toBe('The previous sync operation is still running.')
    expect(screen.getByRole('button', { name: text('gitTab.sync') }).hasAttribute('disabled')).toBe(false)
    fireEvent.click(open())
    fireEvent.click(await screen.findByRole('menuitem', { name: text('gitTab.pull') }))
    expect(calls.sync).toHaveBeenCalledTimes(2)
  })
})
