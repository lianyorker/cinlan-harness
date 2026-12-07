/**
 * Tasks panel, browser half: the **Tasks** entry of the sidebar and the issue
 * browsing page it opens in the main column. The page reads authentication,
 * workspace sources, and issue pages through the `cinlanTasks` Remote and
 * holds no transport state of its own.
 */
import type { Context as ClientContext } from '@cinlan/cordis'
import type { RemoteResult } from '@cinlan/clh-typert-protocol'
import type {} from '@cinlan/clh-api-remotes/client'
import type {} from '@cinlan/clh-client-locale/client'
import type {} from '@cinlan/clh-cinlan-tasks/remote'
import type {} from '@cinlan/clh-api-workspace-git/remote'
import type { IWorkspaces } from '@cinlan/clh-api-workspace-controller/client'
import type {} from '@cinlan/clh-client-ui-sidebar-right/client'
import type {
  TasksActivityEntry, TasksAuthStatus, TasksGiteeStatus, TasksGitlabStatus, TasksIssue,
  TasksIssueChoices, TasksIssueComment, TasksIssueDetail, TasksIssuePage, TasksIssueUpdateRequest, TasksSource,
} from '@cinlan/clh-cinlan-tasks/types'
import type {} from '@cinlan/clh-client-ui-layout/client'
import type {} from '@cinlan/clh-client-ui-renderer/client'
// Type-only: the `settings.section` list the task-sources entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import type {} from '@cinlan/clh-client-ui-sidebar/client'
// Type-only: the `ctx.uiWorkspace` Context merge and its startSession face.
import type {} from '@cinlan/clh-client-ui-workspace/client'
import { PANEL_ID } from './definition.ts'
import { openIssueSession, type IssueSessionDeps } from './issue-session.ts'
import { TasksPage, type TasksInjected } from './TasksPage.tsx'
import { TasksPanelIcon } from './TasksPanelIcon.tsx'
import { TasksSettingsCard } from './TasksSettingsCard.tsx'
import { TasksIntegrationsCard } from './TasksIntegrationsCard.tsx'
import { workspaceGitDefinition, WORKSPACE_GIT_ID } from './workspace-git-definition.ts'
import { WorkspaceGitSettingsCard, WorkspaceGitSettingsController, type WorkspaceGitSettingsInjected } from './WorkspaceGitSettingsCard.tsx'
import { createWorkspaceGitPrefs } from './workspace-git-prefs.ts'
import { createTasksViewingPrefs } from './tasks-prefs.ts'
import { TasksSettingsController, type TasksIntegrationsInjected, type TasksSettingsInjected } from './tasks-settings.ts'
import { WorkspaceGitTab, type WorkspaceGitInjected } from './WorkspaceGitTab.tsx'
import { en, ja, es, fr, de, ru, pt, zh, NS, type CinlanTasksKey } from './locales.ts'

declare module '@cinlan/clh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Tasks panel copy. */
    'cinlanTasks': CinlanTasksKey
  }
}

export type { TasksInjected, TasksPageProps } from './TasksPage.tsx'
export type { TasksSettingsCardProps } from './TasksSettingsCard.tsx'
export type { TasksSettingsInjected } from './tasks-settings.ts'
export type { CinlanTasksKey } from './locales.ts'

/** Unwrap one Remote result into its value, throwing a readable failure otherwise. */
async function unwrap<Value>(call: Promise<RemoteResult<Value>>, operation: string): Promise<Value> {
  const result = await call
  if (result.ok) return result.value
  throw new Error(`${operation} failed: ${result.error.code}: ${result.error.message}`)
}

/** Services required by the sidebar registration, the Remote methods, and the dictionaries. */
export const inject = ['slots', 'locale', 'remote', 'remote.cinlanTasks', 'remote.workspaceGit', 'layout', 'uiWorkspace', 'sidebarRightTabs', 'sidebarRight', 'configForms']

