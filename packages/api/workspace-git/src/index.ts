/**
 * Host Workspace-git Remote owner: the uncommitted state of one workspace
 * directory, read live through the git executable. Every call is a fresh
 * git status + git diff round; no state is cached or recorded between
 * calls, so a Host restart loses nothing.
 */

import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Context, Service, type Volatile } from '@cinlan/cordis'
import type {} from '@cinlan/clh-agent'
import { COMMIT_DRAFT_PRESET, DEFAULT_COMMIT_DRAFT_PROMPT } from './draft.ts'
import type {} from '@cinlan/clh-agent-preset-registry'
import type { ContentBlock } from '@cinlan/clh-llm'
import type { SessionId } from '@cinlan/clh-session'
import type { SubagentActivation } from '@cinlan/clh-subagent'
import type {} from '@cinlan/clh-subagent'
import z from '@cinlan/schemastery'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import type { SubprocessOutputReader } from '@cinlan/clh-subprocess'
import type {} from '@cinlan/clh-workspace'
// Type-only: the optional `sessions` and `workspaceChanges` services the turn-paths read uses through `ctx.get`.
import type {} from '@cinlan/clh-session'
import type {} from '@cinlan/clh-workspace-changes/types'
import type {
  WorkspaceGitBranches,
  WorkspaceGitCommit,
  WorkspaceGitCommitRequest,
  WorkspaceGitCommitDraft,
  WorkspaceGitCommitDraftRequest,
  WorkspaceGitEntry,
  WorkspaceGitFileDiff,
  WorkspaceGitHunksRequest,
  WorkspaceGitLog,
  WorkspaceGitPathsRequest,
  WorkspaceGitSnapshot,
  WorkspaceGitSyncOutcome,
  WorkspaceGitSyncRequest,
  WorkspaceGitTurnPaths,
  WorkspaceGitTurnPathsRequest,
} from './types.ts'
import { parseNameStatus, parseNumstat, parsePorcelain, parseUnifiedDiff, selectHunks, type PorcelainEntry } from './parse.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the workspaceGit Remote namespace. */
    workspaceGit: WorkspaceGit
  }
}

/** Deployment-controlled limits of the working-tree read; the four the settings page edits are volatile. */
export interface Config {
  /** git executable name or path resolved by the active subprocess provider. */
  readonly gitExecutable: Volatile<string>
  /** Maximum entries one snapshot lists; the complete count still reports. */
  readonly maxEntries: Volatile<number>
  /** Maximum bytes of one untracked file counted for line stats. */
  readonly maxUntrackedBytes: Volatile<number>
  /** Maximum captured stdout bytes for one command. */
  readonly maxOutputBytes: number
  /** Milliseconds allowed for graceful subprocess termination. */
  readonly graceMs: number
  /** Wall-clock bound for one command. */
  readonly timeoutMs: Volatile<number>
  /** Maximum UTF-8 bytes of one commit message. */
  readonly maxCommitMessageBytes: number
  /** Commits the history read lists, newest first. */
  readonly historyLimit: Volatile<number>
  /** Wall-clock bound for one fetch, pull, or push; network answers this long count as failure. */
  readonly networkTimeoutMs: number
  /** Wall-clock bound for one commit draft; a slower child is stopped. */
  readonly commitDraftTimeoutMs: number
  /** Subagent provider that runs the drafting child. */
  readonly commitDraftProvider: string
  /** No-tool preset the drafting child runs under. */
  readonly commitDraftPreset: string
  /** Maximum UTF-8 bytes of the staged patch placed in the draft prompt; the rest is cut and named. */
  readonly commitDraftMaxPatchBytes: number
  /** Whether the commit draft runs at all; the Settings page's Git section edits it. */
  readonly commitDraftEnabled: Volatile<boolean>
  /** The draft prompt template over `{stagedFiles}`, `{stagedPatch}`, and `{branch}`. */
  readonly commitDraftPrompt: Volatile<string>
  /** The drafting child's `provider/model`; blank follows the Session's model. */
  readonly commitDraftModel: Volatile<string>
}

/** The Config as the composition supplies it; the service reads the four volatile fields through their references. */
interface ConfigInput {
  gitExecutable?: string
  maxEntries?: number
  maxUntrackedBytes?: number
  timeoutMs?: number
  historyLimit?: number
  commitDraftTimeoutMs?: number
  commitDraftProvider?: string
  commitDraftPreset?: string
  commitDraftMaxPatchBytes?: number
  commitDraftEnabled?: boolean
  commitDraftPrompt?: string
  commitDraftModel?: string
}


interface CommandResult {
  readonly stdout: string
  readonly stderr: string
  readonly truncated: boolean
  readonly exitCode: number | null
}

const readCollected = (reader: SubprocessOutputReader | undefined): { text: string; truncated: boolean } => {
  if (reader === undefined) return { text: '', truncated: false }
  const read = reader.readFrom(0)
  return { text: read.text, truncated: read.lossy }
}

/** Paths one discard command names at most; 32 long paths stay under every platform's argument limit. */
const DISCARD_BATCH = 32

