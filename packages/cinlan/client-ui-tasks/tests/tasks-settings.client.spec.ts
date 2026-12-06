// @vitest-environment jsdom
/**
 * Tasks settings and selection behavior: the page's opening selection and
 * query follow the settings snapshot, detected sources narrow a selection,
 * staged provider edits reach the Host as one write, and the browser-local
 * preferences persist.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearSelection, firstProvider, initialQuery, initialSelection, readSelection, reconcileSelection, writeSelection, type Selection,
} from '../src/client/repos-selection.ts'
import { createTasksViewingPrefs } from '../src/client/tasks-prefs.ts'
import { createWorkspaceGitPrefs } from '../src/client/workspace-git-prefs.ts'
import {
  defaultProviderOf, parseProviderList, TasksSettingsController, visibleProvidersOf,
  type TasksPanelSettings, type TasksSettingsSection, type TasksSettingsState,
} from '../src/client/tasks-settings.ts'
import type { TasksSource } from '@cinlan/clh-cinlan-tasks/types'

/** Probes the injected faces carry; the settings controller never calls them itself. */
const probes = {
  loadAuthStatus: async () => ({ cliInstalled: false, authenticated: false }),
  loadGitlabStatus: async () => ({ reachable: false, authenticated: false, host: 'gitlab.com' }),
  loadGiteeStatus: async () => ({ reachable: false, authenticated: false, host: 'gitee.com' }),
}

const panel: TasksPanelSettings = {
  visibleProviders: ['github', 'gitlab'],
  defaultProvider: 'gitlab',
  repoPaths: [],
  gitlabTokenEnv: 'CINLAN_GITLAB_TOKEN',
  giteeTokenEnv: 'CINLAN_GITEE_TOKEN',
  defaultStatus: 'open',
  rememberRepos: true,
}

const source = (provider: 'github' | 'gitlab' | 'gitee', repo: string | undefined): TasksSource => ({
  workspaceId: provider + '-' + repo, title: repo ?? provider, path: '/repo', provider, ...(repo !== undefined ? { repo } : {}), state: 'ready',
})

const field = (text: string) => ({ text, overridden: false, invalid: false })

const stateOf = (visible: string, defaultProvider: string): TasksSettingsState => ({
  available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false,
  gitlabTokenEnv: field('CINLAN_GITLAB_TOKEN'), giteeTokenEnv: field('CINLAN_GITEE_TOKEN'),
  visibleProviders: field(visible), defaultProvider: field(defaultProvider),
})

afterEach(() => {
  localStorage.clear()
})

describe('opening selection', () => {
  it('keeps a remembered selection while its provider is visible', () => {
    const stored: Selection = { provider: 'gitlab', repos: ['group/one'] }
    expect(initialSelection(stored, panel)).toEqual(stored)
  })

  it('falls back to the default provider with no repositories when the remembered provider is hidden', () => {
    expect(initialSelection({ provider: 'gitee', repos: ['a/b'] }, panel)).toEqual({ provider: 'gitlab', repos: [] })
  })

  it('falls back to the first visible provider when the default is hidden too', () => {
    expect(initialSelection(undefined, { ...panel, visibleProviders: ['gitee', 'github'] })).toEqual({ provider: 'gitee', repos: [] })
  })

  it('fails loud on an empty visible list', () => {
    expect(() => { firstProvider([]) }).toThrow('cinlan-tasks lists no visible provider')
    expect(firstProvider(['gitee', 'github'])).toBe('gitee')
  })

  it('forgets the stored selection on request', () => {
    writeSelection({ provider: 'gitee', repos: ['a/b'] })
    clearSelection()
    expect(readSelection()).toBeUndefined()
  })
})

