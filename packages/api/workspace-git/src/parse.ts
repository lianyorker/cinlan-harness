/** porcelain -z and numstat -z parsing for the uncommitted snapshot. */

import type { WorkspaceGitChange, WorkspaceGitStatus } from './types.ts'

/** Map one porcelain status column code to its change kind; unmerged and type-change codes read as follows. */
function changeOf(code: string): WorkspaceGitChange | undefined {
  if (code === 'A') return 'added'
  if (code === 'M' || code === 'T') return 'modified'
  if (code === 'D') return 'deleted'
  if (code === 'R' || code === 'C') return 'renamed'
  return undefined
}

/** Map porcelain XY codes to the wire status; X is the HEAD column, Y the worktree column. */
function statusOf(x: string, y: string): WorkspaceGitStatus {
  if (x === '?' && y === '?') return 'untracked'
  if (x === 'A' || y === 'A') return 'added'
  if (x === 'D' || y === 'D') return 'deleted'
  if (x === 'R' || y === 'R') return 'renamed'
  return 'modified'
}

/** One raw porcelain record after NUL splitting. */
export interface PorcelainEntry {
  readonly status: WorkspaceGitStatus
  readonly path: string
  /** For renames/copies, git emits `old -> new` in one field. */
  readonly oldPath?: string
  /** The index column's change against HEAD; absent when the index matches HEAD. */
  readonly index?: WorkspaceGitChange
  /** The worktree column's change against the index; absent when the working tree matches the index. */
  readonly worktree?: WorkspaceGitChange
  /** Present when either column reports the path unmerged. */
  readonly conflicted?: true
}

/** The unmerged member one pair of porcelain codes yields; absent outside a conflict. */
function conflictOf(x: string, y: string): { conflicted?: true } {
  return x === 'U' || y === 'U' ? { conflicted: true } : {}
}

/** The index member one porcelain X code yields; absent for an index that matches HEAD. */
function stagedOf(x: string): { index?: WorkspaceGitChange } {
  const index = changeOf(x)
  return index === undefined ? {} : { index }
}

/** The worktree member one porcelain Y code yields; absent for a working tree that matches the index. */
function unstagedOf(y: string): { worktree?: WorkspaceGitChange } {
  const worktree = changeOf(y)
  return worktree === undefined ? {} : { worktree }
}

/**
 * Parse `git status --porcelain=v1 -z` output into entries.
 * @param stdout - the raw NUL-delimited porcelain output.
 * @returns entries in git's order; renames split into old and new paths.
 */
export function parsePorcelain(stdout: string): readonly PorcelainEntry[] {
  const fields = stdout.split('\0').filter(field => field.length > 0)
  const entries: PorcelainEntry[] = []
  for (const field of fields) {
    const x = field.charAt(0)
    const y = field.charAt(1)
    if (x === '?' && y === '?') {
      // An untracked file is a new file the index does not carry yet.
      entries.push({ status: 'untracked', path: field.slice(3), worktree: 'added' })
      continue
    }
    if (x === 'R' || x === 'C') {
      const separator = field.indexOf(' -> ', 3)
      if (separator > 0) {
        entries.push({
          status: statusOf(x, y), path: field.slice(separator + 4), oldPath: field.slice(3, separator),
          ...stagedOf(x), ...unstagedOf(y), ...conflictOf(x, y),
        })
        continue
      }
    }
    entries.push({ status: statusOf(x, y), path: field.slice(3), ...stagedOf(x), ...unstagedOf(y), ...conflictOf(x, y) })
  }
  return entries
}

/**
 * Parse `git diff --name-status -z` output into entries.
 * @param stdout - the raw NUL-delimited name-status output.
 * @returns entries in diff order; renames carry both paths.
 */
export function parseNameStatus(stdout: string): readonly PorcelainEntry[] {
  const fields = stdout.split('\0').filter(field => field.length > 0)
  const entries: PorcelainEntry[] = []
  let index = 0
  while (index < fields.length) {
    const code = fields[index] ?? ''
    index += 1
    const letter = code.charAt(0)
    if (letter === 'R' || letter === 'C') {
      const oldPath = fields[index] ?? ''
      const path = fields[index + 1]
      index += 2
      if (path === undefined) break
      entries.push({ status: 'renamed', path, oldPath })
      continue
    }
    const path = fields[index]
    index += 1
    if (path === undefined) break
    entries.push({ status: statusOf(letter === 'A' ? 'A' : letter === 'D' ? 'D' : 'M', ' '), path })
  }
  return entries
}

