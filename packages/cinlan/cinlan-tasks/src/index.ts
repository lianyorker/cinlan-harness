/**
 * Task-source service: GitHub issue browsing for the registered workspaces,
 * read through the Host's gh CLI over the subprocess seam and exposed as the
 * `cinlanTasks` Remote namespace. Detection stays local (`git remote get-url`),
 * issue pages go through `gh api`; the service exposes no mutations.
 */

import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { Context, type Volatile } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import type { SubprocessHandle, SubprocessOutputReader } from '@cinlan/clh-subprocess'
import type {} from '@cinlan/clh-workspace'
import type { KvTable } from '@cinlan/clh-storage-domain'
import { issueLinkKey, tasksDomainSpec, type StoredIssueLink } from './links.ts'
import type {
  TasksActivityEntry,
  TasksAuthStatus,
  TasksChoice,
  TasksGiteeStatus,
  TasksGitlabStatus,
  TasksIssue,
  TasksIssueChoices,
  TasksIssueComment,
  TasksIssueCommentRequest,
  TasksAssignedRequest,
  TasksIssueCreateRequest,
  TasksIssueDetail,
  TasksIssueFieldsRequest,
  TasksIssueLink,
  TasksIssueLinkRequest,
  TasksIssueLinkWrite,
  TasksIssueLinksRequest,
  TasksIssuePage,
  TasksIssueRequest,
  TasksIssueUpdateRequest,
  TasksIssuesRequest,
  TasksMergeRequest,
  TasksMergeRequestPage,
  TasksMergeRequestsRequest,
  TasksRepoPath,
  TasksSource,
} from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the `cinlanTasks` Remote namespace. */
    cinlanTasks: CinlanTasks
  }
}

/** Deployment-controlled CLI names and observation limits. */
export interface Config {
  /** gh executable name or path resolved by the active subprocess provider. */
  readonly ghExecutable: string
  /** git executable used for local remote detection only. */
  readonly gitExecutable: string
  /** Maximum captured stdout or stderr bytes for one command. */
  readonly maxOutputBytes: number
  /** Issues requested per page, passed as the API's per_page. */
  readonly perPage: number
  /** Milliseconds allowed for graceful subprocess termination. */
  readonly graceMs: number
  /** Wall-clock bound for one command; network answers this long count as failure. */
  readonly timeoutMs: number
  /** GitLab REST API base URL; self-hosted deployments point this at their host. */
  readonly gitlabApiBaseUrl: string
  /** Environment variable that carries the GitLab personal access token, when set. */
  readonly gitlabTokenEnv: Volatile<string>
  /** Gitee REST API base URL; self-hosted deployments point this at their host. */
  readonly giteeApiBaseUrl: string
  /** Environment variable that carries the Gitee personal access token, when set. */
  readonly giteeTokenEnv: Volatile<string>
  /** Providers the task panel offers; the settings page edits the list and the panel reads it. */
  readonly visibleProviders: Volatile<readonly TasksProviderId[]>
  /** Provider the task panel opens on. The settings page keeps it inside {@link visibleProviders}. */
  readonly defaultProvider: Volatile<TasksProviderId>
  /** Local directories of issue repositories, as `owner/name` pairs; the issue-to-session flow opens Sessions there. */
  readonly repoPaths: Volatile<readonly TasksRepoPath[]>
}

/** Provider ids the task panel browses. */
const TASK_PROVIDER_IDS = ['github', 'gitlab', 'gitee'] as const

/** One provider id of {@link TASK_PROVIDER_IDS}. */
export type TasksProviderId = typeof TASK_PROVIDER_IDS[number]

/** The Config as the composition supplies it; the service reads the volatile fields through their references. */
interface ConfigInput {
  gitlabTokenEnv?: string
  giteeTokenEnv?: string
  visibleProviders?: readonly TasksProviderId[]
  defaultProvider?: TasksProviderId
  repoPaths?: readonly TasksRepoPath[]
}

interface CommandResult {
  readonly stdout: string
  readonly stderr: string
  readonly stdoutTruncated: boolean
  readonly stderrTruncated: boolean
  readonly exitCode: number | null
}

const readCollected = (reader: SubprocessOutputReader | undefined): { text: string; truncated: boolean } => {
  if (reader === undefined) return { text: '', truncated: false }
  const read = reader.readFrom(0)
  return { text: read.text, truncated: read.lossy }
}

/** Compose caller cancellation with the deployment's per-command wall clock. */
function boundedSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

/**
 * Parse the project path out of a remote URL hosted on GitLab, else undefined.
 * @param url - remote URL text as git prints it.
 * @param gitlabHost - configured GitLab host whose remotes also classify.
 * @returns the project path, or undefined when the URL is not a GitLab repository.
 */
function parseGitlabRemote(url: string, gitlabHost: string): string | undefined {
  const trimmed = url.trim()
  const https = /^https?:\/\/([^/\s]+)\/(.+)\/?$/i.exec(trimmed)
  const ssh = /^[^@\s]+@([^:\s]+):(.+?)(?:\.git)?$/i.exec(trimmed)
  const sshUrl = /^ssh:\/\/git@([^/\s]+)\/(.+?)(?:\.git)?\/?$/i.exec(trimmed)
  for (const match of [https, ssh, sshUrl]) {
    if (match === null) continue
    const host = (match[1] ?? '').toLowerCase().replace(/^www\./, '')
    if (host !== 'gitlab.com' && host !== gitlabHost) continue
    const path = (match[2] ?? '').replace(/\.git$/i, '').replace(/\/+$/, '')
    const segments = path.split('/')
    if (segments.length < 2 || segments.some(segment => segment.length === 0)) continue
    return path
  }
  return undefined
}

/**
 * Parse the `owner/repo` coordinate out of a Gitee remote URL, else undefined.
 * @param url - remote URL text as git prints it.
 * @param giteeHost - configured Gitee host whose remotes also classify.
 * @returns the `owner/repo` coordinate, or undefined when the URL is not a Gitee repository.
 */
function parseGiteeRemote(url: string, giteeHost: string): string | undefined {
  const trimmed = url.trim()
  const https = /^https?:\/\/([^/\s]+)\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed)
  const ssh = /^[^@\s]+@([^:\s]+):([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i.exec(trimmed)
  const sshUrl = /^ssh:\/\/git@([^/\s]+)\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed)
  for (const match of [https, ssh, sshUrl]) {
    if (match === null) continue
    const host = (match[1] ?? '').toLowerCase().replace(/^www\./, '')
    if (host !== 'gitee.com' && host !== giteeHost) continue
    const owner = match[2] ?? ''
    const repo = (match[3] ?? '').replace(/\.git$/i, '')
    if (owner.length === 0 || repo.length === 0) continue
    return `${owner}/${repo}`
  }
  return undefined
}

/** Classify one remote URL as a ready task source, or undefined when it is no known forge. */
function classifyRemote(url: string, gitlabHost: string, giteeHost: string): { provider: 'github' | 'gitlab' | 'gitee'; repo: string } | undefined {
  const github = parseGitHubRemote(url)
  if (github !== undefined) return { provider: 'github', repo: github }
  const gitlab = parseGitlabRemote(url, gitlabHost)
  if (gitlab !== undefined) return { provider: 'gitlab', repo: gitlab }
  const gitee = parseGiteeRemote(url, giteeHost)
  if (gitee !== undefined) return { provider: 'gitee', repo: gitee }
  return undefined
}

/** The host of one API base URL, for remote matching and display. */
function hostOf(baseUrl: string, fallback: string): string {
  try {
    return new URL(baseUrl).host.toLowerCase()
  } catch {
    return fallback
  }
}

/** The GitLab API base URL's host. */
const gitlabHostOf = (baseUrl: string): string => hostOf(baseUrl, 'gitlab.com')

/** The Gitee API base URL's host. */
const giteeHostOf = (baseUrl: string): string => hostOf(baseUrl, 'gitee.com')

/** The qualifier subset the REST parameter mappings read from a raw query. */
interface HostQualifiers {
  readonly state: 'open' | 'closed' | 'all' | 'progressing' | 'rejected'
  readonly assignee: string | null
  readonly labels: readonly string[]
  readonly search: string
}

/** Read the state, assignee, labels, and free text of one raw query, ignoring the rest. */
function parseHostQualifiers(query: string): HostQualifiers {
  let state: HostQualifiers['state'] = 'all'
  let assignee: string | null = null
  const labels: string[] = []
  const free: string[] = []
  for (const token of query.trim().split(/\s+/).filter(part => part.length > 0)) {
    const lower = token.toLowerCase()
    if (lower === 'is:open') { state = 'open'; continue }
    if (lower === 'is:closed') { state = 'closed'; continue }
    if (lower === 'state:all') { state = 'all'; continue }
    if (lower === 'state:progressing') { state = 'progressing'; continue }
    if (lower === 'state:rejected') { state = 'rejected'; continue }
    if (lower === 'is:issue' || lower === 'is:pr') continue
    const colon = token.indexOf(':')
    if (colon > 0) {
      const key = token.slice(0, colon).toLowerCase()
      const value = token.slice(colon + 1)
      if (value.length > 0) {
        if (key === 'assignee') { assignee = value; continue }
        if (key === 'label') { labels.push(value); continue }
      }
    }
    free.push(token)
  }
  return { state, assignee, labels, search: free.join(' ') }
}

/** Read one configured REST token, or undefined when unset or empty. */
function readRestToken(envName: string): string | undefined {
  const value = process.env[envName]
  return value === undefined || value.length === 0 ? undefined : value
}

/** The configured GitLab token, or undefined when unset or empty. */
const readGitlabToken = (envName: string): string | undefined => readRestToken(envName)

/** The configured Gitee token, or undefined when unset or empty. */
const readGiteeToken = (envName: string): string | undefined => readRestToken(envName)

/**
 * Parse the `owner/name` coordinate out of a GitHub remote URL, else undefined.
 * @param url - remote URL text as git prints it.
 * @returns the `owner/name` coordinate, or undefined when the URL is not a GitHub repository.
 */
function parseGitHubRemote(url: string): string | undefined {
  const trimmed = url.trim()
  const https = /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed)
  if (https !== null) return `${https[1]}/${https[2]}`
  const ssh = /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i.exec(trimmed)
  if (ssh !== null) return `${ssh[1]}/${ssh[2]}`
  const sshUrl = /^ssh:\/\/git@github\.com\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(trimmed)
  if (sshUrl !== null) return `${sshUrl[1]}/${sshUrl[2]}`
  return undefined
}

const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/

/** Upper bound of repositories one search may pin; keeps one query string small. */
const MAX_REPOS = 25

/** Parse owner/name out of a search item's repository API URL, else undefined. */
function repoFromApiUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined
  const parsed = /^https:\/\/api\.github\.com\/repos\/([^/\s]+\/[^/\s]+)$/i.exec(url.trim())
  return parsed?.[1]
}

/**
 * Remove `repo:owner/name` qualifiers from a raw query without tokenizing it,
 * so quoted phrases elsewhere survive byte-for-byte. Host-side defense in
 * depth: every search is pinned to its requested repository.
 */