/** Split paths into command-line-sized batches. */
const batchesOf = (paths: readonly string[]): readonly (readonly string[])[] => {
  const batches: (readonly string[])[] = []
  for (let index = 0; index < paths.length; index += DISCARD_BATCH) batches.push(paths.slice(index, index + DISCARD_BATCH))
  return batches
}

/** The staged and unstaged members one status record carries; name-status records carry neither. */
const changesOf = (record: PorcelainEntry): Pick<WorkspaceGitEntry, 'staged' | 'unstaged' | 'conflicted'> => ({
  ...(record.index !== undefined ? { staged: record.index } : {}),
  ...(record.worktree !== undefined ? { unstaged: record.worktree } : {}),
  ...(record.conflicted !== undefined ? { conflicted: true } : {}),
})

/** Compose caller cancellation with the deployment's per-command wall clock. */
function boundedSignal(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal === undefined ? timeout : AbortSignal.any([signal, timeout])
}

/** Read one untracked file's lines within the read cap; undefined for binary or oversized files. */
async function readUntrackedLines(absolutePath: string, maxBytes: number): Promise<string[] | undefined> {
  const count = await countUntrackedLines(absolutePath, maxBytes)
  if (count === undefined) return undefined
  const bytes = await readFile(absolutePath).catch(() => undefined)
  if (bytes === undefined) return undefined
  return bytes.toString('utf8').split(/\r?\n/)
}

/** Count newline-terminated lines of one untracked file within the read cap. */
async function countUntrackedLines(absolutePath: string, maxBytes: number): Promise<number | undefined> {
  try {
    const info = await stat(absolutePath).catch(() => undefined)
    if (info === undefined || !info.isFile()) return undefined
    if (info.size > maxBytes) return undefined
    const bytes = await readFile(absolutePath).catch(() => undefined)
    if (bytes === undefined || bytes.length > maxBytes) return undefined
    if (bytes.includes(0)) return undefined
    let lines = 0
    for (const byte of bytes) if (byte === 0x0a) lines += 1
    if (bytes.length > 0 && bytes[bytes.length - 1] !== 0x0a) lines += 1
    return lines
  } catch {
    return undefined
  }
}

/**
 * Host service behind the workspaceGit namespace. Both reads are live git
 * invocations against the workspace directory; nothing is remembered between
 * calls, so the answer always describes the working tree as it stands.
 */
export class WorkspaceGit extends TypertRemoteService {
  static inject = ['subprocess', 'workspaceRegistry']

  /** Schema for {@link Config}; Settings exposes its volatile fields. */
  static Config = z.object({
    gitExecutable: z.string().default('git').volatile(),
    maxEntries: z.number().step(1).min(1).max(1000).default(500).volatile(),
    maxUntrackedBytes: z.number().step(1).min(1024).max(64 * 1024 * 1024).default(2 * 1024 * 1024).volatile(),
    maxOutputBytes: z.number().step(1).min(1).default(4 * 1024 * 1024),
    graceMs: z.number().step(1).min(1).default(2000),
    timeoutMs: z.number().step(1).min(1000).max(120000).default(20000).volatile(),
    maxCommitMessageBytes: z.number().step(1).min(1).default(64 * 1024),
    historyLimit: z.number().step(1).min(1).max(200).default(20).volatile(),
    networkTimeoutMs: z.number().step(1).min(1000).max(600000).default(120000),
    commitDraftTimeoutMs: z.number().step(1).min(1000).max(600000).default(120000),
    commitDraftProvider: z.string().default('spawn'),
    commitDraftPreset: z.string().default(COMMIT_DRAFT_PRESET.id),
    commitDraftMaxPatchBytes: z.number().step(1).min(1024).max(1024 * 1024).default(64 * 1024),
    commitDraftEnabled: z.boolean().default(true).volatile(),
    commitDraftPrompt: z.string().default(DEFAULT_COMMIT_DRAFT_PROMPT).volatile(),
    commitDraftModel: z.string().default('').volatile(),
  }) as z<ConfigInput, Config>

