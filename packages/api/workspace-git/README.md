---
description: "Serve one workspace directory's live uncommitted git state and per-file unified diffs through the workspaceGit Remote namespace; configuration, repository requirement, and coverage rules."
kind: "package-reference"
---
# @cinlan/clh-api-workspace-git
English | [中文](README.zh.md)
## Summary
This plugin answers "what is uncommitted in this directory right now": the Codex and orca working-tree view. Every call runs fresh `git status` and `git diff` commands against a registered workspace's directory; nothing is cached or recorded, so a Host restart loses nothing and the answer always describes the working tree as it stands. The Web GUI's 工作区变更 (workspace-changes) right-Sidebar tab renders it.
## Table of Contents
- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----
<a id="use-this-package"></a>
## Use this package
The shipped Web bundle mounts this plugin. Mount it in any composition with the `subprocess` capability and a git executable on the Host:
```yaml
- name: '@cinlan/clh-api-workspace-git'
  config:
    maxEntries: 500
```
| Field | Default | Meaning |
|---|---|---|
| `gitExecutable` | `git` | Executable name or path resolved by the active subprocess provider |
| `maxEntries` | `500` | Maximum entries one snapshot lists; `total` still reports the complete count |
| `maxUntrackedBytes` | `2097152` | Bytes an untracked file may hold to carry line counts and a served comparison; a larger untracked file is listed with neither |
| `maxOutputBytes` | `4194304` | Captured stdout bytes per command |
| `graceMs` | `2000` | Graceful-termination window for one git child |
| `timeoutMs` | `20000` | Wall-clock bound for one command |
| `maxCommitMessageBytes` | `65536` | Maximum UTF-8 bytes of one commit message |
| `historyLimit` | `20` | Commits `log` lists, newest first |
| `networkTimeoutMs` | `120000` | Wall-clock bound for one fetch, pull, or push |
| `commitDraftTimeoutMs` | `120000` | Wall-clock bound for one commit draft; a slower child is stopped |
| `commitDraftProvider` | `spawn` | Subagent provider that runs the drafting child |
| `commitDraftPreset` | `workspace-git-commit-draft` | No-tool preset the drafting child runs under; the service registers a preset of this id when the preset registry is mounted |
| `commitDraftMaxPatchBytes` | `65536` | Staged patch bytes placed in the draft prompt; the rest is cut and named |
| `commitDraftEnabled` | `true` | Whether commit drafts run at all |
| `commitDraftPrompt` | the shipped template | Draft prompt over `{stagedFiles}`, `{stagedPatch}`, and `{branch}`; blank turns drafting off |
| `commitDraftModel` | (blank) | `provider/model` the drafting child uses; blank follows the Session's model |