describe('reconciliation against detected sources', () => {
  const sources = [source('github', 'me/one'), source('github', 'me/two'), source('gitlab', 'group/one')]

  it('keeps the selection object while every repository is still ready', () => {
    const selection: Selection = { provider: 'github', repos: ['me/two', 'me/one'] }
    expect(reconcileSelection(selection, sources)).toBe(selection)
  })

  it('drops repositories the provider no longer lists', () => {
    expect(reconcileSelection({ provider: 'github', repos: ['me/one', 'gone/x'] }, sources)).toEqual({ provider: 'github', repos: ['me/one'] })
  })

  it('takes the first ready repository when none of the selection remains', () => {
    expect(reconcileSelection({ provider: 'github', repos: ['gone/x'] }, sources)).toEqual({ provider: 'github', repos: ['me/one'] })
    expect(reconcileSelection({ provider: 'gitlab', repos: [] }, sources)).toEqual({ provider: 'gitlab', repos: ['group/one'] })
  })

  it('empties the selection when the provider has no ready repository', () => {
    const emptied: Selection = { provider: 'gitee', repos: [] }
    expect(reconcileSelection({ provider: 'gitee', repos: ['a/b'] }, sources)).toEqual(emptied)
    expect(reconcileSelection(emptied, sources)).toBe(emptied)
    expect(reconcileSelection({ provider: 'github', repos: ['me/one'] }, [source('github', undefined)])).toEqual({ provider: 'github', repos: [] })
  })
})

describe('opening query', () => {
  it('lists every state for an all default outside Gitee', () => {
    expect(initialQuery('all', 'github')).toBe('is:issue')
    expect(initialQuery('all', 'gitlab')).toBe('is:issue')
  })

  it('lists open issues otherwise', () => {
    expect(initialQuery('all', 'gitee')).toBe('')
    expect(initialQuery('open', 'github')).toBe('')
  })
})

describe('staged provider fields', () => {
  it('parses a staged provider list in staging order and drops unknown ids', () => {
    expect(parseProviderList('gitee,gitlab,github')).toEqual(['gitee', 'gitlab', 'github'])
    expect(parseProviderList('github,forge')).toEqual(['github'])
    expect(parseProviderList('')).toEqual([])
  })

  it('reads the drafts back from the card state', () => {
    const state = stateOf('gitlab,gitee', 'gitee')
    expect(visibleProvidersOf(state)).toEqual(['gitlab', 'gitee'])
    expect(defaultProviderOf(state)).toBe('gitee')
    expect(defaultProviderOf(stateOf('gitlab', ''))).toBeUndefined()
  })
})

