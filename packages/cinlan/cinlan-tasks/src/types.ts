/**
 * Wire types of the `cinlanTasks` Remote namespace: task-source authentication,
 * per-workspace forge detection, and bounded issue pages. Everything here is
 * JSON-serializable by construction; branded host identities travel as plain
 * strings.
 * @module @cinlan/clh-cinlan-tasks/src/types
 */

import type {} from '@cinlan/clh-typert-protocol'

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The gh executable could not be resolved on the Host. */
    'cinlan-tasks/cli-missing': { readonly executable: string }
    /** gh ran but the request failed; `detail` carries the CLI's own stderr. */
    'cinlan-tasks/command-failed': { readonly operation: string; readonly detail: string }
    /** The repository argument was not one `owner/name` pair. */
    'cinlan-tasks/invalid-request': { readonly detail: string }
    /** A GitLab API request failed; `detail` carries the HTTP or transport failure. */
    'cinlan-tasks/gitlab-failed': { readonly operation: string; readonly detail: string }
    /** A Gitee API request failed; `detail` carries the HTTP or transport failure. */
    'cinlan-tasks/gitee-failed': { readonly operation: string; readonly detail: string }
    /** The forge refused the anonymous request rate; a token raises the quota. */
    'cinlan-tasks/rate-limited': { readonly provider: string; readonly detail: string }
  }
}

/** Authentication and installation facts of the Host's gh CLI. */
/** One repository's local directory, for opening Sessions from its issues. */
export interface TasksRepoPath {
  /** The repository as `owner/name`. */
  readonly repo: string
  /** Absolute path of its local clone on the Host. */
  readonly path: string
}

/** The gh CLI's installation and github.com authentication facts. */
export interface TasksAuthStatus {
  /** Whether the gh executable resolved at all. */
  readonly cliInstalled: boolean
  /** Whether gh reports at least one authenticated github.com account. */
  readonly authenticated: boolean
  /** The active github.com account login, when authenticated. */
  readonly account?: string
  /** The CLI's own version line, when installed. */
  readonly cliVersion?: string
  /** Token scopes the active github.com account's credential grants, as gh reports them. */
  readonly scopes?: readonly string[]
}

/** Why one workspace does or does not offer a task source. */
export type TasksSourceState = 'ready' | 'no-remote' | 'not-github' | 'unreadable'

/** One registered workspace's GitHub issue source. */
export interface TasksSource {
  /** The workspace registry's stable id, carried as a plain string on the wire. */
  readonly workspaceId: string
  /** Display title of the workspace. */
  readonly title: string
  /** Canonical workspace directory path on the Host. */
  readonly path: string
  /** The forge family. */
  readonly provider: 'github' | 'gitlab' | 'gitee'
  /** `owner/name` when the origin remote parses as a GitHub repository. */
  readonly repo?: string
  readonly state: TasksSourceState
}

/** One issue of a task source repository, already filtered free of pull requests. */
export interface TasksIssue {
  /** The issue's display identifier: numeric on GitHub and GitLab, alphanumeric on Gitee. */
  readonly number: string
  readonly title: string
  /** Browser-openable issue URL. */
  readonly url: string
  readonly state: string
  /** Author login, when the API payload carries one. */
  readonly author?: string
  /** Author avatar URL, when the API payload carries one. */
  readonly authorAvatar?: string
  /** `owner/name` of the repository the issue belongs to, when the payload carries one. */
  readonly repo?: string
  readonly labels: readonly string[]
  readonly assignees: readonly string[]
  /** Assignee avatar URLs, parallel to assignees, when every entry carries one. */
  readonly assigneeAvatars?: readonly string[]
  /** ISO-8601 update instant from the API payload. */
  readonly updatedAt: string
  readonly comments: number
}

/** Reachability and authentication facts of one REST forge (GitLab, Gitee). */
export interface TasksRestStatus {
  /** Whether the API host answered an unauthenticated probe at all. */
  readonly reachable: boolean
  /** Whether a token resolved and the account endpoint answered with a login. */
  readonly authenticated: boolean
  /** The authenticated account's username, when authenticated. */
  readonly account?: string
  /** The API base URL's host, for display. */
  readonly host: string
}

