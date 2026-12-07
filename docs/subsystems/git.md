# Git and task sources

English | [中文](git.zh.md)

Two Host services serve Cinlan's working-tree and task-source pages. Neither is model-visible: both answer browser calls over their Remote namespace and register no prompt, tool, or session event.

## Workspace git

[`clh-api-workspace-git`](../../packages/api/workspace-git/README.md) owns `ctx.workspaceGit`, the Host side of the `workspaceGit` Remote namespace. Every call runs bounded git commands against a registered workspace's directory and keeps nothing between calls. Reads cover the uncommitted snapshot, one file's unified diff against HEAD or a named base, the branch's recent commits, the repository's branches, and the files a live Session's latest completed turn changed. Writes cover staging, unstaging, discarding, staging or reversing single hunks, committing, and fetching, pulling, and pushing; nothing is forced and git's own output names every failure. The web client's 变更 (changes) page in [`clh-client-ui-tasks`](../../packages/cinlan/client-ui-tasks/README.md) renders it.

The wire types are documented with the Remote calls in the package README: the snapshot and its entries, the per-file diff and its hunks, the request and outcome of each write, the log and branch listings.

## Task sources

[`clh-cinlan-tasks`](../../packages/cinlan/cinlan-tasks/README.md) owns `ctx.cinlanTasks`, the Host side of the `cinlanTasks` Remote namespace. It reads GitHub through the `gh` CLI and GitLab and Gitee through their REST APIs: each registered workspace's detected repositories, bounded issue pages under a pinned repository query, the open issues assigned to the signed-in account, GitLab merge requests, one issue's detail and timeline, and the repository's assignable values. Edits, comments, issue creation, and field assignments go through each forge's own channel. Which Session continues an issue is durable Host state in the service's own storage domain; the Tasks panel reads those links and continues a linked Session or starts and links a new one.

The wire types are documented with the Remote calls in the package README: sources and their states, issues, issue pages, merge requests, detail and activity, and the issue-to-session links.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