describe('tasks settings controller', () => {
  const section: TasksSettingsSection = {
    gitlabTokenEnv: 'CINLAN_GITLAB_TOKEN', giteeTokenEnv: 'CINLAN_GITEE_TOKEN', visibleProviders: ['github', 'gitlab', 'gitee'], defaultProvider: 'github',
    repoPaths: [],
  }

  const scopeOf = (value: TasksSettingsSection | undefined) => {
    const listeners = new Set<() => void>()
    const scope = {
      snapshot: { status: value === undefined ? 'loading' as const : 'ready' as const, value, base: {}, user: undefined, revision: 4, writable: true },
      listeners,
    }
    return {
      scope,
      publish: () => { for (const listener of listeners) listener() },
      api: {
        getSnapshot: () => scope.snapshot,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        mutate: vi.fn(async () => { scope.snapshot = { ...scope.snapshot, revision: 5 }; return true }),
      },
    }
  }

  it('serves every provider and the schema token names until the Host section arrives', () => {
    const { scope, api } = scopeOf(undefined)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    expect(controller.panelSource.getSnapshot()).toEqual({
      visibleProviders: ['github', 'gitlab', 'gitee'], defaultProvider: 'github', repoPaths: [],
      gitlabTokenEnv: 'CINLAN_GITLAB_TOKEN', giteeTokenEnv: 'CINLAN_GITEE_TOKEN', defaultStatus: 'open', rememberRepos: true,
    })
    scope.snapshot = { ...scope.snapshot, status: 'ready', value: section }
    const received: TasksPanelSettings[] = []
    const unsubscribe = controller.panelSource.subscribe(() => { received.push(controller.panelSource.getSnapshot()) })
    const before = controller.panelSource.getSnapshot()
    expect(received).toEqual([])
    unsubscribe()
    expect(before.defaultProvider).toBe('github')
    controller.dispose()
  })

  it('publishes the panel snapshot when the Host section changes, and only then', () => {
    const { scope, api, publish } = scopeOf(section)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    const source = controller.panelSource
    const received: TasksPanelSettings[] = []
    const unsubscribe = source.subscribe(() => { received.push(source.getSnapshot()) })
    publish()
    expect(received).toEqual([])
    scope.snapshot = { ...scope.snapshot, value: { ...section, defaultProvider: 'gitee' } }
    publish()
    expect(received.map(item => item.defaultProvider)).toEqual(['gitee'])
    unsubscribe()
    controller.dispose()
  })

  it('stages a hidden provider with its default and writes both in one revision-fenced save', async () => {
    const { scope, api } = scopeOf(section)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    const face = controller.inject(probes)
    const read = face.hooks.settings.getSnapshot()
    expect(read.dirty).toBe(false)
    face.edit('visibleProviders', 'gitlab,gitee')
    expect(face.hooks.settings.getSnapshot().dirty).toBe(true)
    expect(controller.panelSource.getSnapshot().visibleProviders).toEqual(['github', 'gitlab', 'gitee'])
    face.edit('defaultProvider', 'gitlab')
    face.edit('gitlabTokenEnv', 'TEAM_GITLAB_TOKEN')
    expect(face.hooks.settings.getSnapshot().gitlabTokenEnv.invalid).toBe(false)
    const stagedRevision = scope.snapshot.revision
    await face.save()
    expect(api.mutate).toHaveBeenCalledWith([
      { op: 'set', path: ['visibleProviders'], value: ['gitlab', 'gitee'] },
      { op: 'set', path: ['defaultProvider'], value: 'gitlab' },
      { op: 'set', path: ['gitlabTokenEnv'], value: 'TEAM_GITLAB_TOKEN' },
    ], stagedRevision)
    expect(face.hooks.settings.getSnapshot().dirty).toBe(false)
    controller.dispose()
  })

  it('blocks the save on a draft that names no provider or no environment variable', async () => {
    const { api } = scopeOf(section)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    const face = controller.inject(probes)
    face.edit('visibleProviders', '')
    expect(face.hooks.settings.getSnapshot().invalid).toBe(true)
    await face.save()
    face.edit('visibleProviders', 'github')
    face.edit('giteeTokenEnv', 'NOT A NAME')
    expect(face.hooks.settings.getSnapshot().giteeTokenEnv.invalid).toBe(true)
    await face.save()
    expect(api.mutate).not.toHaveBeenCalled()
    face.discard()
    expect(face.hooks.settings.getSnapshot().dirty).toBe(false)
    controller.dispose()
  })

  it('forwards the preference writers', () => {
    const { api } = scopeOf(section)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    const face = controller.inject(probes)
    face.setDefaultStatus('all')
    face.setRememberRepos(false)
    expect(controller.panelSource.getSnapshot()).toMatchObject({ defaultStatus: 'all', rememberRepos: false })
    expect(face.hooks.panel.getSnapshot().defaultStatus).toBe('all')
    controller.dispose()
  })

  it('stops publishing once disposed', () => {
    const { scope, api, publish } = scopeOf(section)
    const controller = new TasksSettingsController(api, createTasksViewingPrefs())
    const source = controller.panelSource
    const received: TasksPanelSettings[] = []
    const unsubscribe = source.subscribe(() => { received.push(source.getSnapshot()) })
    controller.dispose()
    scope.snapshot = { ...scope.snapshot, value: { ...section, defaultProvider: 'gitee' } }
    publish()
    expect(received).toEqual([])
    unsubscribe()
  })
})

describe('browser-local preferences', () => {
  it('opens on open issues and remembers the selection until told otherwise', () => {
    const prefs = createTasksViewingPrefs()
    expect(prefs.defaultStatus.getSnapshot()).toBe('open')
    expect(prefs.rememberRepos.getSnapshot()).toBe(true)
    prefs.setDefaultStatus('all')
    prefs.setRememberRepos(false)
    expect(localStorage.getItem('clh.tasks.defaultStatus')).toBe('all')
    expect(localStorage.getItem('clh.tasks.rememberRepos')).toBe('0')
    const reopened = createTasksViewingPrefs()
    expect(reopened.defaultStatus.getSnapshot()).toBe('all')
    expect(reopened.rememberRepos.getSnapshot()).toBe(false)
  })

  it('shows generated files until the default is hidden', () => {
    const prefs = createWorkspaceGitPrefs()
    expect(prefs.hideGenerated.getSnapshot()).toBe(false)
    const seen: boolean[] = []
    const unsubscribe = prefs.hideGenerated.subscribe(() => { seen.push(prefs.hideGenerated.getSnapshot()) })
    prefs.setHideGenerated(true)
    unsubscribe()
    expect(seen).toEqual([true])
    expect(localStorage.getItem('clh.workspaceGit.hideGenerated')).toBe('1')
    expect(createWorkspaceGitPrefs().hideGenerated.getSnapshot()).toBe(true)
  })
})
