/** Wire types of the `workspaceGit` Remote namespace: live uncommitted-change state of a workspace directory. */

import type {} from '@cinlan/clh-typert-protocol'

declare module '@cinlan/clh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The git executable could not be resolved on the Host. */
    'workspace-git/cli-missing': { readonly executable: string }
    /** A git command failed; `detail` carries git's own stderr. */
    'workspace-git/command-failed': { readonly operation: string; readonly detail: string }
    /** The workspace id does not name a registered workspace. */
    'workspace-git/unknown-workspace': { readonly workspaceId: string }
    /** The workspace directory is not inside a git repository; the client shows its not-a-repository state. */
    'workspace-git/not-repository': { readonly workspaceId: string }
    /** The requested file is not one the status lists. */
    'workspace-git/unknown-file': { readonly path: string }
    /** The named base ref does not resolve in the repository. */
    'workspace-git/unknown-base': { readonly base: string }
    /** A stage or unstage request named a path the status lists without that change. */
    'workspace-git/not-staged': { readonly path: string }
    /** The commit message is blank or longer than the configured limit. */
    'workspace-git/invalid-commit-message': { readonly reason: 'empty' | 'oversized'; readonly limit: number }
    /** A commit was asked for while the index matches HEAD. */
    'workspace-git/nothing-staged': Record<never, never>
    /** The session a turn-paths read names is no longer live on this Host. */
    'workspace-git/unknown-session': { readonly sessionId: string }
    /** A fetch, pull, or push was asked for while another one runs for the same workspace. */
    'workspace-git/busy': { readonly workspaceId: string }
    /** A hunk-level stage or reversal was asked for a path whose hunks cannot be selected one by one. */
    'workspace-git/hunk-conflict': { readonly path: string; readonly reason: 'untracked' | 'conflict' | 'unknown-hunk' }
    /** The commit draft cannot run: the feature is off, a service it needs is not mounted, or the Session has no live Agent. */
    'workspace-git/commit-draft-unavailable': { readonly reason: 'disabled' | 'no-service' | 'no-agent' | 'model' }
    /** The drafting child did not complete or returned no usable message. */
    'workspace-git/commit-draft-failed': { readonly detail: string }
  }
}

/** One change-status kind a working-tree entry carries. */
export type WorkspaceGitStatus = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked'

/** One uncommitted change kind: in the index against HEAD, or in the working tree against the index. */
export type WorkspaceGitChange = 'added' | 'modified' | 'deleted' | 'renamed'

/** One uncommitted entry of a workspace's working tree. */
export interface WorkspaceGitEntry {
  /** Path relative to the workspace root, slash-separated. */
  readonly path: string
  /** Repository status of the entry. */
  readonly status: WorkspaceGitStatus
  /** The change staged in the index against HEAD; absent when the index matches HEAD for this path. */
  readonly staged?: WorkspaceGitChange
  /** The change in the working tree against the index; absent when the working tree matches the index. */
  readonly unstaged?: WorkspaceGitChange
  /** Present when git reports the path unmerged: a conflict reads as modified with neither change reported. */
  readonly conflicted?: true
  /** Lines added; absent for binary or oversized entries. */
  readonly added?: number
  /** Lines deleted; absent for binary or oversized entries. */
  readonly deleted?: number
  /** For a rename, the pre-rename path relative to the workspace root. */
  readonly oldPath?: string
  /** Present when git reported the file as binary. */
  readonly binary?: true
  /** Present when an untracked file exceeded the read cap and carries no counts. */
  readonly oversized?: true
}

/** The complete uncommitted state of one workspace directory. */
export interface WorkspaceGitSnapshot {
  /** Listed entries in git's own order, capped at the plugin's `maxEntries`. */
  readonly entries: readonly WorkspaceGitEntry[]
  /** Complete entry count including entries omitted by the cap. */
  readonly total: number
  /** The HEAD commit id the diff is taken against; empty when the repository has no commits. */
  readonly head: string
  /** The current branch's name; empty when HEAD is detached. */
  readonly branch: string
  /** The ref the entries were compared against: `HEAD` unless the request named a base. */
  readonly base: string
  /** The branch's upstream as last fetched, when the branch tracks one; its counts compare HEAD with the remote-tracking ref. */
  readonly upstream?: { readonly name: string; readonly ahead: number; readonly behind: number }
  /** Commits HEAD has beyond `base`; present only when the request named a base. */
  readonly ahead?: number
  /** Commits `base` has beyond HEAD; present only when the request named a base. */
  readonly behind?: number
}

/** The paths one stage or unstage request names; every path must be one the status lists. */
export interface WorkspaceGitPathsRequest {
  /** The workspace whose repository is written. */
  readonly workspaceId: string
  /** Listed paths to move into or out of the index. */
  readonly paths: readonly string[]
}