/** Reachability and token facts of the configured GitLab API. */
export type TasksGitlabStatus = TasksRestStatus

/** Reachability and token facts of the configured Gitee API. */
export type TasksGiteeStatus = TasksRestStatus

/** One comment of an issue's discussion. */
export interface TasksIssueComment {
  /** Comment author login, when the payload carries one. */
  readonly author?: string
  /** Comment author avatar URL, when the payload carries one. */
  readonly authorAvatar?: string
  /** The comment's markdown body, verbatim. */
  readonly body: string
  /** ISO-8601 creation instant from the API payload. */
  readonly createdAt: string
}

/** One issue with its body and comment discussion. */
export interface TasksIssueDetail {
  readonly issue: TasksIssue
  /** The issue's markdown body, verbatim; empty when the payload carries none. */
  readonly body: string
  readonly comments: readonly TasksIssueComment[]
  /** ISO-8601 creation instant, when the payload carries one. */
  readonly createdAt?: string
}

/** One selectable value of an issue field. */
export interface TasksChoice {
  /** Value sent back when the choice is applied. */
  readonly value: string
  /** Display text. */
  readonly label: string
}

/** The values one repository offers for its issue fields. */
export interface TasksIssueChoices {
  /** Assignable accounts. */
  readonly assignees: readonly TasksChoice[]
  /** Labels defined on the repository. */
  readonly labels: readonly TasksChoice[]
}

/** One change an issue's timeline reports. */
export interface TasksActivityEntry {
  /**
   * Machine kind: `assigned`, `unassigned`, `labeled`, `unlabeled`, `closed`, `reopened`,
   * `mentioned`, `referenced`, `renamed`, `commented`, or `other`.
   */
  readonly kind: string
  /** Actor login, when known. */
  readonly actor?: string
  /** Actor avatar URL, when known. */
  readonly actorAvatar?: string
  /** Value the change carries, such as the assignee or label name. */
  readonly value?: string
  /** ISO-8601 instant of the change. */
  readonly at: string
}

/** One issue's edit: absent fields stay unchanged. */
export interface TasksIssueUpdateRequest {
  readonly provider: 'github' | 'gitlab' | 'gitee'
  readonly repo: string
  readonly number: string
  /** Replacement title; absent keeps the current one. */
  readonly title?: string
  /** Replacement markdown body; absent keeps the current one. */
  readonly body?: string
  /** Replacement state; absent keeps the current one. */
  readonly state?: 'open' | 'closed'
}

/** One issue field assignment. */
export interface TasksIssueFieldsRequest {
  readonly provider: 'github' | 'gitlab' | 'gitee'
  readonly repo: string
  readonly number: string
  /** Complete replacement set of assignee logins, or of label names. */
  readonly values: readonly string[]
}

/** One issue comment to add. */
export interface TasksIssueCommentRequest {
  readonly provider: 'github' | 'gitlab' | 'gitee'
  readonly repo: string
  readonly number: string
  /** The comment's markdown body. */
  readonly body: string
}

/** One new issue's coordinates and content. */
export interface TasksIssueCreateRequest {
  /** The forge whose API creates the issue. */
  readonly provider: 'github' | 'gitlab' | 'gitee'
  /** Repository coordinate: `owner/name`, a GitLab project path, or a Gitee `owner/repo`. */
  readonly repo: string
  /** The new issue's title; one to 256 characters after trimming. */
  readonly title: string
  /** The new issue's markdown body; empty carries none. */
  readonly body: string
}

/** One issue's coordinates on one forge. */
export interface TasksIssueRequest {
  /** The forge whose API answers the request. */
  readonly provider: 'github' | 'gitlab' | 'gitee'
  /** Repository coordinate: `owner/name`, a GitLab project path, or a Gitee `owner/repo`. */
  readonly repo: string
  /** The issue's display identifier as the list reported it. */
  readonly number: string
}