/**
 * Client plugin body: register the dictionaries, the main panel, and the sidebar entry.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'cinlan-client-ui-tasks: dictionaries')
  const t = ctx.locale.bind(NS)
  // Shared probes and loaders: the main panel and the settings section read the same faces.
  const loadAuthStatus = async (): Promise<TasksAuthStatus> =>
    unwrap(ctx.remote.cinlanTasks.authStatus(), 'cinlanTasks.authStatus')
  const loadGitlabStatus = async (): Promise<TasksGitlabStatus> =>
    unwrap(ctx.remote.cinlanTasks.authStatusGitlab(), 'cinlanTasks.authStatusGitlab')
  const loadGiteeStatus = async (): Promise<TasksGiteeStatus> =>
    unwrap(ctx.remote.cinlanTasks.authStatusGitee(), 'cinlanTasks.authStatusGitee')
  const loadSources = async (): Promise<readonly TasksSource[]> =>
    unwrap(ctx.remote.cinlanTasks.listSources(), 'cinlanTasks.listSources')
  const loadIssues = async (provider: 'github' | 'gitlab' | 'gitee', repos: readonly string[], page: number, query: string): Promise<TasksIssuePage> =>
    unwrap(ctx.remote.cinlanTasks.listIssues({ provider, repos, page, query }), 'cinlanTasks.listIssues')
  const loadIssue = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, number: string): Promise<TasksIssueDetail> =>
    unwrap(ctx.remote.cinlanTasks.getIssue({ provider, repo, number }), 'cinlanTasks.getIssue')
  const loadChoices = async (provider: 'github' | 'gitlab' | 'gitee', repo: string): Promise<TasksIssueChoices> =>
    unwrap(ctx.remote.cinlanTasks.listIssueChoices({ provider, repo }), 'cinlanTasks.listIssueChoices')
  const loadActivity = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, number: string): Promise<readonly TasksActivityEntry[]> =>
    unwrap(ctx.remote.cinlanTasks.listIssueActivity({ provider, repo, number }), 'cinlanTasks.listIssueActivity')
  const updateIssue = async (request: TasksIssueUpdateRequest): Promise<TasksIssue> =>
    unwrap(ctx.remote.cinlanTasks.updateIssue(request), 'cinlanTasks.updateIssue')
  const setAssignees = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, number: string, values: readonly string[]): Promise<TasksIssue> =>
    unwrap(ctx.remote.cinlanTasks.setIssueAssignees({ provider, repo, number, values }), 'cinlanTasks.setIssueAssignees')
  const setLabels = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, number: string, values: readonly string[]): Promise<TasksIssue> =>
    unwrap(ctx.remote.cinlanTasks.setIssueLabels({ provider, repo, number, values }), 'cinlanTasks.setIssueLabels')
  const addComment = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, number: string, body: string): Promise<TasksIssueComment> =>
    unwrap(ctx.remote.cinlanTasks.addIssueComment({ provider, repo, number, body }), 'cinlanTasks.addIssueComment')
  const createIssue = async (provider: 'github' | 'gitlab' | 'gitee', repo: string, title: string, body: string): Promise<TasksIssue> =>
    unwrap(ctx.remote.cinlanTasks.createIssue({ provider, repo, title, body }), 'cinlanTasks.createIssue')

  // Both pages' browser-local preferences, one handle per plugin fiber.
  const gitPrefs = createWorkspaceGitPrefs()
  const viewing = createTasksViewingPrefs()

  // The 任务 settings section: the cinlan-tasks plugin's token variable names, visible providers,
  // and default provider, plus the page's preferences.
  const tasksSettings = new TasksSettingsController(ctx.configForms.get('cinlan-tasks'), viewing)
  ctx.effect(() => () => { tasksSettings.dispose() }, 'cinlan-client-ui-tasks: tasks settings form subscription')
  const probes = { loadAuthStatus, loadGitlabStatus, loadGiteeStatus }
  const tasksSettingsFace = tasksSettings.inject(probes)
  const integrationsFace = tasksSettings.integrations(probes)
  ctx.effect(() => ctx.configForms.whileServed(['cinlan-tasks'], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'integrations',
    order: 24,
    label: () => t('integrations.title'),
    locale: NS,
    inject: (): TasksIntegrationsInjected => integrationsFace,
  }, TasksIntegrationsCard))), 'cinlan-client-ui-tasks: integrations settings section')
  ctx.effect(() => ctx.configForms.whileServed(['cinlan-tasks'], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'tasks',
    order: 25,
    label: () => t('settings.title'),
    locale: NS,
    inject: (): TasksSettingsInjected => tasksSettingsFace,
  }, TasksSettingsCard))), 'cinlan-client-ui-tasks: tasks settings section')

  // Issue-to-session: a linked Session opens again; a new one starts in the repository's directory and becomes the link.
  const workspaces = ctx.get('workspaces')
  const issueSession: IssueSessionDeps = {
    repoPaths: () => tasksSettings.panelSource.getSnapshot().repoPaths,
    listLinks: issues => unwrap(ctx.remote.cinlanTasks.listIssueLinks({ issues }), 'cinlanTasks.listIssueLinks'),
    forgetLink: issue => unwrap(ctx.remote.cinlanTasks.forgetIssueLink(issue), 'cinlanTasks.forgetIssueLink'),
    link: write => unwrap(ctx.remote.cinlanTasks.linkIssue(write), 'cinlanTasks.linkIssue'),
    sessionExists: sessionId => ctx.get('sessions')?.list.getSnapshot().byId[sessionId as never] !== undefined,
    openSession: (sessionId) => { ctx.uiWorkspace.openSession(sessionId as never) },
    workspaces: workspaces === undefined ? undefined : {
      list: () => workspaces.list.getSnapshot().items.map(row => ({
        workspaceId: String(row.workspaceId), path: row.path, sessionIds: row.sessionIds.map(sessionId => String(sessionId)),
      })),
      create: async path => String((await workspaces.create({ path })).workspaceId),
    },
    startSession: (workspaceId, prompt) => { ctx.uiWorkspace.startSession(workspaceId as never, { prompt, whenDraftExists: 'append' }) },
    mounted: ctx.sidebarRight.mounted,
    prompt: (issue, repo) => t('issue.startPrompt' as never, { title: issue.title, repo, url: issue.url, number: issue.number, state: issue.state }),
  }

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: (): TasksInjected => ({
      hooks: { panel: tasksSettings.panelSource },
      loadAuthStatus, loadGitlabStatus, loadGiteeStatus, loadSources, loadIssues, loadIssue, createIssue,
      loadChoices, loadActivity, updateIssue, setAssignees, setLabels, addComment,
      openIssueSession: (issue, target, mode) => openIssueSession(issueSession, issue, target, mode),
      listIssueLinks: issues => unwrap(ctx.remote.cinlanTasks.listIssueLinks({ issues }), 'cinlanTasks.listIssueLinks'),
      listMergeRequests: (repos, state, page) =>
        unwrap(ctx.remote.cinlanTasks.listMergeRequests({ repos, state, page }), 'cinlanTasks.listMergeRequests'),
      listAssigned: (provider, page) =>
        unwrap(ctx.remote.cinlanTasks.listAssigned({ provider, page }), 'cinlanTasks.listAssigned'),
    }),
  }, TasksPage))

  // The 变更 settings section: the workspace-git plugin's volatile read limits, plus the page's browser-local preferences.
  const gitSettings = new WorkspaceGitSettingsController(ctx.configForms.get('workspace-git'), gitPrefs)
  ctx.effect(() => () => { gitSettings.dispose() }, 'cinlan-client-ui-tasks: workspace-git settings form subscription')
  const gitSettingsFace = gitSettings.inject()
  ctx.effect(() => ctx.configForms.whileServed(['workspace-git'], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'workspace-git',
    order: 26,
    label: () => t('gitSettings.title'),
    locale: NS,
    inject: (): WorkspaceGitSettingsInjected => gitSettingsFace,
  }, WorkspaceGitSettingsCard))), 'cinlan-client-ui-tasks: workspace-git settings section')
  // The workspace-git page: the live working-tree view of the on-screen Session's workspace.
  // The tab type — and with it the guide card — is registered only while the on-screen
  // Session's workspace is a git repository; a directory without a repository offers nothing to list.
  const workspaceOf = (sessionId: string): { readonly workspaceId: string; readonly path: string } | undefined => {
    const workspaces = ctx.get('workspaces') as IWorkspaces | undefined
    const items = workspaces?.list.getSnapshot().items
    const entry = items === undefined ? undefined : items.find(item => item.sessionIds.includes(sessionId as never))
    return entry === undefined ? undefined : { workspaceId: String(entry.workspaceId), path: entry.path }
  }
  const repositoryOf = new Map<string, boolean>()
  ctx.effect(() => {
    let disposeType: (() => void) | undefined
    const sync = (): void => {
      const sessionId = ctx.sidebarRight.mounted.getSnapshot()
      // A blank screen keeps the type as it is: nothing on screen names a workspace to judge.
      if (sessionId === undefined) return
      const workspace = workspaceOf(sessionId)
      const known = workspace === undefined ? undefined : repositoryOf.get(workspace.workspaceId)
      if (known === false) { disposeType?.(); disposeType = undefined; return }
      if (disposeType === undefined) disposeType = ctx.sidebarRightTabs.register(workspaceGitDefinition(t))
      if (workspace !== undefined && known === undefined) {
        void unwrap(ctx.remote.workspaceGit.branches({ workspaceId: workspace.workspaceId }), 'workspaceGit.branches').then(
          () => { repositoryOf.set(workspace.workspaceId, true); sync() },
          () => { repositoryOf.set(workspace.workspaceId, false); sync() },
        )
      }
    }
    sync()
    const unsubscribe = ctx.sidebarRight.mounted.subscribe(sync)
    return () => { unsubscribe(); disposeType?.() }
  }, 'cinlan-client-ui-tasks: workspace-git type')
  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    {
      name: 'sidebar.right.pane.tab', key: WORKSPACE_GIT_ID, locale: NS,
      inject: (): WorkspaceGitInjected => ({
        hooks: {
          hideGenerated: gitPrefs.hideGenerated, treeWidth: gitPrefs.treeWidth, defaultView: gitPrefs.defaultView,
          defaultWrap: gitPrefs.defaultWrap, pushHint: gitPrefs.pushHint,
        },
        setTreeWidth: gitPrefs.setTreeWidth,
        loadStatus: (workspaceId, base) =>
          unwrap(ctx.remote.workspaceGit.status({ workspaceId, base }), 'workspaceGit.status'),
        loadDiff: (workspaceId, path, base) =>
          unwrap(ctx.remote.workspaceGit.diff({ workspaceId, path, base }), 'workspaceGit.diff'),
        loadBranches: workspaceId =>
          unwrap(ctx.remote.workspaceGit.branches({ workspaceId }), 'workspaceGit.branches'),
        loadLog: workspaceId =>
          unwrap(ctx.remote.workspaceGit.log({ workspaceId }), 'workspaceGit.log'),
        stage: (workspaceId, paths) =>
          unwrap(ctx.remote.workspaceGit.stage({ workspaceId, paths }), 'workspaceGit.stage'),
        unstage: (workspaceId, paths) =>
          unwrap(ctx.remote.workspaceGit.unstage({ workspaceId, paths }), 'workspaceGit.unstage'),
        loadTurnPaths: (workspaceId, sessionId) =>
          unwrap(ctx.remote.workspaceGit.turnPaths({ workspaceId, sessionId }), 'workspaceGit.turnPaths'),
        sync: (workspaceId, action) =>
          unwrap(ctx.remote.workspaceGit[action]({ workspaceId }), 'workspaceGit.' + action),
        discard: (workspaceId, paths) =>
          unwrap(ctx.remote.workspaceGit.discard({ workspaceId, paths }), 'workspaceGit.discard'),
        stageHunks: (workspaceId, path, hunks) =>
          unwrap(ctx.remote.workspaceGit.stageHunks({ workspaceId, path, hunks }), 'workspaceGit.stageHunks'),
        discardHunks: (workspaceId, path, hunks) =>
          unwrap(ctx.remote.workspaceGit.discardHunks({ workspaceId, path, hunks }), 'workspaceGit.discardHunks'),
        draftCommit: (workspaceId, sessionId) =>
          unwrap(ctx.remote.workspaceGit.draftCommit({ workspaceId, sessionId }), 'workspaceGit.draftCommit'),
        commit: (workspaceId, message) =>
          unwrap(ctx.remote.workspaceGit.commit({ workspaceId, message }), 'workspaceGit.commit'),
        workspaceOf,
      }),
    },
    WorkspaceGitTab,
  ))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 6,
    label: () => t('panel'),
    locale: NS,
  }, TasksPanelIcon))
}
