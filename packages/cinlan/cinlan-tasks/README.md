---
description: "Host-side task-source service: GitHub issue browsing for the registered workspaces through the gh CLI, exposed to the browser as the cinlanTasks Remote namespace."
kind: "package-reference"
---
# @cinlan/clh-cinlan-tasks
## Summary
Use this package to manage task issues for the projects a Session workspace contains, on GitHub through the gh CLI and on GitLab and Gitee through their REST APIs. It reports each forge's authentication facts, detects a workspace's repositories on all three by reading git remotes locally, returns paged issue lists under one raw query pinned to the selected repositories, and reads and writes single issues: bodies, comment discussions, timelines, assignees, labels, state, and comments.
## Table of Contents
- [Use this package](#use-this-package)
- [Detect sources](#detect-sources)
- [Read issues](#read-issues)
- [Issue-to-session links](#issue-session-links)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)
-----
<a id="use-this-package"></a>
## Use this package
Mount the package beside the workspace registry and a subprocess provider; it reads `gh` and `git` through that seam and never through a shell. The service is the Host owner of the `cinlanTasks` Remote namespace, so a browser half calls `remote.cinlanTasks.authStatus()`, `remote.cinlanTasks.listSources()`, and `remote.cinlanTasks.listIssues({ repo, page, query })`.
| Method | Returns | Purpose |
|---|---|---|
| `authStatus()` | `TasksAuthStatus { cliInstalled, authenticated, account?, cliVersion? }` | Whether gh resolved at all, and whether it holds a github.com account |
| `listSources()` | `readonly TasksSource[]` | Every registered workspace's GitHub repositories, detected locally |
| `authStatusGitlab()` | `TasksGitlabStatus { reachable, authenticated, account?, host }` | Whether the configured GitLab API answers, and whether a token resolved |
| `authStatusGitee()` | `TasksGiteeStatus { reachable, authenticated, account?, host }` | Whether the configured Gitee API answers, and whether a token resolved |
| `getIssue({ provider, repo, number })` | `TasksIssueDetail { issue, body, comments }` | One issue with its markdown body and comment discussion |
| `createIssue({ provider, repo, title, body })` | `TasksIssue` | Create one issue; the title is required (1–256 characters) and authentication follows the forge's own channel |
| `updateIssue({ provider, repo, number, … })` | `TasksIssue` | Edit one issue's title, body, or state; absent fields stay unchanged |
| `setIssueAssignees({ provider, repo, number, values })` | `TasksIssue` | Replace the complete assignee set (GitLab resolves logins to ids; Gitee takes one) |
| `setIssueLabels({ provider, repo, number, values })` | `TasksIssue` | Replace the complete label set |
| `addIssueComment({ provider, repo, number, body })` | `TasksIssueComment` | Add one comment |
| `listIssueChoices({ provider, repo })` | `TasksIssueChoices { assignees, labels }` | The repository's assignable accounts and labels |
| `listIssueActivity({ provider, repo, number })` | `readonly TasksActivityEntry[]` | The issue's timeline of changes; an unavailable endpoint yields an empty list |
| `listIssues({ provider, repos, page, query })` | `TasksIssuePage { issues, page, perPage, totalCount, hasMore }` | One page of issues of the selected repositories under a search query |
The package also ships the browser half at `@cinlan/clh-cinlan-tasks/client`, which mounts the generated Remote contribution so the namespace exists in the page. A deployment that ships only the Host half has no browser-visible namespace.

GitLab runs over the REST API, not a CLI: `gitlabApiBaseUrl` points at gitlab.com or a self-hosted instance, `gitlabTokenEnv` names the environment variable carrying a personal access token, and an absent token degrades to anonymous reads of public projects. Repository detection classifies a remote as GitLab when its host is gitlab.com or the configured API host. The same query grammar maps to the project issues parameters: state, assignee, labels, and free text become `state`, `assignee_username`, `labels`, and `search`, and each selected project contributes its own page of the same index before the merged list sorts by update instant.

Gitee follows the same REST shape with its own knobs (`giteeApiBaseUrl`, `giteeTokenEnv`, token carried as the `access_token` query parameter) and two differences: issue identifiers are alphanumeric strings, and its issue states are four — `open`, `progressing`, `closed`, and `rejected` — so the `state:progressing` and `state:rejected` qualifiers also map. Pagination totals come from the `total_count` response header. Gitee refuses anonymous bursts with a plain-text `403 Forbidden (Rate Limit Exceeded)`; the service reports that as `cinlan-tasks/rate-limited` so the panel can name the token that raises the quota instead of showing a raw HTTP failure.

`createIssue` writes through each forge's own channel: the gh CLI's account for GitHub, and the REST token for GitLab and Gitee — an unauthenticated REST create fails loud instead of pretending. GitHub's search index is eventually consistent, so a freshly created issue may take a moment to appear in the panel's list.
### Deployment knobs
`ghExecutable`, `gitExecutable`, `maxOutputBytes`, `perPage`, `graceMs`, `timeoutMs`, `gitlabTokenEnv`, `giteeTokenEnv`, `visibleProviders`, and `defaultProvider` are the package's `Config`. `perPage` becomes the API's `per_page`, and `timeoutMs` bounds every command, so a stalled network answer fails as a command failure rather than hanging the panel.

`gitlabTokenEnv`, `giteeTokenEnv`, `visibleProviders`, and `defaultProvider` are volatile: the Settings page's Tasks section edits them while the service runs, and the service reads each token variable name at call time through its reference instead of restarting. `visibleProviders` (one to three provider ids) and `defaultProvider` (one of them) are stored here and read by `@cinlan/clh-client-ui-tasks` through the shared configuration form; the service itself reads neither.
<a id="detect-sources"></a>
## Detect sources
Each registered workspace contributes its own directory: the workspace root first, then nested repositories one and two directory levels below it. A nested repository needs its own `.git` directory, and dependency, build-output, and scratch directories are never descended into. Each candidate's `origin` remote is parsed locally; only GitHub URLs become sources, and a repository already reported for another workspace is reported once.
A source is `ready` when its remote parses, `no-remote` when the directory carries no origin, `not-github` when the origin points elsewhere, and `unreadable` when the directory could not be read. Detection touches no network, so the panel's first paint does not wait on GitHub.
<a id="read-issues"></a>
## Read issues
Every search is pinned to its requested repositories: the service sends one `repo:<owner/name>` qualifier per repository with the caller's query and strips any `repo:` qualifier inside that query, so one request can never read outside the selection. An empty query reads open issues, and each returned issue carries the `owner/name` repository it belongs to. A `@me` participant token resolves to the authenticated account login, which the service probes once per lifetime. The search API's own `total_count` becomes `totalCount`, capped at the API's thousand-hit ceiling, and `hasMore` reports whether another page is worth requesting.
<a id="issue-session-links"></a>

## Issue-to-session links

Which Session continues an issue is durable Host state: the service keeps one link per forge, repository, and issue number, and a later `linkIssue` for the same issue replaces it. The web client's Tasks panel reads the links of the listed issues, continues a linked Session that still exists, forgets a link to a gone one, and records the Session a new start opens. `linkIssue` records or replaces the link of one issue, `listIssueLinks` reads up to 500 issues in one call, and `forgetIssueLink` removes one. The service injects `storageDomain`: the first link call opens the domain `cinlan_tasks` (table `issue_links`) through the storage hub and the plugin's disposal closes it, so the composition needs the storage rows the workspace registry already requires. A link names its Session by id as a plain string; whether that Session still exists is the caller's question.
## Dev Note
- The browser half and the Host half are one package so the generated Remote contribution and the service that answers it stay in step; a package-level build emits both `lib/index.js` and `lib/client.js`.
## Model Experience

None, as this package answers browser calls over the `cinlanTasks` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- Nested detection reads two directory levels below a workspace root, so a deeper monorepo layout needs a wider scan.
- A link keeps one Session per issue: starting the issue from another directory replaces the earlier link, and no history of earlier Sessions is kept.
- Issue edits, comments, and creation go through each forge's own channel; GitHub pull requests are not listed and merge requests list for GitLab only.