/** Parse one numstat count cell; git reports binary files as `-`. */
function numstatCount(value: string): number | undefined {
  if (value === '-') return undefined
  const count = Number.parseInt(value, 10)
  return Number.isFinite(count) ? count : undefined
}

/**
 * Parse `git diff --numstat -z` output into an added/deleted map keyed by path.
 * @param stdout - the raw NUL-delimited numstat output.
 * @returns per-path line counts; untracked files never appear here.
 */
export function parseNumstat(stdout: string): Map<string, { readonly added?: number | undefined; readonly deleted?: number | undefined }> {
  const stats = new Map<string, { readonly added?: number | undefined; readonly deleted?: number | undefined }>()
  const fields = stdout.split('\0').filter(field => field.length > 0)
  for (const field of fields) {
    const firstTab = field.indexOf('\t')
    if (firstTab <= 0) continue
    const secondTab = field.indexOf('\t', firstTab + 1)
    if (secondTab <= 0) continue
    const path = field.slice(secondTab + 1)
    if (path.length === 0) continue
    const added = numstatCount(field.slice(0, firstTab))
    const deleted = numstatCount(field.slice(firstTab + 1, secondTab))
    const next: { added?: number; deleted?: number } = {}
    const prior = stats.get(path)
    if (added !== undefined) next.added = added
    else if (prior?.added !== undefined) next.added = prior.added
    if (deleted !== undefined) next.deleted = deleted
    else if (prior?.deleted !== undefined) next.deleted = prior.deleted
    stats.set(path, next)
  }
  return stats
}


/** One hunk as `git diff --unified=3` prints it, before the wire type names it. */
export interface RawHunk {
  readonly oldStart: number
  readonly oldLines: number
  readonly newStart: number
  readonly newLines: number
  readonly lines: string[]
}

/**
 * Parse one `git diff --unified=3` output into hunks.
 * @param stdout - the raw unified diff body without the file header.
 * @returns hunks in order; each line keeps its prefix.
 */
export function parseUnifiedDiff(stdout: string): readonly RawHunk[] {
  const hunks: RawHunk[] = []
  let current: RawHunk | undefined
  for (const line of stdout.split('\n')) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (header !== null) {
      current = {
        oldStart: Number(header[1]),
        oldLines: header[2] === undefined ? 1 : Number(header[2]),
        newStart: Number(header[3]),
        newLines: header[4] === undefined ? 1 : Number(header[4]),
        lines: [],
      }
      hunks.push(current)
      continue
    }
    if (current !== undefined && (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ') || line.startsWith('\\'))) {
      current.lines.push(line)
    }
  }
  return hunks
}
/**
 * Select hunks from one file's unified diff: the file header plus exactly the
 * listed hunks, in patch order.
 * @param patch - the raw `git diff` output of one file.
 * @param hunks - zero-based positions of the hunks to keep.
 * @returns the partial patch for `git apply`, or undefined when the diff has no hunks or a position is out of range.
 */
export function selectHunks(patch: string, hunks: readonly number[]): string | undefined {
  const lines = patch.split('\n')
  const starts: number[] = []
  for (let index = 0; index < lines.length; index += 1) {
    if ((lines[index] ?? '').startsWith('@@ ')) starts.push(index)
  }
  if (starts.length === 0 || hunks.length === 0) return undefined
  if (hunks.some(hunk => !Number.isInteger(hunk) || hunk < 0 || hunk >= starts.length)) return undefined
  const out = lines.slice(0, starts[0])
  for (const hunk of [...new Set(hunks)].sort((left, right) => left - right)) {
    const start = starts[hunk] ?? 0
    const end = starts[hunk + 1] ?? lines.length
    out.push(...lines.slice(start, end))
  }
  // git apply reads a patch through its last newline; the split leaves one empty tail at most.
  return out.join('\n').replace(/\n+$/, '') + '\n'
}