function stripRepoQualifiers(query: string): string {
  return query.replace(/(^|\s)repo:[^\s/]+\/[^\s"']+/gi, '$1').trim()
}

/** Shape of one item of the search API payload this service reads. */
interface ApiIssue {
  readonly number?: number
  readonly title?: string
  readonly body?: string
  readonly html_url?: string
  readonly repository_url?: string
  readonly state?: string
  readonly user?: { readonly login?: string; readonly avatar_url?: string } | null
  readonly labels?: readonly ({ readonly name?: string } | string)[]
  readonly assignees?: readonly ({ readonly login?: string; readonly avatar_url?: string } | null)[]
  readonly updated_at?: string
  readonly comments?: number
  readonly pull_request?: unknown
}

/** Map one GitLab issues payload to wire issues; a non-array payload reads as empty. */
function mapGitlabIssues(payload: unknown): readonly TasksIssue[] {
  if (!Array.isArray(payload)) return []
  return payload
    .map((item: ApiGitlabIssue): TasksIssue => {
      const assignees = (item.assignees ?? [])
        .flatMap(assignee => assignee?.username === undefined ? [] : [assignee.username])
      const assigneeAvatars = (item.assignees ?? [])
        .flatMap(assignee => assignee?.avatar_url === undefined ? [] : [assignee.avatar_url])
      const repoOfItem = /^https?:\/\/[^/]+\/(.+?)\/-\/(?:issues|work_items)\/\d+$/i.exec(item.web_url ?? '')?.[1]
      return {
        number: item.iid !== undefined ? String(item.iid) : '',
        title: item.title ?? '',
        url: item.web_url ?? '',
        state: item.state === 'closed' ? 'closed' : 'open',
        ...(item.author?.username !== undefined ? { author: item.author.username } : {}),
        ...(item.author?.avatar_url !== undefined ? { authorAvatar: item.author.avatar_url } : {}),
        ...(repoOfItem !== undefined ? { repo: repoOfItem } : {}),
        labels: (item.labels ?? []).map(label => typeof label === 'string' ? label : label.name ?? '').filter(name => name.length > 0),
        assignees,
        ...(assignees.length > 0 && assigneeAvatars.length === assignees.length ? { assigneeAvatars } : {}),
        updatedAt: item.updated_at ?? '',
        comments: item.user_notes_count ?? 0,
      }
    })
    .filter(issue => issue.number.length > 0)
}

/** Shape of one item of a Gitee project issues payload. */
interface ApiGiteeIssue {
  readonly number?: string
  readonly title?: string
  readonly html_url?: string
  readonly state?: string
  readonly user?: { readonly login?: string; readonly avatar_url?: string } | null
  readonly labels?: readonly ({ readonly name?: string } | string)[]
  readonly assignees?: readonly ({ readonly login?: string; readonly avatar_url?: string } | null)[]
  readonly updated_at?: string
  readonly comments?: number
}

/** Map one GitHub issue payload to a wire issue, defaulting the repository. */
/** Map one GitLab project merge-requests payload into merge requests; entries without an identifier are left out. */
function mapGitlabMergeRequests(payload: unknown): readonly TasksMergeRequest[] {
  if (!Array.isArray(payload)) return []
  return payload.flatMap((item): TasksMergeRequest[] => {
    const record = item as {
      iid?: unknown
      title?: unknown
      state?: unknown
      web_url?: unknown
      updated_at?: unknown
      author?: { username?: unknown }
      source_branch?: unknown
      target_branch?: unknown
      references?: { full?: unknown }
    }

    if ((typeof record.iid !== 'number' && typeof record.iid !== 'string') || typeof record.title !== 'string' || typeof record.web_url !== 'string') return []
    const full = typeof record.references?.full === 'string' ? record.references.full : undefined
    return [{
      number: String(record.iid),
      title: record.title,
      url: record.web_url,
      state: typeof record.state === 'string' ? record.state : 'unknown',
      ...(typeof record.author?.username === 'string' ? { author: record.author.username } : {}),
      sourceBranch: typeof record.source_branch === 'string' ? record.source_branch : '',
      targetBranch: typeof record.target_branch === 'string' ? record.target_branch : '',
      // The full reference reads `group/project!N`; the project path precedes the separator.
      ...(full === undefined ? {} : { repo: full.slice(0, full.lastIndexOf('!')) }),
      updatedAt: typeof record.updated_at === 'string' ? record.updated_at : '',
    }]
  })
}

function mapGitHubIssue(item: ApiIssue, repo: string): TasksIssue {
  const assignees = (item.assignees ?? [])
    .flatMap((assignee: { readonly login?: string; readonly avatar_url?: string } | null) =>
      assignee?.login === undefined ? [] : [assignee.login])
  const assigneeAvatars = (item.assignees ?? [])
    .flatMap((assignee: { readonly login?: string; readonly avatar_url?: string } | null) =>
      assignee?.avatar_url === undefined ? [] : [assignee.avatar_url])
  const repoOfItem = repoFromApiUrl(item.repository_url) ?? repo
  return {
    number: item.number !== undefined ? String(item.number) : '',
    title: item.title ?? '',
    url: item.html_url ?? '',
    state: item.state ?? 'open',
    ...(item.user?.login !== undefined ? { author: item.user.login } : {}),
    ...(item.user?.avatar_url !== undefined ? { authorAvatar: item.user.avatar_url } : {}),
    ...(repoOfItem !== undefined ? { repo: repoOfItem } : {}),
    labels: (item.labels ?? [])
      .map((label: { readonly name?: string } | string) => typeof label === 'string' ? label : label.name ?? '')
      .filter((name: string) => name.length > 0),
    assignees,
    ...(assignees.length > 0 && assigneeAvatars.length === assignees.length ? { assigneeAvatars } : {}),
    updatedAt: item.updated_at ?? '',
    comments: item.comments ?? 0,
  }
}

/** Map one comment entry to a wire comment. */
function mapComment(entry: ApiComment): TasksIssueComment {
  const author = entry.user?.login ?? entry.author?.username
  const avatar = entry.user?.avatar_url ?? entry.author?.avatar_url
  return {
    ...(author !== undefined ? { author } : {}),
    ...(avatar !== undefined ? { authorAvatar: avatar } : {}),
    body: entry.body ?? '',
    createdAt: entry.created_at ?? '',
  }
}

/** Keep a comment only when it carries a body and a timestamp. */
const keepsComment = (comment: TasksIssueComment): boolean => comment.body.length > 0 && comment.createdAt.length > 0

/** Map one Gitee issues payload to wire issues; a non-array payload reads as empty. */
function mapGiteeIssues(payload: unknown): readonly TasksIssue[] {
  if (!Array.isArray(payload)) return []
  return payload
    .map((item: ApiGiteeIssue): TasksIssue => {
      const assignees = (item.assignees ?? [])
        .flatMap(assignee => assignee?.login === undefined ? [] : [assignee.login])
      const assigneeAvatars = (item.assignees ?? [])
        .flatMap(assignee => assignee?.avatar_url === undefined ? [] : [assignee.avatar_url])
      const repoOfItem = /^https?:\/\/[^/]+\/(.+)\/issues\/[a-z0-9]+$/i
        .exec(item.html_url ?? '')?.[1]
      return {
        number: item.number ?? '',
        title: item.title ?? '',
        url: item.html_url ?? '',
        state: item.state ?? 'open',
        ...(item.user?.login !== undefined ? { author: item.user.login } : {}),
        ...(item.user?.avatar_url !== undefined ? { authorAvatar: item.user.avatar_url } : {}),
        ...(repoOfItem !== undefined ? { repo: repoOfItem } : {}),
        labels: (item.labels ?? []).map(label => typeof label === 'string' ? label : label.name ?? '').filter(name => name.length > 0),
        assignees,
        ...(assignees.length > 0 && assigneeAvatars.length === assignees.length ? { assigneeAvatars } : {}),
        updatedAt: item.updated_at ?? '',
        comments: item.comments ?? 0,
      }
    })
    .filter(issue => issue.number.length > 0)
}

/** Shape of one comment entry across the three forges' payloads. */
interface ApiComment {
  readonly body?: string
  readonly created_at?: string
  readonly system?: boolean
  readonly user?: { readonly login?: string; readonly avatar_url?: string } | null
  readonly author?: { readonly username?: string; readonly avatar_url?: string } | null
}

/**
 * Decode one REST response body. A non-JSON body keeps its text: rate-limit
 * refusals arrive as plain text, and that text is what names the cause.
 * @param response - the fetched response.
 * @returns the parsed JSON value, the raw text, or null for an empty body.
 */
async function decodeRestBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null
  const text = await response.text().catch((_unreadableBody: unknown) => '')
  if (text.length === 0) return null
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed
  } catch (_notJson) {
    return text
  }
}

/** Whether one REST response reports the anonymous rate limit rather than a real refusal. */
function isRateLimited(response: RestResponse): boolean {
  if (response.status !== 403 && response.status !== 429) return false
  const text = typeof response.body === 'string' ? response.body : JSON.stringify(response.body ?? '')
  return response.status === 429 || /rate limit|too many requests|请求过于频繁|频率/i.test(text)
}

/** The namespace's rate-limit failure for one forge. */
function rateLimitedError(provider: 'gitlab' | 'gitee', response: RestResponse): RemoteError {
  const tokenName = provider === 'gitlab' ? 'CINLAN_GITLAB_TOKEN' : 'CINLAN_GITEE_TOKEN'
  return new RemoteError('cinlan-tasks/rate-limited', `${provider} rate limit reached for anonymous requests; set ${tokenName} to raise it`, {
    provider,
    detail: `HTTP ${response.status}: ${(typeof response.body === 'string' ? response.body : JSON.stringify(response.body ?? '')).slice(0, 200)}`,
  })
}

/** One GitHub timeline entry, narrowed to the fields the activity mapper reads. */
interface GitHubTimelineEntry {
  readonly event?: string
  readonly created_at?: string
  readonly actor?: { readonly login?: string; readonly avatar_url?: string } | null
  readonly user?: { readonly login?: string; readonly avatar_url?: string } | null
  readonly label?: { readonly name?: string } | null
  readonly assignee?: { readonly login?: string } | null
  readonly rename?: { readonly to?: string } | null
}

/** One GitLab resource event or Gitee operate log, narrowed to the fields the mappers read. */
interface RestActivityEntry {
  readonly state?: string
  readonly action?: string
  readonly action_name?: string
  readonly content?: string
  readonly created_at?: string
  readonly operate_at?: string
  readonly user?: { readonly username?: string; readonly login?: string; readonly avatar_url?: string } | null
  readonly label?: { readonly name?: string } | null
}

/** One label or member record, narrowed to the fields a choice reads. */
interface RestChoiceEntry {
  readonly name?: string
  readonly login?: string
  readonly username?: string
}

/** Map one REST list response to selectable choices, skipping malformed entries. */
function toChoices(
  response: RestResponse,
  project: (entry: RestChoiceEntry) => { readonly value?: string | undefined; readonly label?: string | undefined },
): readonly TasksChoice[] {
  if (!response.ok || !Array.isArray(response.body)) return []
  return (response.body as RestChoiceEntry[])
    .map(entry => project(entry))
    .flatMap(choice => typeof choice.value === 'string' && choice.value.length > 0
      ? [{ value: choice.value, label: choice.label ?? choice.value }]
      : [])
}

/** Map one REST activity list to entries, skipping entries without a timestamp. */
function toActivity(
  response: RestResponse,
  project: (entry: RestActivityEntry) => TasksActivityEntry,
): readonly TasksActivityEntry[] {
  if (!response.ok || !Array.isArray(response.body)) return []
  return (response.body as RestActivityEntry[])
    .map(entry => project(entry))
    .filter(entry => entry.at.length > 0)
}