  /**
   * @param ctx - Host context carrying the subprocess seam and the workspace registry.
   * @param config - deployment executable and caps.
   */
  /** Workspaces with a fetch, pull, or push in flight; git refuses concurrent network writes on one repository. */
  private readonly syncing = new Set<string>()

  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'workspaceGit')
  }

  /** Register the no-tool child preset every commit draft runs under; a composition without the preset registry drafts nothing. */
  protected async* [Service.init](): AsyncGenerator<() => Promise<void>> {
    const presets = this.ctx.get('agentPresets')
    if (presets !== undefined) yield await presets.register(COMMIT_DRAFT_PRESET)
  }


  /**
   * Read the uncommitted state of one workspace directory.
   * @param request - the workspace whose directory is read.
   * @param signal - cancels the git invocations.
   * @returns every uncommitted entry in git's order, capped, with HEAD's id and each entry's staged and unstaged change.
   */
  @Remote
  async status(
    request: { readonly workspaceId: string; readonly base?: string | undefined },
    signal: AbortSignal,
  ): Promise<WorkspaceGitSnapshot> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const head = await this.revParseHead(cwd, signal)
    const branch = await this.branchName(cwd, signal)
    // An unborn HEAD has nothing to diff against, so the entries compare with the empty tree.
    const base = request.base ?? (head === '' ? await this.emptyTree(cwd, signal) : 'HEAD')
    if (request.base !== undefined) this.assertBase(request.base, await this.run(cwd, ['rev-parse', '--verify', '--quiet', request.base + '^{commit}'], signal))
    const [porcelain, numstat, named, counts] = await Promise.all([
      this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--'], signal),
      this.run(cwd, ['diff', base, '--numstat', '-z', '--'], signal),
      request.base === undefined ? Promise.resolve(undefined) : this.run(cwd, ['diff', '--name-status', '-z', base, '--'], signal),
      request.base === undefined ? Promise.resolve(undefined) : this.run(cwd, ['rev-list', '--left-right', '--count', base + '...HEAD'], signal),
    ])
    if (porcelain.exitCode !== 0) throw this.failure('status', porcelain)
    if (numstat.exitCode !== 0) throw this.failure('diff-numstat', numstat)
    if (named !== undefined && named.exitCode !== 0) throw this.failure('diff-name-status', named)
    const tracked = parseNumstat(numstat.stdout)
    // Without a named base the porcelain rows name every change; with one, the name-status rows do,
    // and untracked files still come from porcelain.
    const listed = named === undefined ? parsePorcelain(porcelain.stdout) : [
      ...parseNameStatus(named.stdout),
      ...parsePorcelain(porcelain.stdout).filter(entry => entry.status === 'untracked'),
    ]
    const total = listed.length
    const lineCounts = tracked
    const entries: WorkspaceGitEntry[] = []
    for (const record of listed.slice(0, this.config.maxEntries.get())) {
      const tracked = lineCounts.get(record.path)
      if (record.status === 'untracked') {
        const lines = await countUntrackedLines(join(cwd, record.path), this.config.maxUntrackedBytes.get())
        entries.push({
          path: record.path,
          status: record.status,
          ...(lines === undefined ? {} : { added: lines }),
          ...changesOf(record),
        })
        continue
      }
      entries.push({
        path: record.path,
        status: record.status,
        ...(record.oldPath !== undefined ? { oldPath: record.oldPath } : {}),
        ...changesOf(record),
        ...(tracked?.added !== undefined ? { added: tracked.added } : {}),
        ...(tracked?.deleted !== undefined ? { deleted: tracked.deleted } : {}),
      })
    }
    const upstream = head === '' || branch === '' ? undefined : await this.upstreamOf(cwd, signal)
    const leftRight = counts === undefined ? null : /^(\d+)\s+(\d+)$/.exec(counts.stdout.trim())
    return {
      entries, total, head, branch, base: request.base ?? 'HEAD',
      ...(upstream === undefined ? {} : { upstream }),
      ...(leftRight === null ? {} : { behind: Number(leftRight[1]), ahead: Number(leftRight[2]) }),
    }
  }

  /**
   * Stage the listed paths' working-tree changes into the index, then read the
   * resulting snapshot. Every path is literal: pathspec magic never applies.
   * @param request - the workspace and the listed paths to stage.
   * @param signal - cancels the git invocations.
   * @returns the workspace's snapshot after the stage.
   */
  @Remote
  async stage(request: WorkspaceGitPathsRequest, signal: AbortSignal): Promise<WorkspaceGitSnapshot> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    if (request.paths.length > 0) {
      const listed = await this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--'], signal)
      if (listed.exitCode !== 0) throw this.failure('status', listed)
      const records = parsePorcelain(listed.stdout)
      for (const path of request.paths) {
        const record = records.find(entry => entry.path === path)
        if (record === undefined) throw this.unknownFile(path)
        // A path with no working-tree change is already staged; an unmerged one resolves through add.
        if (record.worktree === undefined && record.index !== undefined) continue
        const staged = await this.run(cwd, ['--literal-pathspecs', 'add', '-A', '--', path], signal)
        if (staged.exitCode !== 0) throw this.failure('add', staged)
      }
    }
    return this.status({ workspaceId: request.workspaceId }, signal)
  }

  /**
   * Unstage the listed paths' index changes, then read the resulting
   * snapshot. The working tree itself is never touched.
   * @param request - the workspace and the listed paths to unstage.
   * @param signal - cancels the git invocations.
   * @returns the workspace's snapshot after the unstage.
   */
  @Remote
  async unstage(request: WorkspaceGitPathsRequest, signal: AbortSignal): Promise<WorkspaceGitSnapshot> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    if (request.paths.length > 0) {
      const listed = await this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--'], signal)
      if (listed.exitCode !== 0) throw this.failure('status', listed)
      const records = parsePorcelain(listed.stdout)
      const head = await this.revParseHead(cwd, signal)
      for (const path of request.paths) {
        const record = records.find(entry => entry.path === path)
        if (record === undefined) throw this.unknownFile(path)
        if (record.index === undefined) throw new RemoteError('workspace-git/not-staged', 'the index matches HEAD for ' + JSON.stringify(path), { path })
        // An unborn HEAD has nothing to restore to, so the index entry leaves instead.
        const unstaged = await this.run(cwd, head === ''
          ? ['--literal-pathspecs', 'rm', '--cached', '-q', '--', path]
          : ['--literal-pathspecs', 'reset', '-q', 'HEAD', '--', path], signal)
        if (unstaged.exitCode !== 0) throw this.failure('unstage', unstaged)
      }
    }
    return this.status({ workspaceId: request.workspaceId }, signal)
  }

  /**
   * Fetch the remotes' refs, pruning refs deleted upstream, then read the
   * snapshot. The working tree and the index do not change.
   * @param request - the workspace whose repository fetches.
   * @param signal - cancels the git invocation.
   * @returns the snapshot after the fetch and git's own output.
   */
  @Remote
  async fetch(request: WorkspaceGitSyncRequest, signal: AbortSignal): Promise<WorkspaceGitSyncOutcome> {
    return this.sync(request.workspaceId, ['fetch', '--prune'], signal)
  }

  /**
   * Fast-forward the current branch to its upstream; a branch that diverged
   * fails with git's own message instead of creating a merge.
   * @param request - the workspace whose repository pulls.
   * @param signal - cancels the git invocation.
   * @returns the snapshot after the pull and git's own output.
   */
  @Remote
  async pull(request: WorkspaceGitSyncRequest, signal: AbortSignal): Promise<WorkspaceGitSyncOutcome> {
    return this.sync(request.workspaceId, ['pull', '--ff-only'], signal)
  }

  /**
   * Push the current branch to its upstream. Nothing is forced: a refused
   * non-fast-forward fails with git's own message.
   * @param request - the workspace whose repository pushes.
   * @param signal - cancels the git invocation.
   * @returns the snapshot after the push and git's own output.
   */
  @Remote
  async push(request: WorkspaceGitSyncRequest, signal: AbortSignal): Promise<WorkspaceGitSyncOutcome> {
    return this.sync(request.workspaceId, ['push'], signal)
  }

  /**
   * Discard the listed paths' working-tree changes against the index, then
   * read the resulting snapshot. A tracked file returns to its index content
   * (a staged change stays staged); an untracked file is deleted for good.
   * @param request - the workspace and the listed paths to discard.
   * @param signal - cancels the git invocations.
   * @returns the workspace's snapshot after the discard.
   */
  @Remote
  async discard(request: WorkspaceGitPathsRequest, signal: AbortSignal): Promise<WorkspaceGitSnapshot> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    if (request.paths.length > 0) {
      const listed = await this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--'], signal)
      if (listed.exitCode !== 0) throw this.failure('status', listed)
      const records = parsePorcelain(listed.stdout)
      const tracked: string[] = []
      const untracked: string[] = []
      for (const path of request.paths) {
        const record = records.find(entry => entry.path === path)
        if (record === undefined) throw this.unknownFile(path)
        if (record.status === 'untracked') untracked.push(path)
        else if (record.worktree !== undefined) tracked.push(path)
      }
      // Command lines stay under the platform's argument limit.
      for (const batch of batchesOf(tracked)) {
        const restored = await this.run(cwd, ['--literal-pathspecs', 'restore', '--worktree', '--', ...batch], signal)
        if (restored.exitCode !== 0) throw this.failure('discard', restored)
      }
      for (const batch of batchesOf(untracked)) {
        const cleaned = await this.run(cwd, ['--literal-pathspecs', 'clean', '-f', '--', ...batch], signal)
        if (cleaned.exitCode !== 0) throw this.failure('discard-untracked', cleaned)
      }
    }
    return this.status({ workspaceId: request.workspaceId }, signal)
  }

  /**
   * Commit the staged changes with the request's message. Hooks run as
   * configured; a refusing hook fails the call with git's own output. Nothing is pushed.
   * @param request - the workspace and the commit message.
   * @param signal - cancels the git invocations.
   * @returns the new HEAD commit id, the branch, and the message's first line.
   */
  @Remote
  async commit(request: WorkspaceGitCommitRequest, signal: AbortSignal): Promise<WorkspaceGitCommit> {
    const limit = this.config.maxCommitMessageBytes
    const message = request.message.replace(/\r\n/g, '\n')
    if (message.trim() === '') throw this.invalidMessage('empty')
    if (Buffer.byteLength(message, 'utf8') > limit) throw this.invalidMessage('oversized')
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const staged = await this.run(cwd, ['diff', '--cached', '--quiet'], signal)
    // --quiet exits 1 when the index differs from HEAD and 0 when it does not.
    if (staged.exitCode === 0) throw new RemoteError('workspace-git/nothing-staged', 'the index matches HEAD, so there is nothing to commit', {})
    if (staged.exitCode !== 1) throw this.failure('diff --cached', staged)
    // The message arrives on stdin, so a first line starting with a dash is never an option.
    const committed = await this.run(cwd, ['commit', '--quiet', '--file=-'], signal, message)
    if (committed.exitCode !== 0) throw this.failure('commit', committed)
    return { commit: await this.revParseHead(cwd, signal), branch: await this.branchName(cwd, signal), summary: message.split('\n')[0] ?? '' }
  }

  /**
   * Draft a commit message for the staged changes through one fresh no-tool
   * child Agent of the Session's tree; the draft only returns, nothing is
   * committed. The staged patch is truncated to `commitDraftMaxPatchBytes`
   * and the child is stopped once `commitDraftTimeoutMs` passes.
   * @param request - the workspace whose index is read and the live Session whose tree drafts.
   * @param signal - cancels the git reads and the child.
   * @returns the drafted message and the child Session that produced it.
   */
  @Remote
  async draftCommit(request: WorkspaceGitCommitDraftRequest, signal: AbortSignal): Promise<WorkspaceGitCommitDraft> {
    if (!this.config.commitDraftEnabled.get() || this.config.commitDraftPrompt.get().trim() === '') throw this.draftUnavailable('disabled')
    const subagents = this.ctx.get('subagents')
    const agents = this.ctx.get('agents')
    if (subagents === undefined || agents === undefined) throw this.draftUnavailable('no-service')
    const parent = agents.get(request.sessionId as SessionId)
    if (parent === undefined) throw this.draftUnavailable('no-agent')
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const [staged, patch, branch] = await Promise.all([
      this.run(cwd, ['diff', '--cached', '--name-status', '-z', '--'], signal),
      this.run(cwd, ['diff', '--cached', '--no-color', '--'], signal),
      this.branchName(cwd, signal),
    ])
    if (staged.exitCode !== 0) throw this.failure('diff --cached --name-status', staged)
    if (patch.exitCode !== 0) throw this.failure('diff --cached', patch)
    const files = parseNameStatus(staged.stdout)
    if (files.length === 0) throw new RemoteError('workspace-git/nothing-staged', 'the index matches HEAD, so there is nothing to draft', {})
    const prompt = this.commitPrompt(files, patch.stdout, branch)
    // "provider/model" names the drafting model; anything else that is not blank is refused before a child starts.
    const route = this.config.commitDraftModel.get().trim()
    const slash = route.indexOf('/')
    if (route !== '' && (slash <= 0 || slash === route.length - 1)) throw this.draftUnavailable('model')
    const draftModel = slash <= 0 ? {} : { agentOptions: { provider: route.slice(0, slash), model: route.slice(slash + 1) } }
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(this.config.commitDraftTimeoutMs)])
    let activation: SubagentActivation | undefined
    try {
      activation = await subagents.startActivation({
        provider: this.config.commitDraftProvider,
        label: 'workspace-git:commit-draft',
        delivery: 'caller',
        signal: deadline,
        parent,
        agentPreset: this.config.commitDraftPreset,
        ...draftModel,
        prompt: [{ type: 'text', text: prompt }],
      })
      const result = await activation.result
      if (result.stopReason !== 'completed') {
        throw this.draftFailed(result.diagnostic === undefined ? result.stopReason : result.stopReason + ': ' + result.diagnostic)
      }
      const message = result.output
        .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
        .map(block => block.text)
        .join('')
        .trim()
        .replace(/^```[a-z]*\n([\s\S]*?)\n?```$/i, '$1')
        .trim()
      if (message.length === 0) throw this.draftFailed('the child returned no message')
      return { message, childSessionId: String(activation.childId) }
    } finally {
      await activation?.dispose()
    }
  }

  /** The prompt for the commit draft: the configured template over the staged file list, the truncated patch, and the branch. */
  private commitPrompt(files: readonly PorcelainEntry[], patch: string, branch: string): string {
    const listing = files.map(file => file.status + ' ' + file.path + (file.oldPath === undefined ? '' : ' (from ' + file.oldPath + ')')).join('\n')
    const limit = this.config.commitDraftMaxPatchBytes
    const body = Buffer.byteLength(patch, 'utf8') <= limit ? patch : Buffer.from(patch, 'utf8').subarray(0, limit).toString('utf8') + '\n… (truncated)'
    return this.config.commitDraftPrompt.get()
      .replaceAll('{stagedFiles}', listing)
      .replaceAll('{stagedPatch}', body)
      .replaceAll('{branch}', branch)
  }

  /**
   * Fail with the dedicated code when no child can draft: the feature is off or its prompt is blank,
   * a service is missing, or the Session has no live Agent.
   */
  private draftUnavailable(reason: 'disabled' | 'no-service' | 'no-agent' | 'model'): RemoteError {
    return new RemoteError('workspace-git/commit-draft-unavailable', 'the commit draft cannot run: ' + reason, { reason })
  }

  /** Fail with the dedicated code when the drafting child did not return a usable message. */
  private draftFailed(detail: string): RemoteError {
    return new RemoteError('workspace-git/commit-draft-failed', 'the commit draft failed: ' + detail, { detail })
  }


  /**
   * List the files the Session's latest completed turn changed inside the
   * workspace. Only live Sessions that recorded a turn answer with paths.
   * @param request - the workspace and the Session whose last turn is read.
   * @param signal - cancels the read before it starts.
   * @returns the turn, its changed paths inside the workspace, and the Session directory they were recorded against.
   */
  @Remote
  async turnPaths(request: WorkspaceGitTurnPathsRequest, signal: AbortSignal): Promise<WorkspaceGitTurnPaths> {
    signal.throwIfAborted()
    const root = this.workspacePath(request.workspaceId)
    const session = this.ctx.get('sessions')?.get(request.sessionId as never)
    if (session === undefined) throw new RemoteError('workspace-git/unknown-session', 'the Session is not live on this Host: ' + JSON.stringify(request.sessionId), { sessionId: request.sessionId })
    const changes = this.ctx.get('workspaceChanges')
    const events = session.ownEvents()
    const announced = events.findLast(event => event.type === 'workspace/changes')
    const summary = changes !== undefined && announced !== undefined ? changes.summary(session.id, announced.seq) : undefined
    if (summary === undefined) return { paths: [], cwd: session.header.cwd ?? '' }
    return {
      turn: summary.turn,
      cwd: summary.cwd,
      // Paths are relative to the Session's working directory; files above the workspace root do not belong to this repository view.
      paths: summary.files.flatMap((file) => {
        const absolute = isAbsolute(file.path) ? file.path : resolve(summary.cwd, file.path)
        const inside = relative(root, absolute)
        return inside.startsWith('..' + sep) || inside === '..' || isAbsolute(inside) ? [] : [inside.split(sep).join('/')]
      }),
    }
  }

  /**
   * List the current branch's most recent commits, for the committed-changes scope.
   * @param request - the workspace whose repository is read.
   * @param signal - cancels the git invocation.
   * @returns up to `historyLimit` commits, newest first; empty in a repository without commits.
   */
  @Remote
  async log(request: { readonly workspaceId: string }, signal: AbortSignal): Promise<WorkspaceGitLog> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const result = await this.run(cwd, ['log', '-n', String(this.config.historyLimit.get()), '--format=%H%x1f%s%x1f%aI%x1e'], signal)
    if (result.exitCode !== 0) throw this.failure('log', result)
    const items: { commit: string; summary: string; time: string }[] = []
    for (const record of result.stdout.split('\x1e')) {
      const fields = record.trim().split('\x1f')
      const commit = fields[0]
      if (commit === undefined || commit === '') continue
      items.push({ commit, summary: fields[1] ?? '', time: fields[2] ?? '' })
    }
    return { items }
  }

  /**
   * List the repository's local and remote-tracking branches for the base picker.
   * @param request - the workspace whose repository is read.
   * @param signal - cancels the git invocations.
   * @returns the current branch and every branch ref in ref order.
   */
  @Remote
  async branches(request: { readonly workspaceId: string }, signal: AbortSignal): Promise<WorkspaceGitBranches> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const current = await this.branchName(cwd, signal)
    const refs = await this.run(cwd, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes'], signal)
    if (refs.exitCode !== 0) throw this.failure('for-each-ref', refs)
    const items = refs.stdout.split('\n').filter(line => line.length > 0 && !line.endsWith('/HEAD')).map((ref) => {
      const remote = ref.startsWith('refs/remotes/')
      return { name: ref.slice(remote ? 'refs/remotes/'.length : 'refs/heads/'.length), remote }
    })
    return { current, items }
  }

  /**
   * Compare one listed file's working-tree content against a base ref (HEAD unless named).
   * @param request - the workspace, the listed file's path, and an optional base ref.
   * @param signal - cancels the git invocations.
   * @returns the file's unified hunks and raw patch, or its binary or oversized marker.
   */
  @Remote
  async diff(
    request: { readonly workspaceId: string; readonly path: string; readonly base?: string | undefined },
    signal: AbortSignal,
  ): Promise<WorkspaceGitFileDiff> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const base = request.base ?? 'HEAD'
    if (request.base !== undefined) this.assertBase(request.base, await this.run(cwd, ['rev-parse', '--verify', '--quiet', request.base + '^{commit}'], signal))
    const listed = request.base === undefined
      ? await this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '--', request.path], signal)
      : await this.run(cwd, ['diff', '--name-status', '-z', base, '--', '--', request.path], signal)
    if (listed.exitCode !== 0) throw this.failure('status', listed)
    const record = parsePorcelain(listed.stdout).find(entry => entry.path === request.path)
      ?? parseNameStatus(listed.stdout).find(entry => entry.path === request.path)
    if (record === undefined) {
      throw new RemoteError('workspace-git/unknown-file', 'the status does not list ' + JSON.stringify(request.path), {
        path: request.path,
      })
    }
    if (record.status === 'untracked') {
      const content = await readUntrackedLines(join(cwd, request.path), this.config.maxUntrackedBytes.get())
      if (content === undefined) return { kind: 'oversized', path: request.path }
      const added = content.map(line => '+' + line).join('\n')
      return { kind: 'text', path: request.path, patch: '--- /dev/null\n+++ ' + request.path + '\n@@ -1,0 +1,' + content.length + ' @@\n' + added + '\n', hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: content.length, lines: content.map(line => '+' + line) }] }
    }
    const body = await this.run(cwd, ['diff', base, '--unified=3', '--', '--', request.path], signal)
    if (body.exitCode !== 0) throw this.failure('diff', body)
    const at = body.stdout.indexOf('@@')
    const hunks = parseUnifiedDiff(at >= 0 ? body.stdout.slice(at) : body.stdout)
    if (hunks.length === 0) return { kind: 'binary', path: request.path }
    return { kind: 'text', path: request.path, hunks, patch: body.stdout }
  }

  /**
   * Stage exactly the listed hunks of one tracked file's change against HEAD, so a
   * file can be staged hunk by hunk; hunks that touch lines the index already
   * changed are refused by git apply with its own message.
   * @param request - the workspace, a listed tracked path, and the zero-based positions of the hunks in its diff against HEAD.
   * @param signal - cancels the git invocations.
   * @returns the workspace's snapshot after the stage.
   */
  @Remote
  async stageHunks(request: WorkspaceGitHunksRequest, signal: AbortSignal): Promise<WorkspaceGitSnapshot> {
    const patch = await this.hunkPatch(request, signal)
    const cwd = this.workspacePath(request.workspaceId)
    const applied = await this.run(cwd, ['apply', '--cached', '--recount', '--whitespace=nowarn', '-'], signal, patch)
    if (applied.exitCode !== 0) throw this.failure('apply --cached', applied)
    return this.status({ workspaceId: request.workspaceId }, signal)
  }

  /**
   * Reverse exactly the listed hunks of one tracked file's change against HEAD in the
   * working tree; the index and the file's other hunks stay as they are.
   * @param request - the workspace, a listed tracked path, and the zero-based positions of the hunks in its diff against HEAD.
   * @param signal - cancels the git invocations.
   * @returns the workspace's snapshot after the reversal.
   */
  @Remote
  async discardHunks(request: WorkspaceGitHunksRequest, signal: AbortSignal): Promise<WorkspaceGitSnapshot> {
    const patch = await this.hunkPatch(request, signal)
    const cwd = this.workspacePath(request.workspaceId)
    const reversed = await this.run(cwd, ['apply', '--reverse', '--recount', '--whitespace=nowarn', '-'], signal, patch)
    if (reversed.exitCode !== 0) throw this.failure('apply --reverse', reversed)
    return this.status({ workspaceId: request.workspaceId }, signal)
  }

  /**
   * The patch of the listed hunks of one tracked file's change against HEAD, the diff the page shows.
   * @param request - the workspace, the listed path, and the hunks to select.
   * @param signal - cancels the git invocations.
   * @returns a patch holding the file header and exactly the listed hunks.
   */
  private async hunkPatch(request: WorkspaceGitHunksRequest, signal: AbortSignal): Promise<string> {
    const cwd = this.workspacePath(request.workspaceId)
    this.assertRepository(request.workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    const listed = await this.run(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '--', request.path], signal)
    if (listed.exitCode !== 0) throw this.failure('status', listed)
    const record = parsePorcelain(listed.stdout).find(entry => entry.path === request.path)
    if (record === undefined) throw this.unknownFile(request.path)
    if (record.conflicted === true) throw this.hunkConflict(request.path, 'conflict')
    if (record.status === 'untracked') throw this.hunkConflict(request.path, 'untracked')
    const body = await this.run(cwd, ['--literal-pathspecs', 'diff', 'HEAD', '--unified=3', '--', request.path], signal)
    if (body.exitCode !== 0) throw this.failure('diff', body)
    const patch = selectHunks(body.stdout, request.hunks)
    if (patch === undefined) throw this.hunkConflict(request.path, 'unknown-hunk')
    return patch
  }

  /** Fail with the dedicated code when a path or hunk list cannot be staged or reversed hunk by hunk. */
  private hunkConflict(path: string, reason: 'untracked' | 'conflict' | 'unknown-hunk'): RemoteError {
    return new RemoteError('workspace-git/hunk-conflict', 'the hunks of ' + JSON.stringify(path) + ' cannot be selected: ' + reason, {
      path, reason,
    })
  }


  /** Fail with the dedicated code for a path the status does not list. */
  private unknownFile(path: string): RemoteError {
    return new RemoteError('workspace-git/unknown-file', 'the status does not list ' + JSON.stringify(path), { path })
  }

  /** Fail with the dedicated code for a blank or oversized commit message. */
  private invalidMessage(reason: 'empty' | 'oversized'): RemoteError {
    return new RemoteError('workspace-git/invalid-commit-message', 'the commit message is ' + reason, {
      reason, limit: this.config.maxCommitMessageBytes,
    })
  }

  /** Resolve one registered workspace's directory, failing loud for an unknown id. */
  private workspacePath(workspaceId: string): string {
    const workspace = this.ctx.workspaceRegistry.list().find(entry => String(entry.id) === workspaceId)
    if (workspace === undefined) {
      throw new RemoteError('workspace-git/unknown-workspace', 'no registered workspace ' + JSON.stringify(workspaceId), {
        workspaceId,
      })
    }
    return workspace.path
  }

  /** Read the current branch's name; a detached HEAD reports an empty string. */
  private async branchName(cwd: string, signal: AbortSignal): Promise<string> {
    const result = await this.run(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'], signal)
    const value = result.stdout.trim()
    return result.exitCode === 0 && value !== 'HEAD' ? value : ''
  }

  /** Fail with the dedicated code when the workspace directory is not inside a git repository. */
  private assertRepository(workspaceId: string, probe: CommandResult): void {
    if (probe.exitCode === 0 && probe.stdout.trim() === 'true') return
    if (probe.exitCode !== 0 && /not a git repository/i.test(probe.stderr)) {
      throw new RemoteError('workspace-git/not-repository', 'the workspace directory is not inside a git repository', {
        workspaceId,
      })
    }
    if (probe.exitCode !== 0) throw this.failure('rev-parse', probe)
  }

  /** Fail with the dedicated code when a named base ref does not resolve to a commit. */
  private assertBase(base: string, probe: CommandResult): void {
    if (probe.exitCode === 0) return
    throw new RemoteError('workspace-git/unknown-base', 'the base ref does not resolve: ' + JSON.stringify(base), { base })
  }

  /** Read the branch's upstream name and its behind/ahead counts against the remote-tracking ref; undefined without an upstream. */
  private async upstreamOf(cwd: string, signal: AbortSignal): Promise<{ name: string; ahead: number; behind: number } | undefined> {
    const tracked = await this.run(cwd, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], signal)
    if (tracked.exitCode !== 0) return undefined
    const counts = await this.run(cwd, ['rev-list', '--left-right', '--count', '@{u}...HEAD'], signal)
    if (counts.exitCode !== 0) return undefined
    // The left column counts commits only the upstream has, the right only HEAD has.
    const pair = /^(\d+)\s+(\d+)$/.exec(counts.stdout.trim())
    return pair === null ? undefined : { name: tracked.stdout.trim(), behind: Number(pair[1]), ahead: Number(pair[2]) }
  }

  /**
   * Run one network git command alone for its workspace, then read the snapshot.
   * The network timeout applies and no credential prompt is offered.
   */
  private async sync(workspaceId: string, args: readonly string[], signal: AbortSignal): Promise<WorkspaceGitSyncOutcome> {
    const cwd = this.workspacePath(workspaceId)
    this.assertRepository(workspaceId, await this.run(cwd, ['rev-parse', '--is-inside-work-tree'], signal))
    if (this.syncing.has(workspaceId)) throw new RemoteError('workspace-git/busy', 'a fetch, pull, or push is already running for this workspace', { workspaceId })
    this.syncing.add(workspaceId)
    try {
      const result = await this.execute(cwd, args, { signal, timeoutMs: this.config.networkTimeoutMs, env: { GIT_TERMINAL_PROMPT: '0' } })
      if (result.exitCode !== 0) throw this.failure(args[0] ?? 'sync', result)
      const snapshot = await this.status({ workspaceId }, signal)
      return { snapshot, output: (result.stderr.trim() + String.fromCharCode(10) + result.stdout.trim()).trim() }
    } finally {
      this.syncing.delete(workspaceId)
    }
  }

  /** Hash the empty tree, the comparison base of a repository without commits. */
  private async emptyTree(cwd: string, signal: AbortSignal): Promise<string> {
    const result = await this.run(cwd, ['hash-object', '-t', 'tree', '--stdin'], signal, '')
    return result.stdout.trim()
  }

  /** Read HEAD's commit id; an empty repository reports an empty string. */
  private async revParseHead(cwd: string, signal: AbortSignal): Promise<string> {
    const result = await this.run(cwd, ['rev-parse', 'HEAD'], signal)
    return result.exitCode === 0 ? result.stdout.trim() : ''
  }

  /** Run one bounded git command through the subprocess seam; `stdin` feeds the command when given. */
  private async run(cwd: string, args: readonly string[], signal: AbortSignal, stdin?: string): Promise<CommandResult> {
    return this.execute(cwd, args, { signal, timeoutMs: this.config.timeoutMs.get(), ...(stdin === undefined ? {} : { stdin }) })
  }

  /** One command's execution controls: the deadline, the stdin text, and environment layered over the scrubbed ambient one. */
  private async execute(cwd: string, args: readonly string[], options: {
    readonly signal: AbortSignal
    readonly timeoutMs: number
    readonly stdin?: string
    readonly env?: Readonly<Record<string, string>>
  }): Promise<CommandResult> {
    const { signal, timeoutMs, stdin } = options
    const bounded = boundedSignal(signal, timeoutMs)
    const resolved = await this.ctx.subprocess.resolveExecutable(this.config.gitExecutable.get(), undefined, bounded)
    const handle = this.ctx.subprocess.spawn({
      argv: [resolved, ...args],
      cwd,
      ...(options.env === undefined ? {} : { env: { ...options.env } }),
      stdio: {
        stdin: stdin === undefined ? 'ignore' : { data: stdin },
        stdout: { maxBytes: this.config.maxOutputBytes, spill: { maxBytes: this.config.maxOutputBytes } },
        stderr: { maxBytes: this.config.maxOutputBytes },
      },
      graceMs: this.config.graceMs,
      signal: bounded,
    })
    const done = await handle.done
    const stdout = readCollected(handle.collected.stdout)
    const stderr = readCollected(handle.collected.stderr)
    return {
      stdout: stdout.text,
      stderr: stderr.text,
      truncated: stdout.truncated,
      exitCode: done.exitCode,
    }
  }

  /** Convert a non-zero git exit into the namespace's error vocabulary. */
  private failure(operation: string, result: CommandResult): RemoteError {
    const detail = result.stderr.trim() || result.stdout.trim() || 'exit code ' + String(result.exitCode ?? 'unknown')
    if (/not found|no such file|resolveExecutable|ENOENT/i.test(detail)) {
      return new RemoteError('workspace-git/cli-missing', 'the git executable is not available on the Host: ' + detail, {
        executable: this.config.gitExecutable.get(),
      })
    }
    return new RemoteError('workspace-git/command-failed', 'git ' + operation + ' failed: ' + detail, {
      operation, detail,
    })
  }
}

export default WorkspaceGit