/** One GitLab merge request of a project, as the project's list reports it. */
export interface TasksMergeRequest {
  /** The project-scoped identifier, as `!N` displays it. */
  readonly number: string
  readonly title: string
  /** Browser-openable merge request URL. */
  readonly url: string
  /** `opened`, `closed`, `locked`, or `merged` as the API reports it. */
  readonly state: string
  /** Author username, when the payload carries one. */
  readonly author?: string
  /** Source and target branch names. */
  readonly sourceBranch: string
  readonly targetBranch: string
  /** `group/project` of the project, when the payload carries it. */
  readonly repo?: string
  /** ISO-8601 update instant from the API payload. */
  readonly updatedAt: string
}

/** A bounded request for one page of GitLab project merge requests. */
export interface TasksMergeRequestsRequest {
  /** `group/project` project paths; at least one, at most `maxRepos`. */
  readonly repos: readonly string[]
  /** The state filter; defaults to open merge requests. */
  readonly state?: 'opened' | 'closed' | 'all'
  /** One-based page index; defaults to 1. */
  readonly page?: number
}

/** One page of merge requests across the requested projects. */
export interface TasksMergeRequestPage {
  readonly items: readonly TasksMergeRequest[]
  readonly page: number
  readonly perPage: number
  /** Server-reported total across the requested projects. */
  readonly totalCount: number
  /** Whether another page is worth requesting. */
  readonly hasMore: boolean
}

/** A bounded request for one page of the open issues assigned to the authenticated account, across every repository. */
export interface TasksAssignedRequest {
  /** GitHub or GitLab; Gitee has no cross-repository view. */
  readonly provider: 'github' | 'gitlab'
  /** One-based page index; defaults to 1. */
  readonly page?: number
}

/** A bounded request for one page of issues across one or more repositories. */
export interface TasksIssuesRequest {
  /** The forge whose API answers the request. */
  readonly provider: 'github' | 'gitlab' | 'gitee'
  /** `owner/name` repository coordinates; at least one, at most `maxRepos`. */
  readonly repos: readonly string[]
  /**
   * GitHub search query text (qualifiers and free text), evaluated inside the
   * requested repositories. `repo:` qualifiers are stripped Host-side so one
   * request can never escape its pinned repositories; `@me` resolves to the
   * authenticated account. Defaults to `is:issue is:open`.
   */
  readonly query?: string
  /** One-based page index; defaults to 1. */
  readonly page?: number
}

/** One page of issues, backed by the search API's own pagination metadata. */
export interface TasksIssuePage {
  readonly issues: readonly TasksIssue[]
  readonly page: number
  readonly perPage: number
  /** Server-reported total hits of the query inside the repository. */
  readonly totalCount: number
  /** Whether another page is worth requesting. */
  readonly hasMore: boolean
}
/** The request coordinates of one issue's Session link. */
export interface TasksIssueLinkRequest {
  /** The forge that hosts the issue. */
  readonly provider: 'github' | 'gitlab' | 'gitee'
  /** Repository coordinate: `owner/name`, a GitLab project path, or a Gitee `owner/repo`. */
  readonly repo: string
  /** The issue's display identifier as the list reported it. */
  readonly number: string
}

/** A link to record: the issue and the Session that works on it. */
export interface TasksIssueLinkWrite extends TasksIssueLinkRequest {
  /** The Session the issue's work continues in. */
  readonly sessionId: string
  /** The issue's title at link time, for display without another forge request. */
  readonly title: string
}

/** One recorded issue-to-session link. */
export interface TasksIssueLink extends TasksIssueLinkRequest {
  /** The Session the issue's work continues in. */
  readonly sessionId: string
  /** The issue's title at link time. */
  readonly title: string
  /** ISO-8601 instant of the last link. */
  readonly linkedAt: string
}

/** A bounded read of the links of the listed issues. */
export interface TasksIssueLinksRequest {
  /** Issues to look up; at least one, at most 500. */
  readonly issues: readonly TasksIssueLinkRequest[]
}