`gitExecutable`, `maxEntries`, `maxUntrackedBytes`, `timeoutMs`, `historyLimit`, `commitDraftEnabled`, and `commitDraftPrompt` are volatile: the Settings page's Git section edits them while the service runs, and the service reads each through its reference instead of restarting.
Every `WorkspaceGitEntry` carries `staged` (its index change against HEAD) and `unstaged` (its working-tree change against the index) when the status compares with HEAD; a repository without commits compares with the empty tree. A blank or oversized message fails with `workspace-git/invalid-commit-message`, and a commit over an unchanged index with `workspace-git/nothing-staged`.
This plugin requires the `subprocess` and `workspaceRegistry` services. Every command runs against the workspace's directory with the deployment's scrubbed environment. The read calls leave the repository's refs, index, and objects untouched; each write call below changes exactly what its row names.
| Remote call | Returns | Meaning |
|---|---|---|
| `status({ workspaceId, base? })` | `WorkspaceGitSnapshot` | Every uncommitted entry in git's own order with status, line counts, and rename sources; `head` is empty in a repository without commits. With `base`, tracked entries come from `git diff --name-status <base>` and the snapshot carries `ahead`/`behind` against it |
Every snapshot of a branch that tracks an upstream carries `upstream { name, ahead, behind }`, read against the local remote-tracking ref as last fetched. Fetch, pull, and push run alone per workspace (`workspace-git/busy` otherwise) under `networkTimeoutMs`, with `GIT_TERMINAL_PROMPT=0` so a missing credential fails instead of waiting for input.
| `diff({ workspaceId, path, base? })` | `WorkspaceGitFileDiff` | One listed file's unified hunks and raw `patch` against `base` (HEAD unless named); an untracked file serves its whole content as additions; binary or oversized files serve kind markers |
| `turnPaths({ workspaceId, sessionId })` | `WorkspaceGitTurnPaths { turn?, paths, cwd }` | The files the live Session's latest completed turn changed inside the workspace, relative to its root; a Session with no turn completed during this Host run answers without paths, and a Session that is not live fails with `workspace-git/unknown-session`. Turn summaries are kept only while the Session lives, so turns completed before the last Host start have no file list |
| `fetch({ workspaceId })` | `WorkspaceGitSyncOutcome { snapshot, output }` | `git fetch --prune`; the working tree and the index stay as they are |
| `pull({ workspaceId })` | `WorkspaceGitSyncOutcome` | `git pull --ff-only`; a diverged branch fails with git's own message instead of merging |
| `push({ workspaceId })` | `WorkspaceGitSyncOutcome` | `git push` to the upstream; never forced, so a refused non-fast-forward fails with git's own message |
| `log({ workspaceId })` | `WorkspaceGitLog` | The current branch's most recent `historyLimit` commits (id, summary, author instant), newest first |
| `branches({ workspaceId })` | `WorkspaceGitBranches` | The current branch and every local and remote-tracking branch for the base picker |
| `stage({ workspaceId, paths })` | `WorkspaceGitSnapshot` | Moves each listed path's working-tree change into the index through `git add -A`; every path is literal, and an unlisted path fails with `workspace-git/unknown-file` |
| `unstage({ workspaceId, paths })` | `WorkspaceGitSnapshot` | Moves each listed path's index change back into the working tree without touching it (`git reset -q HEAD`, or `git rm --cached` in a repository without commits); a path the index does not change fails with `workspace-git/not-staged` |
| `discard({ workspaceId, paths })` | `WorkspaceGitSnapshot` | Returns each listed tracked file to its index content (a staged change stays staged) and deletes each listed untracked file; the working tree alone changes |
| `commit({ workspaceId, message })` | `WorkspaceGitCommit { commit, branch, summary }` | Commits the staged changes through `git commit --file=-`; hooks run as configured and a refusing hook fails with git's own output. Nothing is pushed |
| `stageHunks({ workspaceId, path, hunks })` | `WorkspaceGitSnapshot` | Stages exactly the listed zero-based hunks of one tracked file's change against HEAD through `git apply --cached`, so a file can be staged hunk by hunk; an untracked or conflicted path, or a position outside its diff, fails with `workspace-git/hunk-conflict` |
| `discardHunks({ workspaceId, path, hunks })` | `WorkspaceGitSnapshot` | Reverses exactly the listed hunks in the working tree through `git apply --reverse`; the index and the file's other hunks stay as they are |
| `draftCommit({ workspaceId, sessionId })` | `WorkspaceGitCommitDraft { message, childSessionId }` | Drafts a commit message for the staged changes through one fresh no-tool child Agent of the Session's tree; the staged patch is cut to `commitDraftMaxPatchBytes` and the child is stopped after `commitDraftTimeoutMs`. Nothing is committed. Off, or with a blank `commitDraftPrompt`, it fails with `workspace-git/commit-draft-unavailable`; a child that stops or returns nothing fails with `workspace-git/commit-draft-failed` |
<a id="understand-the-implementation"></a>
## Understand the implementation
`src/parse.ts` parses `git status --porcelain=v1 -z` and `git diff --numstat -z`; renames arrive as one `old -> new` field and split into `path` and `oldPath`. Status lists every untracked file individually (`--untracked-files=all`), never a collapsed directory. Untracked files never enter numstat, so their line counts come from reading the file itself within the byte cap. `diff` re-checks that the requested path is currently listed, then serves `git diff <base> --unified=3` hunks; a tracked entry with no textual hunks is binary. A named base is verified with `rev-parse --verify` first and reports `workspace-git/unknown-base` when it does not resolve; `git rev-list --left-right --count <base>...HEAD` yields the ahead/behind pair.
<a id="further-exploration"></a>
## Further Exploration
- The `workspaceGit` namespace mounts into the page through this package's generated Remote artifact; consuming UI reads `ctx.remote.workspaceGit`.
- The Web tab lives in `@cinlan/clh-client-ui-tasks` (`WorkspaceGitTab.tsx`), resolving the viewed Session's workspace through the workspace list.
<a id="model-experience"></a>
## Model Experience

None, as this package answers browser calls over the `workspaceGit` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- No working-tree watching: the tab refreshes on demand, not on git events.
- Submodules appear as directory entries without inner detail.
- One concurrent read per call; a status flood from a huge worktree is bounded only by the entry cap and command timeout.