/** The activity kind one GitHub timeline event maps to, or undefined to skip it. */
function githubActivityKind(event: string | undefined): string | undefined {
  switch (event) {
    case 'assigned': return 'assigned'
    case 'unassigned': return 'unassigned'
    case 'labeled': return 'labeled'
    case 'unlabeled': return 'unlabeled'
    case 'closed': return 'closed'
    case 'reopened': return 'reopened'
    case 'mentioned': return 'mentioned'
    case 'cross-referenced': return 'referenced'
    case 'renamed': return 'renamed'
    case 'commented': return 'commented'
    case 'milestoned':
    case 'demilestoned':
      return 'other'
    default: return undefined
  }
}

/** The activity kind one Gitee operate-log action maps to. */
function giteeActivityKind(action: string): string {
  const text = action.toLowerCase()
  if (text.includes('assignee') || text.includes('指派')) return 'assigned'
  if (text.includes('label') || text.includes('标签')) return 'labeled'
  if (text.includes('close') || text.includes('关闭')) return 'closed'
  if (text.includes('reopen') || text.includes('重新打开')) return 'reopened'
  if (text.includes('title') || text.includes('标题')) return 'renamed'
  if (text.includes('comment') || text.includes('评论')) return 'commented'
  return 'other'
}

/** One REST write: an HTTP method and optional body, absent for reads. */
interface RestWrite {
  readonly method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  readonly body?: string
}

/** One decoded REST response. */
interface RestResponse {
  readonly ok: boolean
  readonly status: number
  readonly body: unknown
  readonly headers: Headers
}

/** Shape of one item of a GitLab project issues payload. */
interface ApiGitlabIssue {
  readonly iid?: number
  readonly title?: string
  readonly web_url?: string
  readonly state?: string
  readonly author?: { readonly username?: string; readonly avatar_url?: string } | null
  readonly labels?: readonly (string | { readonly name?: string })[]
  readonly assignees?: readonly ({ readonly username?: string; readonly avatar_url?: string } | null)[]
  readonly updated_at?: string
  readonly user_notes_count?: number
}

/** Envelope of the `search/issues` API payload. */
interface ApiSearchPayload {
  readonly total_count?: number
  readonly incomplete_results?: boolean
  readonly items?: readonly ApiIssue[]
}

/** Dependency, build-output, and scratch directories the nested scan never descends into. */
const PRUNE_DIRS = new Set([
  'node_modules', 'vendor', 'lib', 'dist', 'build', 'out', 'target', 'coverage',
  'tmp', 'temp', '.git', '.next', '.turbo', '.cache', '__pycache__', 'bin', 'obj',
])

/** Upper bound of directories probed per workspace; keeps pathological trees flat-scan only. */
const MAX_SCAN_DIRS = 200

/**
 * Host service behind the `cinlanTasks` namespace. Authentication and issue
 * pages come from gh; workspace detection reads git remotes locally so the
 * panel's first paint never waits on the network.
 */
export class CinlanTasks extends TypertRemoteService {
  static inject = ['subprocess', 'workspaceRegistry', 'storageDomain']