/** The commit request: the workspace and the message fed to git on stdin. */
export interface WorkspaceGitCommitRequest {
  /** The workspace whose repository is written. */
  readonly workspaceId: string
  /** The complete commit message. */
  readonly message: string
}

/** The outcome of one commit of the staged changes. */
export interface WorkspaceGitCommit {
  /** The commit id HEAD moved to. */
  readonly commit: string
  /** The branch committed on; empty when HEAD is detached. */
  readonly branch: string
  /** The first line of the commit message. */
  readonly summary: string
}


/** A commit draft request: the workspace whose index is read and the live Session whose tree drafts. */
export interface WorkspaceGitCommitDraftRequest {
  /** The workspace whose staged changes are described. */
  readonly workspaceId: string
  /** The live Session whose Agent tree runs the drafting child. */
  readonly sessionId: string
}

/** The outcome of one commit draft; nothing is committed. */
export interface WorkspaceGitCommitDraft {
  /** The drafted commit message, trimmed and without a code fence. */
  readonly message: string
  /** The child Session that produced the draft. */
  readonly childSessionId: string
}

/** One commit of the current branch's history, for the committed-changes scope. */
export interface WorkspaceGitLogItem {
  /** The commit id. */
  readonly commit: string
  /** The commit message's first line. */
  readonly summary: string
  /** The author instant, ISO 8601. */
  readonly time: string
}

/** A turn-paths read: the workspace and the live Session whose latest completed turn is read. */
export interface WorkspaceGitTurnPathsRequest {
  /** The workspace whose root the paths are made relative to. */
  readonly workspaceId: string
  /** The live Session whose last completed turn is read. */
  readonly sessionId: string
}

/** The paths a Session's latest completed turn changed inside one workspace. */
export interface WorkspaceGitTurnPaths {
  /** The turn the paths belong to; absent when the Session recorded no completed turn. */
  readonly turn?: number
  /** Changed files inside the workspace, relative to its root and slash-separated; files outside it are left out. */
  readonly paths: readonly string[]
  /** The Session's working directory the paths were recorded against. */
  readonly cwd: string
}

/** A fetch, pull, or push request; the workspace is the only input. */
export interface WorkspaceGitSyncRequest {
  /** The workspace whose repository talks to its remotes. */
  readonly workspaceId: string
}

/** The outcome of one fetch, pull, or push: the refreshed snapshot and git's own output. */
export interface WorkspaceGitSyncOutcome {
  /** The workspace's snapshot after the operation. */
  readonly snapshot: WorkspaceGitSnapshot
  /** What git printed on stdout and stderr, trimmed; empty when git printed nothing. */
  readonly output: string
}

/** The most recent commits of the current branch, newest first. */
export interface WorkspaceGitLog {
  readonly items: readonly WorkspaceGitLogItem[]
}

/** The repository's local and remote-tracking branches, for the base picker. */
export interface WorkspaceGitBranches {
  /** The current branch; empty when HEAD is detached. */
  readonly current: string
  /** Every local and remote-tracking branch in ref order; remote ones carry their remote prefix. */
  readonly items: readonly { readonly name: string; readonly remote: boolean }[] }

/** One unified-diff hunk of a listed file's comparison against HEAD. */
export interface WorkspaceGitHunk {
  /** First line of the hunk in the HEAD content, 1-based. */
  readonly oldStart: number
  /** Lines of the hunk taken from the HEAD content. */
  readonly oldLines: number
  /** First line of the hunk in the working-tree content, 1-based. */
  readonly newStart: number
  /** Lines of the hunk taken from the working-tree content. */
  readonly newLines: number
  /** Hunk body in order, each line prefixed with `+`, `-`, or a space. */
  readonly lines: readonly string[]
}

/** The comparison of one listed file's working-tree content against HEAD. */
export type WorkspaceGitFileDiff =
  | {
    kind: 'text'
    /** The listed file's `path`. */
    readonly path: string
    /** Hunks in file order; empty when the file is unchanged in content. */
    readonly hunks: readonly WorkspaceGitHunk[]
    /** The raw unified patch of this file, as `git diff` emitted it, for `git apply`. */
    readonly patch: string
  }
  /** The file is binary; no lines are served. */
  | { kind: 'binary'; readonly path: string }
  /** The file is untracked and larger than the read cap; no lines are served. */
  | { kind: 'oversized'; readonly path: string }

/** A hunk-level stage or reversal: the workspace, one listed tracked path, and the zero-based positions of the hunks in its diff. */
export interface WorkspaceGitHunksRequest {
  /** The workspace whose repository is written. */
  readonly workspaceId: string
  /** The listed file whose diff the hunks belong to. */
  readonly path: string
  /** Zero-based positions of the hunks in the file's diff, in any order. */
  readonly hunks: readonly number[]
}
