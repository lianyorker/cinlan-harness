---
description: "Browser half of the task panel: the sidebar Tasks entry and the main page that browses GitHub issues of the detected repositories under a search query."
kind: "package-reference"
---
# @cinlan/clh-client-ui-tasks
## Summary
Use this package to browse task issues of the repositories a Session workspace contains, from the web client's Tasks panel, on GitHub, GitLab, and Gitee. A provider switch picks the forge; the panel lists that forge's detected repositories in a searchable multi-select combobox whose selection survives reloads, and shows one page of issues across the selected repositories under a search query. Preset chips, the facet filter, and the search box all edit the same query. A new-issue form creates through the Host, and each row's start action continues the Session linked to the issue, or starts a new one whose composer carries the issue context and then becomes the link.
## Table of Contents
- [Use this package](#use-this-package)
- [Query the panel](#query-the-panel)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)
-----
<a id="use-this-package"></a>
## Use this package
Mount the package beside the slot registry, the locale service, the layout service, and the Remote namespace `remote.cinlanTasks`; the namespace comes from `@cinlan/clh-cinlan-tasks/client`, which must be mounted first. The package registers the main panel under the `tasks` panel id and the sidebar entry that opens it, and owns the `cinlanTasks` locale namespace in eight languages.
The panel loads in three independent regions: the authentication status, the source list, and the issue page. Each region reports its own failure and retries on its own, so a broken gh installation never hides the repository list.
<a id="query-the-panel"></a>
## Query the panel
Repository selection lives in a combobox: the shared Menu primitive with a search field over the source list, per-repository checkmarks, and select-all and clear actions in the footer. The selection and the active provider persist to localStorage while the 记住仓库选择 (remember repository selection) switch is on, and are reconciled against the live source list on load, so a stale entry quietly disappears. The source switcher offers only the providers the settings show; a provider the settings hid while it is active hands the page to the default provider, else to the first visible one. An unreachable REST forge, a missing token, or an anonymous rate-limit refusal turns into guidance notices instead of a blank panel: the rate-limit card names the environment variable that raises the quota. Gitee's four issue states get their own preset chips and state badges; GitHub and GitLab keep the two-state presets.

The package also registers two Settings sections. `任务` (Tasks) holds one card per provider — its connection state (connected, not connected, gh CLI not installed, unreachable, checking, or status unavailable), the connect step with a recheck action and, for GitLab and Gitee, the token environment variable name, and the 在任务中显示 (show in tasks) switch, where the last shown provider stays locked — plus the defaults: the default task source among the shown providers, the default status filter (open or every state), and the remember-selection switch. The token variable names, the shown providers, and the default source are staged fields of the Host's `cinlan-tasks` entry and are written by the section's Save; the two viewing preferences are browser-local. `Git` edits the Host's `workspace-git` read limits the same staged way, beside the generated-file filter's default and a clear action for the viewed-file marks.

The query is the panel's single filter. Three preset chips write a whole query: open issues, issues assigned to the authenticated account, and every issue. The search box accepts raw GitHub search syntax, including `is:`, `label:`, `assignee:`, and `author:` qualifiers; pressing Enter applies it and the clear button drops it. The panel parses the query structurally to decide which preset is active and to tell an empty filtered result from an empty repository.
The list renders as a table whose header stays pinned while it scrolls: number, title with repository, author, labels, and comment count, assignee avatars, an open or closed state badge, and the updated instant. A second right-Sidebar page, 变更 (changes), is the Codex-style working-tree view of the current workspace through the `workspaceGit` Remote namespace: a branch pill with the session totals, a base pill that switches the comparison ref (HEAD or any local/remote-tracking branch, showing ahead/behind), the selected file's diff on the left, and the changed-file tree on the right (nested directories, file-type icons, status dots, per-file counts, a search box, and per-file viewed marks kept in localStorage). The diff renders with syntax highlighting, word-level change marks, collapsible hunk headers, a wrap toggle, a cycle through auto/unified/split views (a narrow pane stacks the two sides), a collapse-all action, a copy of the `git apply` command carrying the raw patch, and an open-in-editor action. While the entries compare with HEAD, the branch pill opens a scope menu — 未提交 (every uncommitted change), 未暂存, 已暂存, then the branch's recent commits, where picking a commit compares the working tree with it and the base pill reads `branch → commit` — and its counts sum the shown scope; an unmerged path shows a red conflict dot. Each file row carries a stage (`+`) or unstage (`−`) action with 全部暂存 / 全部取消暂存 actions, each hunk of a file with an unstaged change carries 暂存此块 (stage hunk) and 还原此块 (revert hunk) actions, where the reversal asks first, and a commit box sits above the tree: a Ctrl/Cmd+Enter shortcut, the staged count, and a 提交 button enabled once a message and a staged file exist, with the outcome or git's own failure text under it. A named comparison base hides the staging controls. The header also toggles the file tree away, hides lockfiles and build output (a generated-file filter with its hidden count), and the file bar steps to the previous or next changed file; a comparison past 400 lines carries a notice. The tab type itself is registered only while the on-screen Session's workspace is a git repository — probed once per workspace through `branches` — so a directory without a repository never offers the 变更 guide card; a workspace whose repository check has not answered yet still shows its own state instead of an error.

Clicking a row opens a full issue detail page: breadcrumb with refresh and copy-link, page-scale title with the start action, an editable field row (state, assignees, labels, workspace) whose values pick from repository choices, the body card with inline editing, the activity timeline, comment cards, and a comment composer. Bodies render as GFM Markdown through the shared `MarkdownText` primitive (raw HTML omitted, unsafe protocols dropped). Loading shows shimmer rows in the same column grid instead of a bare spinner, and a hard read failure becomes a banner with its own retry.

The issue rows' start actions follow the issue-to-session links the Host records: a row whose issue has a linked Session that still exists offers 继续会话 (resume Session) beside 新开会话 (new Session), and any other row offers the plain start. A link to a Session that is gone is forgotten before the new Session starts, the new Session becomes the link, and a repository without a mapped directory leaves the existing guidance notice. A failed open leaves a notice with the failure text.

A filter button beside the presets opens a facet popover: authors and labels from the loaded page select through checkboxes, the assignee selects exclusively, and a one-click reset clears every facet. The pager lists page numbers with gaps and reports the total hit count of the current query. A repository with many issues therefore pages numerically rather than one page at a time.
## Dev Note
- The query grammar is ported from orca's `shared/work-items/task-query.ts` and lives in `src/client/task-query.ts`, so unknown qualifiers and quoted phrases survive a round trip byte-for-byte.
- The panel reads the Host through `remote.cinlanTasks`; it holds no transport state of its own.
## Model Experience

None, as this package renders GitHub issue pages for a human and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- A new Session is linked by the Session the main view shows after the start: when the view names none within two seconds, or keeps showing a Session of another workspace, the Session stays unlinked.
- Hunk actions are offered only while the entries compare with HEAD and the file still has an unstaged change; their indices are positions in the diff against HEAD, so a hunk whose lines the index already changed is refused by `git apply` with its own message.
- The 变更 page's 上一轮 scope lists only turns that completed during the current Host run: turn summaries stay in Host memory and are not written to the Session log.
- Merge requests list for GitLab only and open in the browser; there is no in-application merge-request view, and GitHub pull requests are not listed.
- The 分配给我 view covers GitHub and GitLab; Gitee has no cross-repository endpoint, so the button is absent there.
- The diff of a partially staged file compares the whole working tree with the base; staging and discarding an unmerged path is not offered, and an untracked file is staged or discarded only as a whole.
- Stack and single-file modes follow fixed size rules (five files, 150 estimated lines, a 900-pixel column) with a manual override that lasts for the open page only.
- The 变更 page's stacked view, the drag-resizable tree, and the settings cards have no component specs; staging, commit, sync, hunk actions, the lists, and the issue-to-session flow are covered by jsdom specs.