  /** Schema for {@link Config}; Settings exposes the volatile fields. */
  static Config = z.object({
    ghExecutable: z.string().default('gh'),
    gitExecutable: z.string().default('git'),
    maxOutputBytes: z.number().step(1).min(1).default(4 * 1024 * 1024),
    perPage: z.number().step(1).min(1).max(100).default(20),
    graceMs: z.number().step(1).min(1).default(2000),
    timeoutMs: z.number().step(1).min(1000).max(120000).default(20000),
    gitlabApiBaseUrl: z.string().default('https://gitlab.com/api/v4'),
    gitlabTokenEnv: z.string().min(1).default('CINLAN_GITLAB_TOKEN').volatile(),
    giteeApiBaseUrl: z.string().default('https://gitee.com/api/v5'),
    giteeTokenEnv: z.string().min(1).default('CINLAN_GITEE_TOKEN').volatile(),
    visibleProviders: z.array(z.union(TASK_PROVIDER_IDS)).min(1).default([...TASK_PROVIDER_IDS]).volatile(),
    defaultProvider: z.union(TASK_PROVIDER_IDS).default('github').volatile(),
    repoPaths: z.array(z.object({
      repo: z.string().pattern(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
      path: z.string().pattern(/^([A-Za-z]:[\\/]|\\\\|\/)/),
    })).default([]).volatile(),
  }) as z<ConfigInput, Config>

  /**
   * @param ctx - Host context carrying the subprocess seam and the workspace registry.
   * @param config - deployment CLI names and caps.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'cinlanTasks')
  }
  /** The issue-link table once opened; the first link read or write opens the domain. */
  private links: Promise<KvTable<string, StoredIssueLink>> | undefined

  /**
   * Report the gh CLI's installation and github.com authentication facts.
   * @param signal - caller cancellation.
   * @returns installation, authentication, account, and version facts.
   */
  @Remote
  async authStatus(signal: AbortSignal): Promise<TasksAuthStatus> {
    let version: string | undefined
    try {
      const probe = await this.run('', this.config.ghExecutable, ['--version'], signal)
      version = /^gh version (\S+)/.exec(probe.stdout.trim())?.[1]
    } catch {
      return { cliInstalled: false, authenticated: false }
    }
    try {
      const status = await this.run('', this.config.ghExecutable, ['auth', 'status'], signal)
      const text = `${status.stdout}\n${status.stderr}`
      const account = /Logged in to github\.com account (\S+)/.exec(text)?.[1]
      // gh lists the token's scopes on its own line, as comma-separated single-quoted names.
      const scopesLine = /Token scopes:\s*(.+)/i.exec(text)?.[1]
      const scopes = scopesLine?.split(',').map(scope => scope.trim().replace(/^['"]|['"]$/g, '')).filter(scope => scope.length > 0) ?? []
      return {
        cliInstalled: true,
        authenticated: account !== undefined,
        ...(account !== undefined ? { account } : {}),
        ...(version !== undefined ? { cliVersion: version } : {}),
        ...(scopes.length === 0 ? {} : { scopes }),
      }
    } catch {
      return { cliInstalled: true, authenticated: false, ...(version !== undefined ? { cliVersion: version } : {}) }
    }
  }

  /**
   * Report the configured GitLab API's reachability and token facts.
   * @param signal - caller cancellation.
   * @returns reachability, token authentication, account, and host facts.
   */
  @Remote
  async authStatusGitlab(signal: AbortSignal): Promise<TasksGitlabStatus> {
    const host = gitlabHostOf(this.config.gitlabApiBaseUrl)
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    if (token !== undefined) {
      try {
        const response = await this.gitlabRequest('/user', token, signal)
        if (response.ok) {
          const account = (response.body as { username?: string }).username
          return { reachable: true, authenticated: true, ...(account !== undefined ? { account } : {}), host }
        }
        return { reachable: true, authenticated: false, host }
      } catch (_tokenProbeFailed) {
        // A failed authenticated probe falls through to the anonymous reachability check.
      }
    }
    try {
      const response = await this.gitlabRequest('/projects?per_page=1', token, signal)
      return { reachable: response.ok, authenticated: false, host }
    } catch (_unreachable) {
      return { reachable: false, authenticated: false, host }
    }
  }

  /**
   * Report the configured Gitee API's reachability and token facts.
   * @param signal - caller cancellation.
   * @returns reachability, token authentication, account, and host facts.
   */
  @Remote
  async authStatusGitee(signal: AbortSignal): Promise<TasksGiteeStatus> {
    const host = giteeHostOf(this.config.giteeApiBaseUrl)
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    if (token !== undefined) {
      try {
        const response = await this.giteeRequest('/user', token, signal)
        if (response.ok) {
          const account = (response.body as { login?: string }).login
          return { reachable: true, authenticated: true, ...(account !== undefined ? { account } : {}), host }
        }
        return { reachable: true, authenticated: false, host }
      } catch (_tokenProbeFailed) {
        // A failed authenticated probe falls through to the anonymous reachability check.
      }
    }
    try {
      // Any HTTP answer at all, 401 included, proves the API host is reachable.
      await this.giteeRequest('/user', token, signal)
      return { reachable: true, authenticated: false, host }
    } catch (_unreachable) {
      return { reachable: false, authenticated: false, host }
    }
  }

  /**
   * Run one Gitee REST request, carrying the token as the `access_token` query parameter.
   * @param path - API path with its query string.
   * @param token - personal access token, or undefined for anonymous public access.
   * @param signal - caller cancellation.
   * @returns the decoded response with its ok flag and headers.
   */
  private async giteeRequest(path: string, token: string | undefined, signal: AbortSignal, write?: RestWrite): Promise<RestResponse> {
    const url = new URL(this.config.giteeApiBaseUrl.replace(/\/+$/, '') + path)
    const headers: Record<string, string> = { Accept: 'application/json' }
    let formBody: string | undefined
    if (write !== undefined) {
      const form = new URLSearchParams(write.body ?? '')
      if (token !== undefined) form.set('access_token', token)
      formBody = form.toString()
      headers['Content-Type'] = 'application/x-www-form-urlencoded'
    } else if (token !== undefined) {
      url.searchParams.set('access_token', token)
    }
    const response = await fetch(url, {
      headers,
      method: write === undefined ? 'GET' : write.method ?? 'POST',
      ...(formBody !== undefined ? { body: formBody } : {}),
      signal: boundedSignal(signal, this.config.timeoutMs),
    })
    return { ok: response.ok, status: response.status, body: await decodeRestBody(response), headers: response.headers }
  }

  /**
   * Run one GitLab REST request.
   * @param path - API path with its query string.
   * @param token - personal access token, or undefined for anonymous public access.
   * @param signal - caller cancellation.
   * @returns the decoded response with its ok flag and headers.
   */
  private async gitlabRequest(path: string, token: string | undefined, signal: AbortSignal, write?: RestWrite): Promise<RestResponse> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (token !== undefined) headers.Authorization = 'Bearer ' + token
    // String concatenation, not URL resolution: a base without a trailing slash
    // would drop its last path segment when resolving a relative path.
    const url = this.config.gitlabApiBaseUrl.replace(/\/+$/, '') + path
    const response = await fetch(url, {
      headers,
      method: write === undefined ? 'GET' : write.method ?? 'POST',
      ...(write?.body !== undefined ? { body: write.body } : {}),
      signal: boundedSignal(signal, this.config.timeoutMs),
    })
    return { ok: response.ok, status: response.status, body: await decodeRestBody(response), headers: response.headers }
  }

  /**
   * Detect every registered workspace's task sources without touching the network.
   * @param signal - caller cancellation.
   * @returns every workspace's sources, nested repositories included, both forges.
   */
  @Remote
  async listSources(signal: AbortSignal): Promise<readonly TasksSource[]> {
    const workspaces = this.ctx.workspaceRegistry.list()
    const gitlabHost = gitlabHostOf(this.config.gitlabApiBaseUrl)
    const giteeHost = giteeHostOf(this.config.giteeApiBaseUrl)
    const probed = await Promise.allSettled(workspaces.map(async (workspace): Promise<readonly TasksSource[]> => {
      const base = { workspaceId: String(workspace.id), title: workspace.title, path: workspace.path }
      const root = await this.probeRepo(workspace.path, signal)
      const rootForge = root === undefined || root.exitCode !== 0 ? undefined : classifyRemote(root.stdout, gitlabHost, giteeHost)
      const rootSource: TasksSource = root === undefined
        ? { ...base, provider: 'github', state: 'unreadable' }
        : root.exitCode !== 0 || root.stdout.trim().length === 0
          ? { ...base, provider: 'github', state: 'no-remote' }
          : rootForge === undefined
            ? { ...base, provider: 'github', state: 'not-github' }
            : { ...base, provider: rootForge.provider, repo: rootForge.repo, state: 'ready' }
      const nested = await this.scanNestedSources(workspace.path, base.workspaceId, gitlabHost, giteeHost, signal)
      if (rootSource.state === 'ready') return [rootSource, ...nested]
      // A repo-less workspace root only stays visible when nothing nested was
      // found; otherwise its row would duplicate the noise the nested scan hides.
      return nested.length === 0 ? [rootSource] : nested
    }))
    const seen = new Set<string>()
    return probed.flatMap((outcome): readonly TasksSource[] => {
      if (outcome.status === 'rejected') return []
      return outcome.value.filter((source) => {
        if (source.state !== 'ready' || source.repo === undefined) return true
        if (seen.has(source.repo)) return false
        seen.add(source.repo)
        return true
      })
    })
  }

  /**
   * Probe one directory's origin remote. Returns the command result, or
   * undefined when the spawn itself failed (missing binary, abort).
   */
  private async probeRepo(path: string, signal: AbortSignal): Promise<CommandResult | undefined> {
    try {
      return await this.run(path, this.config.gitExecutable, ['remote', 'get-url', 'origin'], signal)
    } catch {
      return undefined
    }
  }

  /**
   * Scan a workspace's first two directory levels for nested git repositories
   * whose origin parses as GitHub or GitLab. Only ready sources emerge: nested rows in
   * error states would multiply noise across a project tree. Dependency and
   * scratch directories are pruned so the walk stays flat and fast.
   */
  private async scanNestedSources(
    rootPath: string, workspaceId: string, gitlabHost: string, giteeHost: string, signal: AbortSignal,
  ): Promise<readonly TasksSource[]> {
    const dirs: { path: string; label: string }[] = []
    for (let depth = 1; depth <= 2; depth++) {
      const parents = depth === 1 ? [{ path: rootPath, label: '' }] : dirs.filter(dir => dir.label.split('/').length === depth - 1)
      const level: { path: string; label: string }[] = []
      for (const parent of parents) {
        if (depth > 1 && existsSync(join(parent.path, '.git'))) continue
        let entries
        try {
          entries = await readdir(parent.path, { withFileTypes: true })
        } catch {
          continue
        }
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith('.') || PRUNE_DIRS.has(entry.name)) continue
          level.push({ path: join(parent.path, entry.name), label: parent.label === '' ? entry.name : `${parent.label}/${entry.name}` })
        }
      }
      dirs.push(...level)
      if (dirs.length > MAX_SCAN_DIRS) break
    }
    const probed = await Promise.allSettled(dirs.slice(0, MAX_SCAN_DIRS).map(async (dir): Promise<TasksSource | undefined> => {
      if (!existsSync(join(dir.path, '.git'))) return undefined
      const remote = await this.probeRepo(dir.path, signal)
      if (remote === undefined || remote.exitCode !== 0 || remote.stdout.trim().length === 0) return undefined
      const forge = classifyRemote(remote.stdout, gitlabHost, giteeHost)
      if (forge === undefined) return undefined
      return {
        workspaceId,
        title: dir.label,
        path: dir.path,
        provider: forge.provider,
        repo: forge.repo,
        state: 'ready' as const,
      }
    }))
    return probed.flatMap(outcome => outcome.status === 'fulfilled' && outcome.value !== undefined ? [outcome.value] : [])
  }

  /**
   * Read one page of issues across one or more repositories through the search
   * API. The query is pinned to the requested repositories (one `repo:`
   * qualifier each), `repo:` qualifiers inside it are stripped so one request
   * can never escape, and participant `@me` tokens resolve to the
   * authenticated account. The query itself scopes issue/PR visibility; an
   * empty query defaults to open issues.
   * @param request - repositories, page, and raw search query.
   * @param signal - caller cancellation.
   * @returns one page of issues with the search API's own pagination metadata.
   */
  @Remote
  async listIssues(request: TasksIssuesRequest, signal: AbortSignal): Promise<TasksIssuePage> {
    if (request.provider === 'gitlab') return this.listGitlabIssues(request, signal)
    if (request.provider === 'gitee') return this.listGiteeIssues(request, signal)
    const repos = [...new Set(request.repos)]
    if (repos.length === 0 || repos.length > MAX_REPOS || !repos.every(repo => REPO_PATTERN.test(repo))) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'repositories must be one to twenty-five owner/name pairs', {
        detail: JSON.stringify(request.repos.slice(0, 5)),
      })
    }
    const page = Math.max(1, Math.floor(request.page ?? 1))
    const perPage = this.config.perPage
    const stripped = stripRepoQualifiers((request.query ?? '').trim())
    const substituted = await this.substituteMe(stripped, signal)
    const text = substituted.length > 0 ? substituted : 'is:issue is:open'
    let result: CommandResult
    try {
      result = await this.run('', this.config.ghExecutable, [
        'api', 'search/issues', '-X', 'GET',
        '-f', `q=${repos.map(repo => `repo:${repo}`).join(' ')} ${text}`,
        '-f', 'sort=updated',
        '-f', 'order=desc',
        '-f', `per_page=${perPage}`,
        '-f', `page=${page}`,
      ], signal)
    } catch (error: unknown) {
      throw this.commandFailure('list-issues', error)
    }
    if (result.exitCode !== 0) throw this.failureFromCli('list-issues', result)
    if (result.stdoutTruncated) {
      throw new RemoteError('cinlan-tasks/command-failed', 'gh api output exceeded the configured limit', {
        operation: 'list-issues', detail: 'output truncated',
      })
    }
    let payload: ApiSearchPayload
    try {
      payload = JSON.parse(result.stdout) as ApiSearchPayload
    } catch (error: unknown) {
      throw new RemoteError('cinlan-tasks/command-failed', 'gh api returned an unreadable payload', {
        operation: 'list-issues', detail: 'response was not JSON',
      }, { cause: error })
    }
    if (typeof payload !== 'object' || payload === null || !Array.isArray(payload.items)) {
      throw new RemoteError('cinlan-tasks/command-failed', 'gh api returned an unexpected payload', {
        operation: 'list-issues', detail: 'search response carried no items array',
      })
    }
    const issues = payload.items
      .map((item): TasksIssue => mapGitHubIssue(item, ''))
      .filter(issue => issue.number.length > 0)
    // The search API never serves beyond the first thousand hits of a query.
    const totalCount = Math.min(typeof payload.total_count === 'number' ? payload.total_count : issues.length, 1000)
    return { issues, page, perPage, totalCount, hasMore: page * perPage < totalCount }
  }

  /**
   * Read one page of GitLab project merge requests. Each requested project
   * contributes its own page of the same index; the merged list sorts by
   * update instant and the totals sum the projects' own header counts.
   * @param request - project paths, the state filter, and the page.
   * @param signal - caller cancellation.
   * @returns one page of merge requests with merged pagination metadata.
   */
  @Remote
  async listMergeRequests(request: TasksMergeRequestsRequest, signal: AbortSignal): Promise<TasksMergeRequestPage> {
    this.assertRepos(request.repos)
    const page = Math.max(1, Math.floor(request.page ?? 1))
    const perPage = this.config.perPage
    const params = new URLSearchParams({
      order_by: 'updated_at',
      sort: 'desc',
      per_page: String(perPage),
      page: String(page),
    })
    const state = request.state ?? 'opened'
    if (state !== 'all') params.set('state', state)
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    const pages = await Promise.all(request.repos.map(repo =>
      this.gitlabRequest('/projects/' + encodeURIComponent(repo) + '/merge_requests?' + params.toString(), token, signal)))
    const failure = pages.find(response => !response.ok)
    if (failure !== undefined) {
      if (isRateLimited(failure)) throw rateLimitedError('gitlab', failure)
      throw new RemoteError('cinlan-tasks/gitlab-failed', 'GitLab answered ' + failure.status + ' for the project merge requests request', {
        operation: 'list-merge-requests', detail: JSON.stringify(failure.body).slice(0, 400),
      })
    }
    const items = pages.flatMap(response => mapGitlabMergeRequests(response.body))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, perPage)
    const totalCount = pages.reduce((sum, response) => sum + (Number(response.headers.get('x-total')) || 0), 0)
    return { items, page, perPage, totalCount, hasMore: page * perPage < totalCount }
  }

  /**
   * Read one page of the open issues assigned to the authenticated account
   * across every repository. GitHub answers through its search API, GitLab
   * through the user-scoped issues endpoint; both need authentication.
   * @param request - the forge and the page.
   * @param signal - caller cancellation.
   * @returns one page of assigned issues with the forge's pagination metadata.
   */
  @Remote
  async listAssigned(request: TasksAssignedRequest, signal: AbortSignal): Promise<TasksIssuePage> {
    const page = Math.max(1, Math.floor(request.page ?? 1))
    const perPage = this.config.perPage
    if (request.provider === 'gitlab') {
      const token = readGitlabToken(this.config.gitlabTokenEnv.get())
      if (token === undefined) {
        throw new RemoteError('cinlan-tasks/gitlab-failed', 'the assigned view needs a GitLab token; set the configured environment variable', {
          operation: 'list-assigned', detail: 'unauthenticated',
        })
      }
      const params = new URLSearchParams({ scope: 'assigned_to_me', state: 'opened', order_by: 'updated_at', sort: 'desc', per_page: String(perPage), page: String(page) })
      const response = await this.gitlabRequest('/issues?' + params.toString(), token, signal)
      if (!response.ok) {
        if (isRateLimited(response)) throw rateLimitedError('gitlab', response)
        throw new RemoteError('cinlan-tasks/gitlab-failed', 'GitLab answered ' + response.status + ' for the assigned issues request', {
          operation: 'list-assigned', detail: JSON.stringify(response.body).slice(0, 400),
        })
      }
      const totalCount = Number(response.headers.get('x-total')) || 0
      return { issues: mapGitlabIssues(response.body), page, perPage, totalCount, hasMore: page * perPage < totalCount }
    }
    let result: CommandResult
    try {
      result = await this.run('', this.config.ghExecutable, [
        'api', 'search/issues', '-X', 'GET',
        '-f', 'q=assignee:@me is:issue is:open',
        '-f', 'sort=updated',
        '-f', 'order=desc',
        '-f', 'per_page=' + String(perPage),
        '-f', 'page=' + String(page),
      ], signal)
    } catch (error: unknown) {
      throw this.commandFailure('list-assigned', error)
    }
    if (result.exitCode !== 0) throw this.failureFromCli('list-assigned', result)
    let payload: ApiSearchPayload
    try {
      payload = JSON.parse(result.stdout) as ApiSearchPayload
    } catch (error: unknown) {
      throw new RemoteError('cinlan-tasks/command-failed', 'gh api returned an unreadable payload', {
        operation: 'list-assigned', detail: 'response was not JSON',
      }, { cause: error })
    }
    if (typeof payload !== 'object' || payload === null || !Array.isArray(payload.items)) {
      throw new RemoteError('cinlan-tasks/command-failed', 'gh api returned an unexpected payload', {
        operation: 'list-assigned', detail: 'search response carried no items array',
      })
    }
    const issues = payload.items.map((item): TasksIssue => mapGitHubIssue(item, '')).filter(issue => issue.number.length > 0)
    const totalCount = Math.min(typeof payload.total_count === 'number' ? payload.total_count : issues.length, 1000)
    return { issues, page, perPage, totalCount, hasMore: page * perPage < totalCount }
  }
  /**
   * Record which Session an issue's work continues in, replacing any earlier link.
   * @param request - the issue, the Session, and the issue's title at link time.
   * @returns the recorded link.
   */
  @Remote
  async linkIssue(request: TasksIssueLinkWrite): Promise<TasksIssueLink> {
    this.assertIssueLink(request)
    if (request.sessionId.length === 0) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'an issue link needs the Session it continues', { detail: 'no session' })
    }
    const stored: StoredIssueLink = { sessionId: request.sessionId, title: request.title, linkedAt: new Date().toISOString() }
    await (await this.issueLinks()).put(issueLinkKey(request.provider, request.repo, request.number), stored)
    return { provider: request.provider, repo: request.repo, number: request.number, ...stored }
  }

  /**
   * Read the links of the listed issues; an issue without one is left out.
   * @param request - the issues to look up, at most 500.
   * @returns the recorded links, in request order.
   */
  @Remote
  async listIssueLinks(request: TasksIssueLinksRequest): Promise<readonly TasksIssueLink[]> {
    if (request.issues.length === 0 || request.issues.length > 500) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'a link read lists one to 500 issues', { detail: 'issue count' })
    }
    const table = await this.issueLinks()
    const links: TasksIssueLink[] = []
    for (const issue of request.issues) {
      this.assertIssueLink(issue)
      const stored = table.get(issueLinkKey(issue.provider, issue.repo, issue.number))
      if (stored !== undefined) links.push({ ...issue, ...stored })
    }
    return links
  }

  /**
   * Remove one issue's link, as when its Session is gone.
   * @param request - the issue whose link goes.
   * @returns whether a link existed.
   */
  @Remote
  async forgetIssueLink(request: TasksIssueLinkRequest): Promise<boolean> {
    this.assertIssueLink(request)
    return (await this.issueLinks()).delete(issueLinkKey(request.provider, request.repo, request.number))
  }

  /** The issue-link table, opened on first use and closed with the plugin. */
  private issueLinks(): Promise<KvTable<string, StoredIssueLink>> {
    this.links ??= this.openLinks()
    return this.links
  }

  /** Open the issue-link table; a composition without the storage domain form fails loud on the first link call. */
  private async openLinks(): Promise<KvTable<string, StoredIssueLink>> {
    const facility = this.ctx.get('storageDomain')
    if (facility === undefined) throw new RemoteError('cinlan-tasks/invalid-request', 'the storage domain form is not mounted', { detail: 'storage domain' })
    const domain = await facility.open(tasksDomainSpec)
    this.ctx.effect(() => () => domain.close(), 'cinlan-tasks: issue-link domain')
    return domain.table('issue_links')
  }

  /** Fail with the shared invalid-request code unless the issue names a forge, one repository path, and a number. */
  private assertIssueLink(issue: TasksIssueLinkRequest): void {
    if (!TASK_PROVIDER_IDS.includes(issue.provider) || !/^[^/\s]+\/[^/\s]+$/.test(issue.repo) || issue.number.length === 0) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'an issue link needs a forge, one owner/name repository, and an issue number', {
        detail: 'issue coordinates',
      })
    }
  }


  /** Fail with the shared invalid-request code unless the repository list is one to twenty-five slash-separated project paths. */
  private assertRepos(repos: readonly string[]): void {
    const repoPattern = /^[^/\s]+(?:\/[^/\s]+){1,4}$/
    if (repos.length === 0 || repos.length > MAX_REPOS || !repos.every(repo => repoPattern.test(repo))) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'repositories must be one to twenty-five slash-separated project paths', {
        detail: JSON.stringify(repos.slice(0, 5)),
      })
    }
  }

  /**
   * Read one page of GitLab project issues. Each requested project contributes
   * its own page of the same index; the merged list sorts by update instant
   * and the totals sum the projects' own header counts, so the pager reads a
   * consistent union window. Query qualifiers map to the project issues
   * parameters: state, assignee, labels, and free text become `state`,
   * `assignee_username`, `labels`, and `search`.
   * @param request - repositories, page, and raw search query.
   * @param signal - caller cancellation.
   * @returns one page of issues with merged pagination metadata.
   */
  private async listGitlabIssues(request: TasksIssuesRequest, signal: AbortSignal): Promise<TasksIssuePage> {
    const repos = [...new Set(request.repos)]
    const repoPattern = /^[^/\s]+(?:\/[^/\s]+){1,4}$/
    if (repos.length === 0 || repos.length > MAX_REPOS || !repos.every(repo => repoPattern.test(repo))) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'repositories must be one to twenty-five slash-separated project paths', {
        detail: JSON.stringify(request.repos.slice(0, 5)),
      })
    }
    const page = Math.max(1, Math.floor(request.page ?? 1))
    const perPage = this.config.perPage
    // An empty query means open issues on both forges; GitHub does it by
    // substitution on its own branch, GitLab by seeding the state qualifier.
    const rawQuery = (request.query ?? '').trim()
    const qualifiers = parseHostQualifiers(rawQuery.length === 0 ? 'is:open' : rawQuery)
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    let assignee: string | null = qualifiers.assignee
    if (assignee === '@me') {
      if (token === undefined) {
        throw new RemoteError('cinlan-tasks/gitlab-failed', 'assignee @me needs a GitLab token; set the configured environment variable', {
          operation: 'list-issues', detail: 'unauthenticated @me',
        })
      }
      const response = await this.gitlabRequest('/user', token, signal)
      const account = response.ok ? (response.body as { username?: string }).username : undefined
      if (account === undefined) {
        throw new RemoteError('cinlan-tasks/gitlab-failed', 'the GitLab token did not answer /user, so @me cannot resolve', {
          operation: 'list-issues', detail: 'token rejected',
        })
      }
      assignee = account
    }
    const params = new URLSearchParams({
      order_by: 'updated_at',
      sort: 'desc',
      per_page: String(perPage),
      page: String(page),
    })
    if (qualifiers.state !== 'all') params.set('state', qualifiers.state === 'closed' ? 'closed' : 'opened')
    if (assignee !== null) params.set('assignee_username', assignee)
    if (qualifiers.labels.length > 0) params.set('labels', qualifiers.labels.join(','))
    if (qualifiers.search.length > 0) params.set('search', qualifiers.search)
    const pages = await Promise.all(repos.map(repo =>
      this.gitlabRequest(`/projects/${encodeURIComponent(repo)}/issues?${params.toString()}`, token, signal)))
    const failures = pages.filter(response => !response.ok)
    if (failures.length > 0) {
      const failure = failures[0]
      if (failure === undefined) throw new Error('unreachable')
      if (isRateLimited(failure)) throw rateLimitedError('gitlab', failure)
      throw new RemoteError('cinlan-tasks/gitlab-failed', `GitLab answered ${failure.status} for the project issues request`, {
        operation: 'list-issues', detail: JSON.stringify(failure.body).slice(0, 400),
      })
    }
    const issues = pages.flatMap(response => mapGitlabIssues(response.body))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, perPage)
    const totalCount = pages.reduce((sum, response) =>
      sum + (Number(response.headers.get('x-total')) || 0), 0)
    return { issues, page, perPage, totalCount, hasMore: page * perPage < totalCount }
  }

  /**
   * Read one page of Gitee repository issues. Each requested repository
   * contributes its own page of the same index; the merged list sorts by
   * update instant and the totals sum the repositories' own header counts.
   * Query qualifiers map to the repository issues parameters: state (open,
   * progressing, closed, rejected, or all), assignee, labels, and free text
   * become `state`, `assignee`, `labels`, and `q`.
   * @param request - repositories, page, and raw search query.
   * @param signal - caller cancellation.
   * @returns one page of issues with merged pagination metadata.
   */
  private async listGiteeIssues(request: TasksIssuesRequest, signal: AbortSignal): Promise<TasksIssuePage> {
    const repos = [...new Set(request.repos)]
    if (repos.length === 0 || repos.length > MAX_REPOS || !repos.every(repo => REPO_PATTERN.test(repo))) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'repositories must be one to twenty-five owner/name pairs', {
        detail: JSON.stringify(request.repos.slice(0, 5)),
      })
    }
    const page = Math.max(1, Math.floor(request.page ?? 1))
    const perPage = this.config.perPage
    const rawQuery = (request.query ?? '').trim()
    const qualifiers = parseHostQualifiers(rawQuery.length === 0 ? 'is:open' : rawQuery)
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    let assignee: string | null = qualifiers.assignee
    if (assignee === '@me') {
      if (token === undefined) {
        throw new RemoteError('cinlan-tasks/gitee-failed', 'assignee @me needs a Gitee token; set the configured environment variable', {
          operation: 'list-issues', detail: 'unauthenticated @me',
        })
      }
      const response = await this.giteeRequest('/user', token, signal)
      const account = response.ok ? (response.body as { login?: string }).login : undefined
      if (account === undefined) {
        throw new RemoteError('cinlan-tasks/gitee-failed', 'the Gitee token did not answer /user, so @me cannot resolve', {
          operation: 'list-issues', detail: 'token rejected',
        })
      }
      assignee = account
    }
    const params = new URLSearchParams({
      sort: 'updated',
      direction: 'desc',
      per_page: String(perPage),
      page: String(page),
    })
    params.set('state', qualifiers.state)
    if (assignee !== null) params.set('assignee', assignee)
    if (qualifiers.labels.length > 0) params.set('labels', qualifiers.labels.join(','))
    if (qualifiers.search.length > 0) params.set('q', qualifiers.search)
    const pages = await Promise.all(repos.map(repo =>
      this.giteeRequest(`/repos/${repo}/issues?${params.toString()}`, token, signal)))
    const failures = pages.filter(response => !response.ok)
    if (failures.length > 0) {
      const failure = failures[0]
      if (failure === undefined) throw new Error('unreachable')
      if (isRateLimited(failure)) throw rateLimitedError('gitee', failure)
      throw new RemoteError('cinlan-tasks/gitee-failed', `Gitee answered ${failure.status} for the repository issues request`, {
        operation: 'list-issues', detail: JSON.stringify(failure.body).slice(0, 400),
      })
    }
    const issues = pages.flatMap(response => mapGiteeIssues(response.body))
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, perPage)
    const totalCount = pages.reduce((sum, response) =>
      sum + (Number(response.headers.get('total_count')) || 0), 0)
    return { issues, page, perPage, totalCount, hasMore: page * perPage < totalCount }
  }

  /**
   * Read one issue with its body and comment discussion. GitLab's anonymous
   * notes endpoint answers 401, so an unauthenticated GitLab detail degrades
   * to an empty comment list instead of failing the whole read.
   * @param request - provider, repository, and issue identifier.
   * @param signal - caller cancellation.
   * @returns the issue, its body, and its comments.
   */
  @Remote
  async getIssue(request: TasksIssueRequest, signal: AbortSignal): Promise<TasksIssueDetail> {
    if (request.provider === 'gitlab') return this.getGitlabIssue(request, signal)
    if (request.provider === 'gitee') return this.getGiteeIssue(request, signal)
    return this.getGitHubIssue(request, signal)
  }

  /**
   * Read one GitHub issue and its comments through the gh CLI.
   * @param request - repository and issue number.
   * @param signal - caller cancellation.
   * @returns the issue, its body, and its comments.
   */
  private async getGitHubIssue(request: TasksIssueRequest, signal: AbortSignal): Promise<TasksIssueDetail> {
    if (!REPO_PATTERN.test(request.repo) || request.number.length === 0 || !/^\d+$/.test(request.number)) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'GitHub issue requests need one owner/name pair and a numeric issue number', {
        detail: `${request.repo}#${request.number}`,
      })
    }
    const issue = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}`, '-X', 'GET',
    ], signal)
    if (issue.exitCode !== 0) throw this.failureFromCli('get-issue', issue)
    const comments = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}/comments?per_page=50`, '-X', 'GET',
    ], signal)
    if (comments.exitCode !== 0) throw this.failureFromCli('get-issue-comments', comments)
    const issuePayload = JSON.parse(issue.stdout) as ApiIssue & { created_at?: string }
    return {
      issue: mapGitHubIssue(issuePayload, request.repo),
      body: issuePayload.body ?? '',
      comments: (JSON.parse(comments.stdout) as ApiComment[]).map(mapComment).filter(keepsComment),
      ...(issuePayload.created_at !== undefined ? { createdAt: issuePayload.created_at } : {}),
    }
  }

  /**
   * Read one GitLab issue and its notes; an anonymous notes request degrades to no comments.
   * @param request - project path and issue iid.
   * @param signal - caller cancellation.
   * @returns the issue, its body, and its comments.
   */
  private async getGitlabIssue(request: TasksIssueRequest, signal: AbortSignal): Promise<TasksIssueDetail> {
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    const detail = await this.gitlabRequest(`/projects/${encodeURIComponent(request.repo)}/issues/${request.number}`, token, signal)
    if (!detail.ok) {
      if (isRateLimited(detail)) throw rateLimitedError('gitlab', detail)
      throw new RemoteError('cinlan-tasks/gitlab-failed', `GitLab answered ${detail.status} for the issue request`, {
        operation: 'get-issue', detail: JSON.stringify(detail.body).slice(0, 400),
      })
    }
    const payload = detail.body as ApiGitlabIssue & { description?: string }
    let notes: readonly TasksIssueComment[] = []
    try {
      const response = await this.gitlabRequest(`/projects/${encodeURIComponent(request.repo)}/issues/${request.number}/notes?per_page=50&sort=asc&order_by=created_at`, token, signal)
      if (response.ok && Array.isArray(response.body)) {
        notes = (response.body as ApiComment[]).filter(entry => entry.system !== true).map(mapComment).filter(keepsComment)
      }
    } catch (_notesUnavailable) {
      // Anonymous GitLab notes answer 401; the body still renders without them.
    }
    const mapped = mapGitlabIssues([payload])[0]
    const gitlabCreated = (payload as { created_at?: string }).created_at
    return {
      ...(gitlabCreated !== undefined ? { createdAt: gitlabCreated } : {}),
      issue: mapped ?? {
        number: String(payload.iid ?? ''), title: payload.title ?? '', url: payload.web_url ?? '', state: payload.state === 'closed' ? 'closed' : 'open',
        labels: [], assignees: [], updatedAt: payload.updated_at ?? '', comments: 0,
      },
      body: payload.description ?? '',
      comments: notes,
    }
  }

  /**
   * Read one Gitee issue and its comments.
   * @param request - repository and issue identifier.
   * @param signal - caller cancellation.
   * @returns the issue, its body, and its comments.
   */
  private async getGiteeIssue(request: TasksIssueRequest, signal: AbortSignal): Promise<TasksIssueDetail> {
    if (!REPO_PATTERN.test(request.repo) || request.number.length === 0) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'Gitee issue requests need one owner/name pair and an issue identifier', {
        detail: `${request.repo}#${request.number}`,
      })
    }
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    const detail = await this.giteeRequest(`/repos/${request.repo}/issues/${request.number}`, token, signal)
    if (!detail.ok) {
      if (isRateLimited(detail)) throw rateLimitedError('gitee', detail)
      throw new RemoteError('cinlan-tasks/gitee-failed', `Gitee answered ${detail.status} for the issue request`, {
        operation: 'get-issue', detail: JSON.stringify(detail.body).slice(0, 400),
      })
    }
    const payload = detail.body as ApiGiteeIssue
    const comments = await this.giteeRequest(`/repos/${request.repo}/issues/${request.number}/comments?per_page=50`, token, signal)
    if (!comments.ok) {
      throw new RemoteError('cinlan-tasks/gitee-failed', `Gitee answered ${comments.status} for the issue comments request`, {
        operation: 'get-issue', detail: JSON.stringify(comments.body).slice(0, 400),
      })
    }
    const mapped = mapGiteeIssues([payload])[0]
    const giteeCreated = (payload as { created_at?: string }).created_at
    return {
      ...(giteeCreated !== undefined ? { createdAt: giteeCreated } : {}),
      issue: mapped ?? {
        number: payload.number ?? '', title: payload.title ?? '', url: payload.html_url ?? '', state: payload.state ?? 'open',
        labels: [], assignees: [], updatedAt: payload.updated_at ?? '', comments: payload.comments ?? 0,
      },
      body: (payload as ApiGiteeIssue & { body?: string }).body ?? '',
      comments: (Array.isArray(comments.body) ? comments.body as ApiComment[] : []).map(mapComment).filter(keepsComment),
    }
  }

  /**
   * Create one issue on one repository. The title is required (1–256
   * characters after trimming); the body is optional markdown. Authentication
   * follows each forge's own channel: the gh CLI's account, or the configured
   * REST token; an unauthenticated REST create fails with the API's own
   * refusal.
   * @param request - provider, repository, title, and body.
   * @param signal - caller cancellation.
   * @returns the created issue as the list would report it.
   */
  @Remote
  async createIssue(request: TasksIssueCreateRequest, signal: AbortSignal): Promise<TasksIssue> {
    const title = request.title.trim()
    const body = request.body.trim()
    if (title.length === 0 || title.length > 256 || body.length > 65536) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'an issue title is required (up to 256 characters) and the body may hold 65536', {
        detail: `title ${title.length} chars, body ${body.length} chars`,
      })
    }
    if (request.provider === 'gitlab') return this.createGitlabIssue(request, signal)
    if (request.provider === 'gitee') return this.createGiteeIssue(request, signal)
    return this.createGitHubIssue(request, signal)
  }

  /**
   * Create one GitHub issue through the gh CLI.
   * @param request - repository, title, and body.
   * @param signal - caller cancellation.
   * @returns the created issue.
   */
  private async createGitHubIssue(request: TasksIssueCreateRequest, signal: AbortSignal): Promise<TasksIssue> {
    if (!REPO_PATTERN.test(request.repo)) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'GitHub issue requests need one owner/name pair', {
        detail: request.repo,
      })
    }
    const args: ['api', ...string[]] = request.body.trim().length === 0
      ? ['api', `repos/${request.repo}/issues`, '-X', 'POST', '-f', `title=${request.title.trim()}`]
      : ['api', `repos/${request.repo}/issues`, '-X', 'POST', '-f', `title=${request.title.trim()}`, '-f', `body=${request.body.trim()}`]
    const result = await this.run('', this.config.ghExecutable, args, signal)
    if (result.exitCode !== 0) throw this.failureFromCli('create-issue', result)
    return mapGitHubIssue(JSON.parse(result.stdout) as ApiIssue, request.repo)
  }

  /**
   * Create one GitLab issue; the token is mandatory, so its absence fails loud.
   * @param request - project path, title, and body.
   * @param signal - caller cancellation.
   * @returns the created issue.
   */
  private async createGitlabIssue(request: TasksIssueCreateRequest, signal: AbortSignal): Promise<TasksIssue> {
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    if (token === undefined) {
      throw new RemoteError('cinlan-tasks/gitlab-failed', 'creating a GitLab issue needs a token; set the configured environment variable', {
        operation: 'create-issue', detail: 'unauthenticated create',
      })
    }
    const params = new URLSearchParams({
      title: request.title.trim(),
      ...(request.body.trim().length > 0 ? { description: request.body.trim() } : {}),
    })
    const response = await this.gitlabRequest(`/projects/${encodeURIComponent(request.repo)}/issues?${params.toString()}`, token, signal, { body: '' })
    if (!response.ok) {
      throw new RemoteError('cinlan-tasks/gitlab-failed', `GitLab answered ${response.status} for the issue create`, {
        operation: 'create-issue', detail: JSON.stringify(response.body).slice(0, 400),
      })
    }
    const payload = response.body as ApiGitlabIssue
    const mapped = mapGitlabIssues([payload])[0]
    return mapped ?? {
      number: String(payload.iid ?? ''), title: payload.title ?? '', url: payload.web_url ?? '', state: payload.state === 'closed' ? 'closed' : 'open',
      labels: [], assignees: [], updatedAt: payload.updated_at ?? '', comments: 0,
    }
  }

  /**
   * Create one Gitee issue; the token is mandatory, so its absence fails loud.
   * @param request - repository, title, and body.
   * @param signal - caller cancellation.
   * @returns the created issue.
   */
  private async createGiteeIssue(request: TasksIssueCreateRequest, signal: AbortSignal): Promise<TasksIssue> {
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    if (token === undefined) {
      throw new RemoteError('cinlan-tasks/gitee-failed', 'creating a Gitee issue needs a token; set the configured environment variable', {
        operation: 'create-issue', detail: 'unauthenticated create',
      })
    }
    const [owner, repo] = request.repo.split('/')
    if (owner === undefined || repo === undefined || owner.length === 0 || repo.length === 0) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'Gitee issue requests need one owner/name pair', {
        detail: request.repo,
      })
    }
    const form = new URLSearchParams({ repo, title: request.title.trim() })
    if (request.body.trim().length > 0) form.set('body', request.body.trim())
    const response = await this.giteeRequest(`/repos/${owner}/issues`, token, signal, { body: form.toString() })
    if (!response.ok) {
      throw new RemoteError('cinlan-tasks/gitee-failed', `Gitee answered ${response.status} for the issue create`, {
        operation: 'create-issue', detail: JSON.stringify(response.body).slice(0, 400),
      })
    }
    const payload = response.body as ApiGiteeIssue
    const mapped = mapGiteeIssues([payload])[0]
    return mapped ?? {
      number: payload.number ?? '', title: payload.title ?? '', url: payload.html_url ?? '', state: payload.state ?? 'open',
      labels: [], assignees: [], updatedAt: payload.updated_at ?? '', comments: 0,
    }
  }

  /**
   * Edit one issue's title, body, or state. Absent fields stay unchanged, and
   * each forge receives only the fields the caller supplied.
   * @param request - provider, repository, issue, and the fields to change.
   * @param signal - caller cancellation.
   * @returns the issue as the forge reports it after the edit.
   */
  @Remote
  async updateIssue(request: TasksIssueUpdateRequest, signal: AbortSignal): Promise<TasksIssue> {
    const title = request.title?.trim()
    if (title !== undefined && (title.length === 0 || title.length > 256)) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'an issue title must hold 1 to 256 characters', {
        detail: `title ${title.length} chars`,
      })
    }
    if (request.provider === 'gitlab') return this.updateGitlabIssue(request, title, signal)
    if (request.provider === 'gitee') return this.updateGiteeIssue(request, title, signal)
    return this.updateGitHubIssue(request, title, signal)
  }

  /**
   * Edit one GitHub issue through the gh CLI.
   * @param request - repository, issue, and the fields to change.
   * @param title - trimmed title, or undefined to keep it.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async updateGitHubIssue(request: TasksIssueUpdateRequest, title: string | undefined, signal: AbortSignal): Promise<TasksIssue> {
    const args: string[] = ['api', `repos/${request.repo}/issues/${request.number}`, '-X', 'PATCH']
    if (title !== undefined) args.push('-f', `title=${title}`)
    if (request.body !== undefined) args.push('-f', `body=${request.body}`)
    if (request.state !== undefined) args.push('-f', `state=${request.state}`)
    if (args.length === 4) throw new RemoteError('cinlan-tasks/invalid-request', 'an edit needs at least one field', { detail: 'no fields' })
    const result = await this.run('', this.config.ghExecutable, args as ['api', ...string[]], signal)
    if (result.exitCode !== 0) throw this.failureFromCli('update-issue', result)
    return mapGitHubIssue(JSON.parse(result.stdout) as ApiIssue, request.repo)
  }

  /**
   * Edit one GitLab issue.
   * @param request - project, issue, and the fields to change.
   * @param title - trimmed title, or undefined to keep it.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async updateGitlabIssue(request: TasksIssueUpdateRequest, title: string | undefined, signal: AbortSignal): Promise<TasksIssue> {
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    if (token === undefined) throw this.restWriteNeedsToken('gitlab')
    const params = new URLSearchParams()
    if (title !== undefined) params.set('title', title)
    if (request.body !== undefined) params.set('description', request.body)
    if (request.state !== undefined) params.set('state_event', request.state === 'closed' ? 'close' : 'reopen')
    const response = await this.gitlabRequest(
      `/projects/${encodeURIComponent(request.repo)}/issues/${request.number}?${params.toString()}`,
      token, signal, { method: 'PUT', body: '' },
    )
    if (!response.ok) throw this.restWriteFailed('gitlab', 'update-issue', response)
    return mapGitlabIssues([response.body as ApiGitlabIssue])[0] ?? this.emptyIssue(request)
  }

  /**
   * Edit one Gitee issue.
   * @param request - repository, issue, and the fields to change.
   * @param title - trimmed title, or undefined to keep it.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async updateGiteeIssue(request: TasksIssueUpdateRequest, title: string | undefined, signal: AbortSignal): Promise<TasksIssue> {
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    if (token === undefined) throw this.restWriteNeedsToken('gitee')
    const form = new URLSearchParams()
    if (title !== undefined) form.set('title', title)
    if (request.body !== undefined) form.set('body', request.body)
    if (request.state !== undefined) form.set('state', request.state)
    const response = await this.giteeRequest(
      `/repos/${request.repo}/issues/${request.number}`, token, signal,
      { method: 'PATCH', body: form.toString() },
    )
    if (!response.ok) throw this.restWriteFailed('gitee', 'update-issue', response)
    return mapGiteeIssues([response.body as ApiGiteeIssue])[0] ?? this.emptyIssue(request)
  }

  /**
   * Replace one issue's assignees.
   * @param request - provider, repository, issue, and the complete assignee set.
   * @param signal - caller cancellation.
   * @returns the issue as the forge reports it after the change.
   */
  @Remote
  async setIssueAssignees(request: TasksIssueFieldsRequest, signal: AbortSignal): Promise<TasksIssue> {
    const values = [...new Set(request.values.map(value => value.trim()).filter(value => value.length > 0))]
    if (request.provider === 'gitlab') return this.setGitlabAssignees(request, values, signal)
    if (request.provider === 'gitee') return this.setGiteeAssignees(request, values, signal)
    return this.setGitHubAssignees(request, values, signal)
  }

  /**
   * Replace one GitHub issue's assignees by adding and removing the difference.
   * @param request - repository and issue.
   * @param values - the complete assignee set.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async setGitHubAssignees(request: TasksIssueFieldsRequest, values: readonly string[], signal: AbortSignal): Promise<TasksIssue> {
    const current = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}`, '-X', 'GET', '--jq', '.assignees[].login',
    ], signal)
    if (current.exitCode !== 0) throw this.failureFromCli('read-assignees', current)
    const before = current.stdout.split('\n').map(line => line.trim()).filter(line => line.length > 0)
    const added = values.filter(value => !before.includes(value))
    const removed = before.filter(value => !values.includes(value))
    for (const [method, group] of [['POST', added], ['DELETE', removed]] as const) {
      if (group.length === 0) continue
      const result = await this.run('', this.config.ghExecutable, [
        'api', `repos/${request.repo}/issues/${request.number}/assignees`, '-X', method,
        ...group.flatMap(value => ['-f', `assignees[]=${value}`]),
      ], signal)
      if (result.exitCode !== 0) throw this.failureFromCli('set-assignees', result)
    }
    const readBack = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}`, '-X', 'GET',
    ], signal)
    if (readBack.exitCode !== 0) throw this.failureFromCli('read-issue', readBack)
    return mapGitHubIssue(JSON.parse(readBack.stdout) as ApiIssue, request.repo)
  }

  /**
   * Replace one GitLab issue's assignees, resolving each login to its account id.
   * @param request - project and issue.
   * @param values - the complete assignee set of usernames.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async setGitlabAssignees(request: TasksIssueFieldsRequest, values: readonly string[], signal: AbortSignal): Promise<TasksIssue> {
    const token = readGitlabToken(this.config.gitlabTokenEnv.get())
    if (token === undefined) throw this.restWriteNeedsToken('gitlab')
    const ids: string[] = []
    for (const username of values) {
      const lookup = await this.gitlabRequest(`/users?username=${encodeURIComponent(username)}`, token, signal)
      const first = Array.isArray(lookup.body) ? (lookup.body as { id?: number }[])[0] : undefined
      if (first?.id === undefined) {
        throw new RemoteError('cinlan-tasks/gitlab-failed', `GitLab has no account named ${username}`, {
          operation: 'set-assignees', detail: username,
        })
      }
      ids.push(String(first.id))
    }
    const params = new URLSearchParams()
    if (ids.length === 0) params.set('assignee_ids', '')
    for (const id of ids) params.append('assignee_ids[]', id)
    const response = await this.gitlabRequest(
      `/projects/${encodeURIComponent(request.repo)}/issues/${request.number}?${params.toString()}`,
      token, signal, { method: 'PUT', body: '' },
    )
    if (!response.ok) throw this.restWriteFailed('gitlab', 'set-assignees', response)
    return mapGitlabIssues([response.body as ApiGitlabIssue])[0] ?? this.emptyIssue(request)
  }

  /**
   * Replace one Gitee issue's assignee; Gitee accepts a single login.
   * @param request - repository and issue.
   * @param values - the complete assignee set.
   * @param signal - caller cancellation.
   * @returns the edited issue.
   */
  private async setGiteeAssignees(request: TasksIssueFieldsRequest, values: readonly string[], signal: AbortSignal): Promise<TasksIssue> {
    const token = readGiteeToken(this.config.giteeTokenEnv.get())
    if (token === undefined) throw this.restWriteNeedsToken('gitee')
    const form = new URLSearchParams({ assignee: values[0] ?? '' })
    const response = await this.giteeRequest(
      `/repos/${request.repo}/issues/${request.number}`, token, signal,
      { method: 'PATCH', body: form.toString() },
    )
    if (!response.ok) throw this.restWriteFailed('gitee', 'set-assignees', response)
    return mapGiteeIssues([response.body as ApiGiteeIssue])[0] ?? this.emptyIssue(request)
  }

  /**
   * Replace one issue's labels.
   * @param request - provider, repository, issue, and the complete label set.
   * @param signal - caller cancellation.
   * @returns the issue as the forge reports it after the change.
   */
  @Remote
  async setIssueLabels(request: TasksIssueFieldsRequest, signal: AbortSignal): Promise<TasksIssue> {
    const values = [...new Set(request.values.map(value => value.trim()).filter(value => value.length > 0))]
    if (request.provider === 'gitlab') {
      const token = readGitlabToken(this.config.gitlabTokenEnv.get())
      if (token === undefined) throw this.restWriteNeedsToken('gitlab')
      const params = new URLSearchParams({ labels: values.join(',') })
      const response = await this.gitlabRequest(
        `/projects/${encodeURIComponent(request.repo)}/issues/${request.number}?${params.toString()}`,
        token, signal, { method: 'PUT', body: '' },
      )
      if (!response.ok) throw this.restWriteFailed('gitlab', 'set-labels', response)
      return mapGitlabIssues([response.body as ApiGitlabIssue])[0] ?? this.emptyIssue(request)
    }
    if (request.provider === 'gitee') {
      const token = readGiteeToken(this.config.giteeTokenEnv.get())
      if (token === undefined) throw this.restWriteNeedsToken('gitee')
      const response = await this.giteeRequest(
        `/repos/${request.repo}/issues/${request.number}/labels`, token, signal,
        { method: 'PUT', body: new URLSearchParams({ labels: values.join(',') }).toString() },
      )
      if (!response.ok) throw this.restWriteFailed('gitee', 'set-labels', response)
      const readBack = await this.giteeRequest(`/repos/${request.repo}/issues/${request.number}`, token, signal)
      return mapGiteeIssues([readBack.body as ApiGiteeIssue])[0] ?? this.emptyIssue(request)
    }
    const result = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}/labels`, '-X', 'PUT',
      ...values.flatMap(value => ['-f', `labels[]=${value}`]),
    ], signal)
    if (result.exitCode !== 0) throw this.failureFromCli('set-labels', result)
    const readBack = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}`, '-X', 'GET',
    ], signal)
    if (readBack.exitCode !== 0) throw this.failureFromCli('read-issue', readBack)
    return mapGitHubIssue(JSON.parse(readBack.stdout) as ApiIssue, request.repo)
  }

  /**
   * Add one comment to an issue.
   * @param request - provider, repository, issue, and comment body.
   * @param signal - caller cancellation.
   * @returns the created comment.
   */
  @Remote
  async addIssueComment(request: TasksIssueCommentRequest, signal: AbortSignal): Promise<TasksIssueComment> {
    const body = request.body.trim()
    if (body.length === 0 || body.length > 65536) {
      throw new RemoteError('cinlan-tasks/invalid-request', 'a comment needs a body of up to 65536 characters', {
        detail: `body ${body.length} chars`,
      })
    }
    if (request.provider === 'gitlab') {
      const token = readGitlabToken(this.config.gitlabTokenEnv.get())
      if (token === undefined) throw this.restWriteNeedsToken('gitlab')
      const response = await this.gitlabRequest(
        `/projects/${encodeURIComponent(request.repo)}/issues/${request.number}/notes`,
        token, signal, { body: new URLSearchParams({ body }).toString() },
      )
      if (!response.ok) throw this.restWriteFailed('gitlab', 'add-comment', response)
      return mapComment(response.body as ApiComment)
    }
    if (request.provider === 'gitee') {
      const token = readGiteeToken(this.config.giteeTokenEnv.get())
      if (token === undefined) throw this.restWriteNeedsToken('gitee')
      const response = await this.giteeRequest(
        `/repos/${request.repo}/issues/${request.number}/comments`, token, signal,
        { body: new URLSearchParams({ body }).toString() },
      )
      if (!response.ok) throw this.restWriteFailed('gitee', 'add-comment', response)
      return mapComment(response.body as ApiComment)
    }
    const result = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}/comments`, '-X', 'POST', '-f', `body=${body}`,
    ], signal)
    if (result.exitCode !== 0) throw this.failureFromCli('add-comment', result)
    return mapComment(JSON.parse(result.stdout) as ApiComment)
  }

  /**
   * Read the values one repository offers for its issue fields.
   * @param request - provider and repository.
   * @param signal - caller cancellation.
   * @returns assignable accounts and repository labels.
   */
  @Remote
  async listIssueChoices(request: { readonly provider: 'github' | 'gitlab' | 'gitee'; readonly repo: string }, signal: AbortSignal): Promise<TasksIssueChoices> {
    if (request.provider === 'gitlab') {
      const token = readGitlabToken(this.config.gitlabTokenEnv.get())
      const project = encodeURIComponent(request.repo)
      const [labels, members] = await Promise.all([
        this.gitlabRequest(`/projects/${project}/labels?per_page=100`, token, signal),
        this.gitlabRequest(`/projects/${project}/members/all?per_page=100`, token, signal),
      ])
      return {
        labels: toChoices(labels, entry => ({ value: entry.name, label: entry.name })),
        assignees: toChoices(members, entry => ({ value: entry.username, label: entry.name ?? entry.username })),
      }
    }
    if (request.provider === 'gitee') {
      const token = readGiteeToken(this.config.giteeTokenEnv.get())
      const [labels, collaborators] = await Promise.all([
        this.giteeRequest(`/repos/${request.repo}/labels?per_page=100`, token, signal),
        this.giteeRequest(`/repos/${request.repo}/collaborators?per_page=100`, token, signal),
      ])
      return {
        labels: toChoices(labels, entry => ({ value: entry.name, label: entry.name })),
        assignees: toChoices(collaborators, entry => ({ value: entry.login, label: entry.name ?? entry.login })),
      }
    }
    const [labels, assignees] = await Promise.all([
      this.run('', this.config.ghExecutable, ['api', `repos/${request.repo}/labels?per_page=100`, '-X', 'GET'], signal),
      this.run('', this.config.ghExecutable, ['api', `repos/${request.repo}/assignees?per_page=100`, '-X', 'GET'], signal),
    ])
    const readList = (result: CommandResult): readonly Record<string, string>[] => {
      if (result.exitCode !== 0) return []
      const parsed = JSON.parse(result.stdout) as Record<string, string>[]
      return Array.isArray(parsed) ? parsed : []
    }
    return {
      labels: readList(labels).flatMap(entry => typeof entry.name === 'string' ? [{ value: entry.name, label: entry.name }] : []),
      assignees: readList(assignees).flatMap(entry => typeof entry.login === 'string' ? [{ value: entry.login, label: entry.login }] : []),
    }
  }

  /**
   * Read one issue's timeline of changes. A forge whose endpoint is unavailable
   * yields an empty list rather than failing the whole detail read.
   * @param request - provider, repository, and issue.
   * @param signal - caller cancellation.
   * @returns the changes in the order the forge reports them.
   */
  @Remote
  async listIssueActivity(request: TasksIssueRequest, signal: AbortSignal): Promise<readonly TasksActivityEntry[]> {
    if (request.provider === 'gitlab') {
      const token = readGitlabToken(this.config.gitlabTokenEnv.get())
      const project = encodeURIComponent(request.repo)
      const base = `/projects/${project}/issues/${request.number}`
      const [states, labels] = await Promise.all([
        this.gitlabRequest(`${base}/resource_state_events`, token, signal),
        this.gitlabRequest(`${base}/resource_label_events`, token, signal),
      ])
      return [
        ...toActivity(states, entry => ({
          kind: entry.state === 'closed' ? 'closed' : 'reopened',
          ...(entry.user?.username !== undefined ? { actor: entry.user.username } : {}),
          ...(entry.user?.avatar_url !== undefined ? { actorAvatar: entry.user.avatar_url } : {}),
          at: entry.created_at ?? '',
        })),
        ...toActivity(labels, entry => ({
          kind: entry.action === 'remove' ? 'unlabeled' : 'labeled',
          ...(entry.user?.username !== undefined ? { actor: entry.user.username } : {}),
          ...(entry.user?.avatar_url !== undefined ? { actorAvatar: entry.user.avatar_url } : {}),
          ...(entry.label?.name !== undefined ? { value: entry.label.name } : {}),
          at: entry.created_at ?? '',
        })),
      ].sort((left, right) => left.at.localeCompare(right.at))
    }
    if (request.provider === 'gitee') {
      const token = readGiteeToken(this.config.giteeTokenEnv.get())
      const response = await this.giteeRequest(`/repos/${request.repo}/issues/${request.number}/operate_logs`, token, signal)
      return toActivity(response, entry => ({
        kind: giteeActivityKind(entry.action ?? entry.action_name ?? ''),
        ...(entry.user?.login !== undefined ? { actor: entry.user.login } : {}),
        ...(entry.user?.avatar_url !== undefined ? { actorAvatar: entry.user.avatar_url } : {}),
        ...(entry.content !== undefined ? { value: entry.content } : {}),
        at: entry.created_at ?? entry.operate_at ?? '',
      }))
    }
    const result = await this.run('', this.config.ghExecutable, [
      'api', `repos/${request.repo}/issues/${request.number}/timeline?per_page=100`, '-X', 'GET',
    ], signal)
    if (result.exitCode !== 0) return []
    const parsed = JSON.parse(result.stdout) as GitHubTimelineEntry[]
    return Array.isArray(parsed)
      ? parsed.flatMap((entry): TasksActivityEntry[] => {
        const kind = githubActivityKind(entry.event)
        if (kind === undefined) return []
        const actor = entry.actor?.login ?? entry.user?.login
        const avatar = entry.actor?.avatar_url ?? entry.user?.avatar_url
        const value = entry.label?.name ?? entry.assignee?.login ?? entry.rename?.to ?? undefined
        return [{
          kind,
          ...(actor !== undefined ? { actor } : {}),
          ...(avatar !== undefined ? { actorAvatar: avatar } : {}),
          ...(value !== undefined ? { value } : {}),
          at: entry.created_at ?? '',
        }]
      })
      : []
  }

  /** The refusal one REST write gets when its forge has no token configured. */
  private restWriteNeedsToken(provider: 'gitlab' | 'gitee'): RemoteError {
    const env = provider === 'gitlab' ? this.config.gitlabTokenEnv.get() : this.config.giteeTokenEnv.get()
    return new RemoteError(`cinlan-tasks/${provider}-failed`, `editing a ${provider} issue needs a token; set ${env}`, {
      operation: 'write', detail: 'unauthenticated write',
    })
  }

  /** The failure one REST write reports from a non-ok response. */
  private restWriteFailed(provider: 'gitlab' | 'gitee', operation: string, response: RestResponse): RemoteError {
    if (isRateLimited(response)) return rateLimitedError(provider, response)
    return new RemoteError(`cinlan-tasks/${provider}-failed`, `${provider} answered ${response.status} for ${operation}`, {
      operation, detail: JSON.stringify(response.body ?? '').slice(0, 400),
    })
  }

  /** A placeholder issue for a write whose response carried no issue body. */
  private emptyIssue(request: { readonly repo: string; readonly number: string }): TasksIssue {
    return {
      number: request.number, title: '', url: '', state: 'open', repo: request.repo,
      labels: [], assignees: [], updatedAt: '', comments: 0,
    }
  }

  /** Cached authenticated login, probed lazily on the first `@me` substitution. */
  private loginCache: string | undefined

  /** Replace participant `@me` tokens with the authenticated login; anything else passes through. */
  private async substituteMe(query: string, signal: AbortSignal): Promise<string> {
    if (!/@me\b/.test(query)) return query
    const login = await this.probeLogin(signal)
    if (login === undefined) return query
    return query.replace(/(assignee|author|review-requested|reviewed-by):@me\b/gi, `$1:${login}`)
  }

  /** Resolve the authenticated account login once per service lifetime. */
  private async probeLogin(signal: AbortSignal): Promise<string | undefined> {
    if (this.loginCache !== undefined) return this.loginCache
    try {
      const result = await this.run('', this.config.ghExecutable, ['api', 'user', '--jq', '.login'], signal)
      const login = result.exitCode === 0 ? result.stdout.trim() : ''
      if (login.length > 0) {
        this.loginCache = login
        return login
      }
    } catch {
      // Unauthenticated or offline: degrade to the literal query unchanged.
    }
    return undefined
  }

  /** Run one bounded command through the subprocess seam, resolving the executable first. */
  private async run(
    cwd: string,
    executable: string,
    args: readonly [string, ...string[]],
    signal: AbortSignal | undefined,
  ): Promise<CommandResult> {
    const bounded = boundedSignal(signal, this.config.timeoutMs)

    const resolved = await this.ctx.subprocess.resolveExecutable(executable, undefined, bounded)
    const handle: SubprocessHandle = this.ctx.subprocess.spawn({
      argv: [resolved, ...args],
      cwd: cwd.length > 0 ? cwd : process.cwd(),
      stdio: {
        stdin: 'ignore',
        stdout: { maxBytes: this.config.maxOutputBytes, spill: { maxBytes: this.config.maxOutputBytes } },
        stderr: { maxBytes: this.config.maxOutputBytes },
      },
      graceMs: this.config.graceMs,
      signal: bounded,
    })
    const [done, treeExit] = await Promise.allSettled([
      handle.done,
      Promise.resolve().then(() => handle.waitForExit()),
    ])
    signal?.throwIfAborted()
    const failures: unknown[] = []
    if (done.status === 'rejected') failures.push(done.reason)
    if (treeExit.status === 'rejected') failures.push(treeExit.reason)
    else if (!treeExit.value) failures.push(new Error('subprocess tree exit was not observed'))
    if (failures.length > 0) {
      throw failures.length === 1 ? failures[0] : new AggregateError(failures, 'subprocess cleanup failed')
    }
    if (done.status !== 'fulfilled') throw done.reason
    const stdout = readCollected(handle.collected.stdout)
    const stderr = readCollected(handle.collected.stderr)
    return {
      stdout: stdout.text,
      stderr: stderr.text,
      stdoutTruncated: stdout.truncated,
      stderrTruncated: stderr.truncated,
      exitCode: done.value.exitCode,
    }
  }

  /** Convert an infrastructure failure into the namespace's error vocabulary. */
  private commandFailure(operation: string, failure: unknown): RemoteError {
    const detail = failure instanceof Error ? failure.message : String(failure)
    if (/not found|no such file|resolveExecutable|ENOENT/i.test(detail)) {
      return new RemoteError('cinlan-tasks/cli-missing', `the gh CLI is not available on the Host: ${detail}`, {
        executable: this.config.ghExecutable,
      }, { cause: failure instanceof Error ? failure : undefined })
    }
    return new RemoteError('cinlan-tasks/command-failed', `gh ${operation} failed: ${detail}`, {
      operation, detail,
    }, { cause: failure instanceof Error ? failure : undefined })
  }

  /** Convert a non-zero CLI exit into the namespace's error vocabulary. */
  private failureFromCli(operation: string, result: CommandResult): RemoteError {
    const detail = result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode ?? 'unknown'}`
    return new RemoteError('cinlan-tasks/command-failed', `gh ${operation} failed: ${detail}`, {
      operation, detail,
    })
  }
}

export default CinlanTasks
