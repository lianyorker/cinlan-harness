/**
 * The workspace-git tab: the Codex-style changes view of the viewed Session's
 * workspace directory. The working tree's live uncommitted state renders as a
 * file tree beside the selected file's diff, with a switchable comparison base,
 * syntax highlighting, word-level change marks, unified or split hunks, and
 * copy/open actions. Every open and refresh reads the Host's fresh git state.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { WorkspaceGitBranches, WorkspaceGitCommit, WorkspaceGitCommitDraft, WorkspaceGitEntry, WorkspaceGitFileDiff, WorkspaceGitHunk, WorkspaceGitLog, WorkspaceGitSnapshot, WorkspaceGitSyncOutcome, WorkspaceGitTurnPaths } from '@cinlan/clh-api-workspace-git/types'
import type { HighlightSpan } from '@cinlan/clh-client-ui-primitives/client'
import {
  FileTypeIcon,
  IconBranchOutlineRegular,
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular,
  IconCompareSplitOutlineRegular,
  IconCopyOutlineRegular,
  IconEyeOffOutlineRegular,
  IconEyeOutlineRegular,
  IconNowrapFillRegular,
  IconEllipsisOutlineRegular,
  IconPanelLeftOutlineRegular,
  IconPlusOutlineRegular,
  IconRefreshOutlineRegular, IconWrapFillRegular, Menu, Tooltip, languageForPath, useCodeHighlighter,
} from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import { fileAddressFor } from '@cinlan/clh-util-workspace-path'
import { readViewed, viewedKey, type WorkspaceGitView } from './workspace-git-prefs.ts'
import { NS } from './locales.ts'
import css from './WorkspaceGitTab.module.css'

type Translate = (key: never, vars?: Record<string, unknown>) => string

/** Remote reads and the workspace resolution supplied by the registration. */
export interface WorkspaceGitInjected {
  hooks: {
    /** The generated-file filter's stored default. */
    hideGenerated: ObservableSnapshot<boolean>
    /** The file tree column's stored width in pixels. */
    treeWidth: ObservableSnapshot<number>
    /** The diff view the page opens with. */
    defaultView: ObservableSnapshot<WorkspaceGitView>
    /** Whether long diff lines wrap by default. */
    defaultWrap: ObservableSnapshot<boolean>
    /** Whether a commit is followed by a push hint while the branch is ahead of its upstream. */
    pushHint: ObservableSnapshot<boolean>
  }
  /** Store the file tree column's width. @param width - column width in pixels. */
  readonly setTreeWidth: (width: number) => void
  /** Read the workspace's live uncommitted snapshot against a base (`HEAD` when absent). */
  readonly loadStatus: (workspaceId: string, base: string | undefined) => Promise<WorkspaceGitSnapshot>
  /** Read one listed file's unified diff against a base. */
  readonly loadDiff: (workspaceId: string, path: string, base: string | undefined) => Promise<WorkspaceGitFileDiff>
  /** List the repository's branches for the base picker. */
  readonly loadBranches: (workspaceId: string) => Promise<WorkspaceGitBranches>
  /** List the current branch's most recent commits for the committed-changes scope. */
  readonly loadLog: (workspaceId: string) => Promise<WorkspaceGitLog>
  /** Stage the listed paths' working-tree changes; resolves to the refreshed HEAD snapshot. */
  readonly stage: (workspaceId: string, paths: readonly string[]) => Promise<WorkspaceGitSnapshot>
  /** Unstage the listed paths' index changes; resolves to the refreshed HEAD snapshot. */
  readonly unstage: (workspaceId: string, paths: readonly string[]) => Promise<WorkspaceGitSnapshot>
  /** Read the files the Session's latest completed turn changed inside the workspace. */
  readonly loadTurnPaths: (workspaceId: string, sessionId: string) => Promise<WorkspaceGitTurnPaths>
  /** Fetch, pull, or push; resolves to the refreshed snapshot and git's own output. */
  readonly sync: (workspaceId: string, action: 'fetch' | 'pull' | 'push') => Promise<WorkspaceGitSyncOutcome>
  /** Discard the listed paths' working-tree changes; resolves to the refreshed HEAD snapshot. */
  readonly discard: (workspaceId: string, paths: readonly string[]) => Promise<WorkspaceGitSnapshot>
  /** Stage exactly the listed hunks of one tracked file's change against HEAD; resolves to the refreshed HEAD snapshot. */
  readonly stageHunks: (workspaceId: string, path: string, hunks: readonly number[]) => Promise<WorkspaceGitSnapshot>
  /** Reverse exactly the listed hunks in the working tree; resolves to the refreshed HEAD snapshot. */
  readonly discardHunks: (workspaceId: string, path: string, hunks: readonly number[]) => Promise<WorkspaceGitSnapshot>
  /** Draft a commit message for the staged changes through the Session's no-tool child; nothing is committed. */
  readonly draftCommit: (workspaceId: string, sessionId: string) => Promise<WorkspaceGitCommitDraft>
  /** Commit the staged changes with the message. */
  readonly commit: (workspaceId: string, message: string) => Promise<WorkspaceGitCommit>
  /** The workspace the viewed Session belongs to; undefined when unresolvable. */
  readonly workspaceOf: (sessionId: string) => { readonly workspaceId: string; readonly path: string } | undefined
}

/** Full props of the workspace-git tab. */
export type WorkspaceGitTabProps =
  PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<typeof NS>
  & InjectFace<WorkspaceGitInjected>


const VIEW_MODES = ['auto', 'unified', 'split'] as const
type ViewMode = typeof VIEW_MODES[number]

/** Width of one element, kept current through a ResizeObserver; 0 before the first measure. */
function useElementWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (element === null) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry !== undefined) setWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])
  return [ref, width]
}

/** Below this diff-pane width the auto view falls back to unified; a stacked split reads as duplication. */
const SPLIT_MIN_WIDTH = 520

/** Files a stacked diff list may hold; more read better one at a time. */
const STACK_MAX_FILES = 5

/** Estimated diff lines a stacked list may hold: a few screens of the diff column. */
const STACK_MAX_LINES = 150

/** Diff-column width a stacked list needs; a narrower column wraps long lines until it turns unreadable. */
const STACK_MIN_WIDTH = 900

/** The diff column's narrowest width in pixels; the tree never takes more than the rest of the pane. */
const DIFF_MIN_WIDTH = 360

/** The file tree column's narrowest and widest width in pixels, set by dragging the splitter. */
const TREE_MIN_WIDTH = 180
const TREE_MAX_WIDTH = 900

/** Lines a file contributes beyond its counts: three context lines around each of two hunks. */
const STACK_CONTEXT_LINES = 6


/** Path patterns of build and tooling output nobody reviews line by line. */
const GENERATED_PATTERNS: readonly RegExp[] = [
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|Cargo\.lock|poetry\.lock|flake\.lock)$/,
  /(^|\/)(dist|build|out|target|node_modules|\.next|\.turbo|coverage)\//,
  /(^|\/)lib\/[^/]+\.js$/,
  /\.min\.(js|css|mjs)$/,
  /\.(generated|gen|g)\.[^/]+$/,
  /\.pb\.go$/, /\.snap$/, /(^|\/)__snapshots__\//,
]

/** Whether a path is build or tooling output. */
function isGenerated(path: string): boolean {
  return GENERATED_PATTERNS.some(pattern => pattern.test(path))
}

/** ---- file tree ---- */

interface TreeDir { readonly kind: 'dir'; readonly name: string; readonly path: string; readonly children: TreeNode[] }
interface TreeFile { readonly kind: 'file'; readonly name: string; readonly path: string; readonly entry: WorkspaceGitEntry }
type TreeNode = TreeDir | TreeFile

/** Nest flat entries into a directory tree; directories sort before files, both alphabetically. */
function buildTree(entries: readonly WorkspaceGitEntry[]): TreeNode[] {
  const root: TreeNode[] = []
  for (const entry of [...entries].sort((left, right) => left.path.localeCompare(right.path))) {
    const parts = entry.path.split('/')
    let level = root
    for (let depth = 0; depth < parts.length - 1; depth += 1) {
      const dirPath = parts.slice(0, depth + 1).join('/')
      let dir = level.find((node): node is TreeDir => node.kind === 'dir' && node.path === dirPath)
      if (dir === undefined) {
        dir = { kind: 'dir', name: parts[depth] ?? dirPath, path: dirPath, children: [] }
        level.push(dir)
      }
      level = dir.children
    }
    level.push({ kind: 'file', name: parts[parts.length - 1] ?? entry.path, path: entry.path, entry })
  }
  const sort = (nodes: TreeNode[]): void => {
    nodes.sort((left, right) => left.kind === right.kind ? left.name.localeCompare(right.name) : left.kind === 'dir' ? -1 : 1)
    for (const node of nodes) { if (node.kind === 'dir') sort(node.children) }
  }
  sort(root)
  return root
}

/** Count the files under one tree node. */
function countFiles(node: TreeNode): number {
  if (node.kind === 'file') return 1
  return node.children.reduce((sum, child) => sum + countFiles(child), 0)
}

/** ---- diff model ---- */

interface Segment { readonly text: string; readonly changed: boolean }
interface DiffLine { readonly kind: 'added' | 'deleted' | 'context'; readonly oldNo: string; readonly newNo: string; readonly segments: readonly Segment[] }
interface Pair { readonly left: DiffLine | undefined; readonly right: DiffLine | undefined }

/** Split one line into its unchanged/changed segments against a counterpart. */
function markChanged(line: string, other: string | undefined): Segment[] {
  if (other === undefined) return [{ text: line, changed: false }]
  let start = 0
  while (start < line.length && start < other.length && line[start] === other[start]) start += 1
  let endLine = line.length
  let endOther = other.length
  while (endLine > start && endOther > start && line[endLine - 1] === other[endOther - 1]) { endLine -= 1; endOther -= 1 }
  if (start === endLine) return [{ text: line, changed: false }]
  return [
    { text: line.slice(0, start), changed: false },
    { text: line.slice(start, endLine), changed: true },
    { text: line.slice(endLine), changed: false },
  ].filter(segment => segment.text.length > 0)
}

/** Pair deleted and added runs of one hunk so word-level marks and split view align them. */
function pairHunk(hunk: WorkspaceGitHunk): Pair[] {
  const lines = hunk.lines
  const pairs: Pair[] = []
  let oldLine = hunk.oldStart
  let newLine = hunk.newStart
  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    const mark = line.charAt(0)
    const text = line.slice(1)
    if (mark === '-') {
      let deletions = 0
      while ((lines[index + deletions] ?? '').startsWith('-')) deletions += 1
      let additions = 0
      while ((lines[index + deletions + additions] ?? '').startsWith('+')) additions += 1
      const paired = Math.min(deletions, additions)
      for (let offset = 0; offset < paired; offset += 1) {
        const oldText = (lines[index + offset] ?? '').slice(1)
        const newText = (lines[index + deletions + offset] ?? '').slice(1)
        pairs.push({
          left: { kind: 'deleted', oldNo: String(oldLine), newNo: '', segments: markChanged(oldText, newText) },
          right: { kind: 'added', oldNo: '', newNo: String(newLine), segments: markChanged(newText, oldText) },
        })
        oldLine += 1
        newLine += 1
      }
      for (let offset = paired; offset < deletions; offset += 1) {
        pairs.push({ left: { kind: 'deleted', oldNo: String(oldLine), newNo: '', segments: [{ text: (lines[index + offset] ?? '').slice(1), changed: false }] }, right: undefined })
        oldLine += 1
      }
      for (let offset = paired; offset < additions; offset += 1) {
        pairs.push({ left: undefined, right: { kind: 'added', oldNo: '', newNo: String(newLine), segments: [{ text: (lines[index + deletions + offset] ?? '').slice(1), changed: false }] } })
        newLine += 1
      }
      index += deletions + additions
      continue
    }
    const context: DiffLine = { kind: 'context', oldNo: String(oldLine), newNo: String(newLine), segments: [{ text, changed: false }] }
    if (mark === '+') pairs.push({ left: undefined, right: { kind: 'added', oldNo: '', newNo: String(newLine), segments: [{ text, changed: false }] } })
    else if (mark === '-') pairs.push({ left: { kind: 'deleted', oldNo: String(oldLine), newNo: '', segments: [{ text, changed: false }] }, right: undefined })
    else pairs.push({ left: context, right: context })
    if (mark !== '+') oldLine += 1
    if (mark !== '-') newLine += 1
    index += 1
  }
  return pairs
}

/** Split highlighted tokens at segment boundaries and flag the changed ones. */
function tokensFor(highlighter: (code: string) => HighlightSpan[][] | undefined, segments: readonly Segment[]): { text: string; style: HighlightSpan['style']; changed: boolean }[] {
  const text = segments.map(segment => segment.text).join('')
  const spans = highlighter(text)?.[0]
  const bounds: { start: number; end: number; changed: boolean }[] = []
  let offset = 0
  for (const segment of segments) {
    bounds.push({ start: offset, end: offset + segment.text.length, changed: segment.changed })
    offset += segment.text.length
  }
  const source = spans ?? [{ text, style: {} }]
  const out: { text: string; style: HighlightSpan['style']; changed: boolean }[] = []
  let position = 0
  for (const span of source) {
    let remaining = span.text
    let at = position
    while (remaining.length > 0) {
      const bound = bounds.find(candidate => at < candidate.end && at + remaining.length > candidate.start)
      const take = bound === undefined ? remaining.length : Math.min(remaining.length, bound.end - at)
      const piece = remaining.slice(0, take)
      const changed = bound?.changed ?? false
      const last = out[out.length - 1]
      if (last !== undefined && last.changed === changed && last.style === span.style) {
        out[out.length - 1] = { ...last, text: last.text + piece }
      }
      else out.push({ text: piece, style: span.style, changed })
      remaining = remaining.slice(take)
      at += take
    }
    position += span.text.length
  }
  return out
}

/** ---- rendering ---- */

/** Render the added and deleted counts in the row's colors. */
function GitCounts({ entry, t }: { readonly entry: WorkspaceGitEntry; readonly t: Translate }): ReactNode {
  if (entry.binary === true) return <span className={css.gitCountMuted}>{t('gitDiff.binary' as never)}</span>
  if (entry.oversized === true) return <span className={css.gitCountMuted}>{t('gitDiff.oversized' as never)}</span>
  return (
    <span className={css.gitCounts}>
      {entry.added !== undefined && <span className={css.gitAdded}>+{entry.added}</span>}
      {entry.deleted !== undefined && <span className={css.gitDeleted}>−{entry.deleted}</span>}
    </span>
  )
}

/** The leading dot of a file row, colored by its git status. */
const DOT_CLASSES: Record<WorkspaceGitEntry['status'], string> = {
  modified: 'gitDotModified', added: 'gitDotAdded', deleted: 'gitDotDeleted', renamed: 'gitDotRenamed', untracked: 'gitDotAdded',
}

/** One diff line: its status edge, gutter, mark, and highlighted tokens with word-level change marks. */
function DiffLineView({ line, wrap, highlighter, side }: { readonly line: DiffLine; readonly wrap: boolean; readonly highlighter: (code: string) => HighlightSpan[][] | undefined; readonly side: 'left' | 'right' | 'unified' }): ReactNode {
  const tokens = tokensFor(highlighter, line.segments)
  const cls = line.kind === 'added' ? css.gitLineAdded : line.kind === 'deleted' ? css.gitLineDeleted : css.gitLineContext
  // The unified view shows both numbers; an added line has only the new one and a deleted line only the old one.
  const gutterNumber = side === 'right' ? line.newNo : side === 'left' ? line.oldNo : [line.oldNo, line.newNo].filter(number => number !== '').join(' ')
  return (
    <span className={wrap ? cls + ' ' + css.gitWrap : cls}>
      <span className={css.gitGutter}>{gutterNumber}</span>
      <span className={css.gitLineMark}>{line.kind === 'added' ? '+' : line.kind === 'deleted' ? '−' : ' '}</span>
      <span className={css.gitLineText}>
        {tokens.map((token, index) => (
          <span key={index} style={token.style} className={token.changed ? css.gitTokenChanged : undefined}>{token.text}</span>
        ))}
      </span>
    </span>
  )
}

/** One hunk's body in the selected view. */
function HunkView({ hunk, wrap, highlighter, split, actions }: {
  readonly hunk: WorkspaceGitHunk
  readonly wrap: boolean
  readonly highlighter: (code: string) => HighlightSpan[][] | undefined
  readonly split: boolean
  /** Per-hunk actions above the body; absent when the file cannot be changed hunk by hunk. */
  readonly actions?: ReactNode
}): ReactNode {
  const pairs = useMemo(() => pairHunk(hunk), [hunk])
  return (
    <div className={css.gitHunk}>
      {actions !== undefined && <div className={css.gitHunkHead}>{actions}</div>}
      {split ? (
        <div className={css.gitSplit}>
          {pairs.map((pair, index) => (
            <div key={index} className={css.gitSplitRow}>
              <div className={css.gitSplitCol}>{pair.left === undefined ? <span className={css.gitSplitGap} /> : <DiffLineView line={pair.left} wrap={wrap} highlighter={highlighter} side="left" />}</div>
              <div className={css.gitSplitCol}>{pair.right === undefined ? <span className={css.gitSplitGap} /> : <DiffLineView line={pair.right} wrap={wrap} highlighter={highlighter} side="right" />}</div>
            </div>
          ))}
        </div>
      ) : pairs.flatMap((pair, index) => [
        pair.left === undefined ? null : <DiffLineView key={'l' + index} line={pair.left} wrap={wrap} highlighter={highlighter} side="unified" />,
        pair.right === undefined || pair.right === pair.left ? null : <DiffLineView key={'r' + index} line={pair.right} wrap={wrap} highlighter={highlighter} side="unified" />,
      ])}
    </div>
  )
}

/** The small square icon button used across the pane's toolbars. */
function ToolButton({ label, onClick, children }: {
  readonly label: string
  readonly onClick: () => void
  readonly children: ReactNode
}): ReactNode {
  return (
    <Tooltip label={label}>
      <button type="button" className={css.gitIconButton} onClick={onClick} aria-label={label}>{children}</button>
    </Tooltip>
  )
}

/** One file's hunks under the shared view settings; unchanged stretches between hunks show as one thin count bar. */
function GitFileDiff({ diff, path, wrap, mode, renderHunkActions, t }: {
  readonly diff: WorkspaceGitFileDiff
  readonly path: string
  readonly wrap: boolean
  readonly mode: ViewMode
  /** The actions above one hunk, by its position in the diff; absent when the file cannot be changed hunk by hunk. */
  readonly renderHunkActions?: ((hunk: number) => ReactNode) | undefined
  readonly t: Translate
}): ReactNode {
  const highlighter = useCodeHighlighter(languageForPath(path))
  const [paneRef, paneWidth] = useElementWidth()
  if (diff.kind === 'binary') return <div className={css.gitDiffNote}>{t('gitDiff.binary' as never)}</div>
  if (diff.kind === 'oversized') return <div className={css.gitDiffNote}>{t('gitDiff.oversized' as never)}</div>
  const wantsSplit = diff.hunks.some(hunk => hunk.lines.some(line => line.startsWith('-')) && hunk.lines.some(line => line.startsWith('+')))
  const split = mode === 'split' || (mode === 'auto' && wantsSplit && paneWidth >= SPLIT_MIN_WIDTH)
  return (
    <div ref={paneRef} className={css.gitDiffPane}>
      <div className={css.gitDiff}>
        {diff.hunks.map((hunk, index) => {
          const previous = diff.hunks[index - 1]
          const unchanged = previous === undefined ? hunk.newStart - 1 : hunk.newStart - (previous.newStart + previous.newLines)
          return (
            <Fragment key={index}>
              {unchanged > 0 && <div className={css.gitGap}>{t('gitTab.unchangedLines' as never, { count: unchanged })}</div>}
              <HunkView hunk={hunk} wrap={wrap} highlighter={highlighter} split={split} actions={renderHunkActions?.(index)} />
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}

/**
 * One file's place in the stacked diff list; it reads its diff once it scrolls near,
 * and in a stacked list the path itself folds the body.
 */
function FileDiffSection({
  entry, active, foldable, wrap, mode, load, onLoaded, onSelect, renderHunkActions, scrollRoot, t,
}: {
  readonly entry: WorkspaceGitEntry
  readonly active: boolean
  /** Whether the header folds the body; a lone section has nothing to fold. */
  readonly foldable: boolean
  readonly wrap: boolean
  readonly mode: ViewMode
  /** Read one listed file's diff against the current base. */
  readonly load: (path: string) => Promise<WorkspaceGitFileDiff>
  /** Publish a loaded diff for the focused file's actions. */
  readonly onLoaded: (path: string, diff: WorkspaceGitFileDiff) => void
  /** The actions above one hunk, by its position in the diff; absent when the file cannot be changed hunk by hunk. */
  readonly renderHunkActions?: ((path: string, hunk: number) => ReactNode) | undefined
  /** Make this file the focused one. */
  readonly onSelect: (path: string) => void
  /** The scrolling ancestor the near-viewport probe watches; undefined falls back to the viewport. */
  readonly scrollRoot: React.RefObject<HTMLDivElement | null>
  readonly t: Translate
}): ReactNode {
  const rootRef = useRef<HTMLDivElement>(null)
  const [diff, setDiff] = useState<WorkspaceGitFileDiff | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [folded, setFolded] = useState(false)
  useEffect(() => {
    const root = rootRef.current
    if (root === null) return
    // One read per mount: a refresh remounts the section.
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(item => item.isIntersecting)) return
      observer.disconnect()
      load(entry.path).then(
        (result) => { setDiff(result); onLoaded(entry.path, result) },
        (reason: unknown) => { setError(reason instanceof Error ? reason.message : String(reason)) },
      )
    }, { root: scrollRoot.current, rootMargin: '600px 0px' })
    observer.observe(root)
    return () => { observer.disconnect() }
  }, [entry.path, load, onLoaded, scrollRoot])
  const dir = entry.path.slice(0, Math.max(0, entry.path.lastIndexOf('/')))
  const name = entry.path.slice(dir.length + (dir === '' ? 0 : 1))
  return (
    <div ref={rootRef} className={css.gitFileSection} data-git-file={entry.path}>
      <button type="button" className={active ? css.gitFileHeadActive : css.gitFileHead} aria-expanded={foldable ? !folded : undefined} onClick={() => { onSelect(entry.path); if (foldable) setFolded(current => !current) }}>
        <FileTypeIcon path={entry.path} size={14} />
        <span className={css.gitFileDir}>{dir === '' ? '' : dir + '/'}</span>
        <span className={css.gitFileName}>{name}</span>
        <GitCounts entry={entry} t={t} />
      </button>
      {!folded && error !== undefined && <div className={css.gitDiffNote}>{error}</div>}
      {!folded && diff === undefined && error === undefined && <div className={css.gitDiffNote}>{t('gitTab.loading' as never)}</div>}
      {!folded && diff !== undefined && (
        <GitFileDiff
          diff={diff} path={entry.path} wrap={wrap} mode={mode} t={t}
          renderHunkActions={renderHunkActions === undefined ? undefined : hunk => renderHunkActions(entry.path, hunk)}
        />
      )}
    </div>
  )
}

/**
 * The file tree: nested directories with collapsible rows and file rows carrying status, counts, and the stage action.
 */
function FileTree({ nodes, selected, viewed, onSelect, onMarkViewed, staged, entryStaged, onToggleStage, renderMore, t, depth }: {
  readonly nodes: readonly TreeNode[]
  readonly selected: string | undefined
  readonly viewed: ReadonlySet<string>
  readonly onSelect: (path: string) => void
  readonly onMarkViewed: (path: string) => void
  readonly t: Translate
  readonly depth?: number
  /** Staged paths; undefined while the entries compare with a named base. */
  readonly staged: ReadonlySet<string> | undefined
  /** The index change of the row's entry, when the entries compare with HEAD. */
  readonly entryStaged: (entry: WorkspaceGitEntry) => boolean | undefined
  /** Move paths into or out of the index; undefined while the entries compare with a named base. */
  readonly onToggleStage: ((paths: readonly string[], next: boolean) => void) | undefined
  /** Render one file row's more-actions menu; absent while the entries compare with a named base. */
  readonly renderMore: ((path: string) => ReactNode) | undefined
}): ReactNode {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  return (
    <div className={css.gitTreeLevel} data-depth={depth ?? 0}>
      {nodes.map(node => node.kind === 'dir' ? (
        <div key={node.path} className={css.gitTreeDir}>
          <button type="button" className={css.gitTreeDirRow} onClick={() => { setCollapsed((current) => { const next = new Set(current); if (next.has(node.path)) next.delete(node.path); else next.add(node.path); return next }) }} aria-expanded={!collapsed.has(node.path)}>
            <span className={css.gitTreeArrow}>
              {collapsed.has(node.path) ? <IconChevronRightOutlineRegular size={11} /> : <IconChevronDownOutlineRegular size={11} />}
            </span>
            <FileTypeIcon kind="folder" size={13} />
            <span className={css.gitTreeName}>{node.name}</span>
            <span className={css.gitTreeCount}>{countFiles(node)}</span>
          </button>
          {!collapsed.has(node.path) && (
            <FileTree
              nodes={node.children} selected={selected} viewed={viewed} onSelect={onSelect} onMarkViewed={onMarkViewed}
              staged={staged} entryStaged={entryStaged} onToggleStage={onToggleStage} renderMore={renderMore} t={t}
              depth={(depth ?? 0) + 1}
            />
          )}
        </div>
      ) : (
        <button
          key={node.path}
          type="button"
          className={(selected === node.path ? css.gitTreeRowSelected : css.gitTreeRow) + (viewed.has(node.path) ? ' ' + css.gitRowViewed : '')}
          onClick={() => { onSelect(node.path) }}
          title={node.path}
        >
          <span className={css.gitTreeIndent} />
          {staged !== undefined && (staged.has(node.path) && entryStaged(node.entry) === true
            ? (
              <span
                className={css.gitStageButton}
                role="button"
                tabIndex={-1}
                onClick={(event) => { event.stopPropagation(); onToggleStage?.([node.path], false) }}
                title={t('gitTab.unstageFile' as never, { path: node.path })}
              >
                <span className={css.gitMinusGlyph} />
              </span>
            )
            : (
              <span
                className={css.gitStageButton}
                role="button"
                tabIndex={-1}
                onClick={(event) => { event.stopPropagation(); onToggleStage?.([node.path], true) }}
                title={t('gitTab.stageFile' as never, { path: node.path })}
              >
                <IconPlusOutlineRegular size={11} />
              </span>
            ))}
          <FileTypeIcon path={node.path} size={13} />
          <span className={css.gitTreeName}>{node.name}</span>
          {renderMore !== undefined && renderMore(node.path)}
          {viewed.has(node.path)
            ? <span className={css.gitViewedMark}><IconCheckOutlineRegular size={11} /></span>
            : <span className={css.gitViewedButton} role="button" tabIndex={-1} onClick={(event) => { event.stopPropagation(); onMarkViewed(node.path) }} title={t('gitTab.markViewed' as never)}><IconCheckOutlineRegular size={11} /></span>}
          <span className={node.entry.conflicted === true ? css.gitDotConflicted : css[DOT_CLASSES[node.entry.status]]} title={t((node.entry.conflicted === true ? 'gitStatus.conflicted' : 'gitStatus.' + node.entry.status) as never)} />
          <GitCounts entry={node.entry} t={t} />
        </button>
      ))}
    </div>
  )
}

/**
 * The workspace-git page: branch and scope context, every listed file's diff
 * stacked on the left, and the changed-file tree on the right.
 * @param props - the Remote reads, the tab actions, and the workspace resolution.
 * @returns the page element.
 */
export function WorkspaceGitTab({
  sessionId, useTabInfo, useHideGenerated, useTreeWidth, useDefaultView, useDefaultWrap, usePushHint, loadStatus, loadDiff,
  setTreeWidth, loadBranches, loadLog, loadTurnPaths, sync, stage, unstage, discard, stageHunks, discardHunks, draftCommit,
  commit, workspaceOf, t,
}: WorkspaceGitTabProps): ReactNode {
  const { tab } = useTabInfo()
  const { actions } = tab
  const workspace = workspaceOf(sessionId)
  const workspaceId = workspace?.workspaceId
  const [base, setBase] = useState<string | undefined>(undefined)
  const [branches, setBranches] = useState<WorkspaceGitBranches | undefined>(undefined)
  const [baseOpen, setBaseOpen] = useState(false)
  const [baseSearch, setBaseSearch] = useState('')
  const [syncing, setSyncing] = useState<'fetch' | 'pull' | 'push' | undefined>(undefined)
  const [syncOpen, setSyncOpen] = useState(false)
  const [syncNote, setSyncNote] = useState<{ readonly error: boolean; readonly text: string } | undefined>(undefined)
  const [scope, setScope] = useState<'all' | 'unstaged' | 'staged' | 'turn'>('all')
  // The latest completed turn's changed paths inside the workspace; read when the turn scope is chosen.
  const [turnPaths, setTurnPaths] = useState<WorkspaceGitTurnPaths | undefined>(undefined)
  const [history, setHistory] = useState<WorkspaceGitLog | undefined>(undefined)
  const [scopeOpen, setScopeOpen] = useState(false)
  const [scopeSearch, setScopeSearch] = useState('')
  const [snapshot, setSnapshot] = useState<WorkspaceGitSnapshot | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [notRepo, setNotRepo] = useState(false)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const openingWrap = useDefaultWrap(value => value)
  const [wrap, setWrap] = useState(openingWrap)
  const openingView = useDefaultView(value => value)
  const [mode, setMode] = useState<ViewMode>(openingView)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [columnRef, columnWidth] = useElementWidth()
  // The human's choice between one file at a time and the whole list; absent, the size rules decide.
  const [viewOverride, setViewOverride] = useState<'single' | 'stacked' | undefined>(undefined)
  // The loaded diffs, keyed by path, for the focused file's actions; the counter republishes a load to render.
  const loadedDiffs = useRef(new Map<string, WorkspaceGitFileDiff>())
  const [diffsTick, setDiffsTick] = useState(0)
  void diffsTick
  const [query, setQuery] = useState('')
  const [treeHidden, setTreeHidden] = useState(false)
  const hideGeneratedDefault = useHideGenerated(value => value)
  const [hideGeneratedOverride, setHideGeneratedOverride] = useState<boolean | undefined>(undefined)
  const hideGenerated = hideGeneratedOverride ?? hideGeneratedDefault
  const treeWidth = useTreeWidth(value => value)
  const pushHint = usePushHint(value => value)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (scope !== 'turn' || workspaceId === undefined) return
    let cancelled = false
    setTurnPaths(undefined)
    loadTurnPaths(workspaceId, sessionId).then(
      (result) => { if (!cancelled) setTurnPaths(result) },
      () => { if (!cancelled) setTurnPaths({ paths: [], cwd: '' }) },
    )
    return () => { cancelled = true }
  }, [scope, loadTurnPaths, workspaceId, sessionId, tick])
  const [viewed, setViewed] = useState<ReadonlySet<string>>(new Set())
  const [message, setMessage] = useState('')
  const [writing, setWriting] = useState<'stage' | 'commit' | 'draft' | undefined>(undefined)
  const [commitOutcome, setCommitOutcome] = useState<WorkspaceGitCommit | undefined>(undefined)
  const [commitError, setCommitError] = useState<string | undefined>(undefined)
  // The paths whose discard waits for confirmation, and the file row whose actions menu is open.
  const [discardAsk, setDiscardAsk] = useState<readonly string[] | undefined>(undefined)
  // The one hunk whose reversal waits for confirmation.
  const [hunkAsk, setHunkAsk] = useState<{ readonly path: string; readonly hunks: readonly number[] } | undefined>(undefined)
  const [moreOpen, setMoreOpen] = useState<string | undefined>(undefined)
  // The file tree's width while a drag is in progress; committed to the preference when the drag ends.
  const [dragWidth, setDragWidth] = useState<number | undefined>(undefined)

  const refresh = useCallback((): void => { setTick(value => value + 1) }, [])

  useEffect(() => {
    if (workspaceId === undefined) return
    setViewed(new Set(Object.keys(readViewed(workspaceId))))
    let cancelled = false
    setBranches(undefined)
    setHistory(undefined)
    loadBranches(workspaceId).then((result) => { if (!cancelled) setBranches(result) }, () => { /* the base picker simply stays closed */ })
    loadLog(workspaceId).then((result) => { if (!cancelled) setHistory(result) }, () => { /* the history scope simply stays empty */ })
    return () => { cancelled = true }
  }, [loadBranches, loadLog, workspaceId, tick])

  const scopeKey = (workspaceId ?? '') + '@' + (base ?? '')
  const lastScope = useRef(scopeKey)
  useEffect(() => {
    if (workspaceId === undefined) return
    let cancelled = false
    // A refresh keeps the previous snapshot on screen; a new workspace or base starts empty.
    if (lastScope.current !== scopeKey) {
      lastScope.current = scopeKey
      setSnapshot(undefined)
      setSelected(undefined)
    }
    setError(undefined)
    setNotRepo(false)
    loadStatus(workspaceId, base).then(
      (result) => { if (!cancelled) setSnapshot(result) },
      (reason: unknown) => {
        if (cancelled) return
        const message = reason instanceof Error ? reason.message : String(reason)
        if (message.includes('workspace-git/not-repository')) setNotRepo(true)
        else if (message.includes('workspace-git/unknown-base')) { setBase(undefined); refresh() }
        else setError(message)
      },
    )
    return () => { cancelled = true }
  }, [loadStatus, workspaceId, base, tick, refresh, scopeKey])

  // One stable diff reader per workspace and base, so every section reads once per mount.
  const readDiff = useCallback((path: string): Promise<WorkspaceGitFileDiff> => {
    if (workspaceId === undefined) return Promise.reject(new Error('workspace-git/no-workspace'))
    return loadDiff(workspaceId, path, base)
  }, [loadDiff, workspaceId, base])
  const publishDiff = useCallback((path: string, diff: WorkspaceGitFileDiff): void => {
    loadedDiffs.current.set(path, diff)
    setDiffsTick(tick => tick + 1)
  }, [])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const shown = (snapshot?.entries ?? []).filter(entry => !hideGenerated || !isGenerated(entry.path))
    // The scope narrows the uncommitted list; a named base lists committed changes, which have no index state.
    const turnSet = turnPaths === undefined ? undefined : new Set(turnPaths.paths)
    const entries = base !== undefined || scope === 'all' ? shown
      : scope === 'staged' ? shown.filter(entry => entry.staged !== undefined)
        : scope === 'turn' ? shown.filter(entry => turnSet === undefined || turnSet.has(entry.path))
          : shown.filter(entry => entry.staged === undefined)
    return needle === '' ? entries : entries.filter(entry => entry.path.toLowerCase().includes(needle))
  }, [snapshot, query, hideGenerated, scope, base, turnPaths])
  // Stacking shows a small change set at a glance; a larger set, or a narrow column, reads one file at a time.
  const estimatedLines = useMemo(
    () => filtered.reduce((sum, entry) => sum + (entry.added ?? 0) + (entry.deleted ?? 0) + STACK_CONTEXT_LINES, 0),
    [filtered],
  )
  const autoStacked = filtered.length > 0 && filtered.length <= STACK_MAX_FILES
    && estimatedLines <= STACK_MAX_LINES && columnWidth >= STACK_MIN_WIDTH
  const stacked = viewOverride === undefined ? autoStacked : viewOverride === 'stacked'
  // In the stacked list the focused file scrolls into view when the tree or the step buttons name it.
  useEffect(() => {
    if (!stacked || selected === undefined) return
    scrollRef.current?.querySelector('[data-git-file="' + CSS.escape(selected) + '"]')?.scrollIntoView({ block: 'start' })
  }, [stacked, selected])

  const generatedCount = useMemo(() => (snapshot?.entries ?? []).filter(entry => isGenerated(entry.path)).length, [snapshot])
  const stagedPaths = useMemo(
    () => new Set((snapshot?.entries ?? []).filter(entry => entry.staged !== undefined).map(entry => entry.path)),
    [snapshot],
  )
  const staging = base === undefined && snapshot !== undefined && !notRepo
  const totals = useMemo(() => {
    let added = 0
    let deleted = 0
    for (const entry of filtered) {
      if (entry.added !== undefined) added += entry.added
      if (entry.deleted !== undefined) deleted += entry.deleted
    }
    return { added, deleted }
  }, [filtered])

  const markViewed = useCallback((path: string) => {
    if (workspaceId === undefined) return
    const stored = readViewed(workspaceId)
    stored[path] = snapshot?.head ?? ''
    try {
      localStorage.setItem(viewedKey(workspaceId), JSON.stringify(stored))
    } catch (_storageUnavailable) { /* storage unavailable: the mark stays session-local */ }
    setViewed(current => new Set([...current, path]))
  }, [workspaceId, snapshot?.head])

  /** One write's failure as a line the commit box shows. */
  const describeFailure = (reason: unknown): string => {
    const text = reason instanceof Error ? reason.message : String(reason)
    if (text.includes('workspace-git/nothing-staged')) return t('gitTab.nothingStaged' as never)
    if (text.includes('workspace-git/busy')) return t('gitTab.busy' as never)
    if (text.includes('workspace-git/hunk-conflict')) return t('gitTab.hunkConflict' as never)
    if (text.includes('workspace-git/commit-draft-unavailable')) return t('gitTab.draftUnavailable' as never)
    return text
  }

  const toggleStage = (paths: readonly string[], next: boolean): void => {
    if (workspaceId === undefined || writing !== undefined || paths.length === 0) return
    setWriting('stage')
    setCommitError(undefined)
    const write = next ? stage(workspaceId, paths) : unstage(workspaceId, paths)
    write.then(
      (result) => { setWriting(undefined); setSnapshot(result) },
      (reason: unknown) => { setWriting(undefined); setCommitError(describeFailure(reason)) },
    )
  }

  const runSync = (action: 'fetch' | 'pull' | 'push'): void => {
    if (workspaceId === undefined || syncing !== undefined) return
    setSyncing(action)
    setSyncNote(undefined)
    sync(workspaceId, action).then(
      (outcome) => { setSyncing(undefined); setSnapshot(outcome.snapshot); setSyncNote({ error: false, text: outcome.output === '' ? t('gitTab.syncDone' as never, { action: t(('gitTab.' + action) as never) }) : outcome.output }) },
      (reason: unknown) => { setSyncing(undefined); setSyncNote({ error: true, text: describeFailure(reason) }) },
    )
  }

  const confirmDiscard = (paths: readonly string[]): void => {
    if (workspaceId === undefined || writing !== undefined || paths.length === 0) return
    setWriting('stage')
    setCommitError(undefined)
    discard(workspaceId, paths).then(
      (result) => { setWriting(undefined); setSnapshot(result) },
      (reason: unknown) => { setWriting(undefined); setCommitError(describeFailure(reason)) },
    )
  }

  // Hunk actions read the diff on screen, which compares with HEAD; untracked files and fully staged ones offer none.
  const hunksSelectable = (path: string): boolean => base === undefined && (snapshot?.entries ?? []).some(entry =>
    entry.path === path && entry.status !== 'untracked' && entry.conflicted !== true && entry.unstaged !== undefined)

  const writeHunks = (write: typeof stageHunks, path: string, hunks: readonly number[]): void => {
    if (workspaceId === undefined || writing !== undefined || hunks.length === 0) return
    setWriting('stage')
    setCommitError(undefined)
    write(workspaceId, path, hunks).then(
      (result) => { setWriting(undefined); setSnapshot(result) },
      (reason: unknown) => { setWriting(undefined); setCommitError(describeFailure(reason)) },
    )
  }

  /** The two actions above one hunk; a reversal asks first, as a whole-file discard does. */
  const renderHunkActions = (path: string, hunk: number): ReactNode => (
    <>
      <button type="button" className={css.gitLinkButton} disabled={writing !== undefined} onClick={() => { writeHunks(stageHunks, path, [hunk]) }}>
        {t('gitTab.stageHunk' as never)}
      </button>
      <button type="button" className={css.gitLinkButton} disabled={writing !== undefined} onClick={() => { setHunkAsk({ path, hunks: [hunk] }) }}>
        {t('gitTab.revertHunk' as never)}
      </button>
    </>
  )

  const submitCommit = (): void => {
    if (workspaceId === undefined || writing !== undefined || stagedPaths.size === 0 || message.trim() === '') return
    setWriting('commit')
    setCommitError(undefined)
    setCommitOutcome(undefined)
    commit(workspaceId, message).then(
      (outcome) => { setWriting(undefined); setMessage(''); setCommitOutcome(outcome); refresh() },
      (reason: unknown) => { setWriting(undefined); setCommitError(describeFailure(reason)) },
    )
  }

  /** Ask the Host's drafting child for a message over the staged changes and put it in the box, replacing what is there. */
  const draftMessage = (): void => {
    if (workspaceId === undefined || writing !== undefined || stagedPaths.size === 0) return
    setWriting('draft')
    setCommitError(undefined)
    draftCommit(workspaceId, sessionId).then(
      (outcome) => { setWriting(undefined); setMessage(outcome.message) },
      (reason: unknown) => { setWriting(undefined); setCommitError(describeFailure(reason)) },
    )
  }


  /** Drag the splitter: the tree follows the pointer, and the width is stored when the drag ends. */
  const startTreeResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = treeWidth
    // The diff column keeps a readable minimum; the tree takes at most the rest of the pane.
    const column = columnRef.current?.getBoundingClientRect().width ?? 0
    const available = Math.max(TREE_MIN_WIDTH, Math.min(TREE_MAX_WIDTH, column + startWidth - DIFF_MIN_WIDTH))
    let latest = startWidth
    const onMove = (move: PointerEvent): void => {
      latest = Math.min(available, Math.max(TREE_MIN_WIDTH, startWidth + (startX - move.clientX)))
      setDragWidth(latest)
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setTreeWidth(latest)
      setDragWidth(undefined)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Each row's more-actions menu; it anchors to that row's own button.
  const renderRowMenu = (path: string): ReactNode => (
    <Menu
      open={moreOpen === path}
      align="end"
      portal
      onClose={() => { setMoreOpen(undefined) }}
      anchor={<span className={css.gitViewedButton} role="button" tabIndex={-1} title={t('gitTab.moreActions' as never)} onClick={(event) => { event.stopPropagation(); setMoreOpen(current => current === path ? undefined : path) }}><IconEllipsisOutlineRegular size={11} /></span>}
      items={[
        ...(rowMenuEntry(path)?.conflicted === true ? [] : [{ id: 'discard', label: t('gitTab.discard' as never), danger: true }]),
        { id: 'editor', label: t('gitTab.openInEditor' as never) },
        { id: 'copy', label: t('gitTab.copyPath' as never) },
      ]}
      onSelect={(id) => {
        setMoreOpen(undefined)
        if (id === 'discard') setDiscardAsk([path])
        else if (id === 'editor' && workspace !== undefined) actions.openResource(fileAddressFor(sessionId, workspace.path, path))
        else void navigator.clipboard.writeText(path).catch(() => { /* clipboard refused: nothing to report in the pane */ })
      }}
    />
  )

  // The entry a row menu acts on; the list can change while the menu is open.
  const rowMenuEntry = (path: string): WorkspaceGitEntry | undefined => (snapshot?.entries ?? []).find(entry => entry.path === path)
  const focusedDiff = selected === undefined ? undefined : loadedDiffs.current.get(selected)
  const copyApply = (): void => {
    if (focusedDiff?.kind !== 'text') return
    const command = "git apply --3way <<'CLH_PATCH'\n" + focusedDiff.patch + '\nCLH_PATCH\n'
    void navigator.clipboard.writeText(command).catch(() => { /* clipboard refused: nothing to report in the pane */ })
  }

  if (workspace === undefined || workspaceId === undefined) {
    return <div className={css.gitPage}><div className={css.gitEmpty}>{t('gitTab.notRepo' as never)}</div></div>
  }

  const headLabel = t('gitTab.head' as never)
  const baseLabel = base ?? headLabel
  const needle = baseSearch.trim().toLowerCase()
  const everyBase = [{ id: 'HEAD', label: headLabel }, ...(branches?.items ?? []).map(item => ({ id: item.name, label: item.name }))]
  const baseItems = needle === '' ? everyBase : everyBase.filter(item => item.label.toLowerCase().includes(needle))
  const branchName = snapshot === undefined ? '' : snapshot.branch === '' ? t('gitTab.detached' as never) : snapshot.branch
  const scopeNeedle = scopeSearch.trim().toLowerCase()
  const everyScope: readonly { readonly id: string; readonly label: string; readonly title?: string }[] = [
    { id: 'scope:all', label: t('gitTab.scopeAll' as never) },
    { id: 'scope:unstaged', label: t('gitTab.scopeUnstaged' as never) },
    { id: 'scope:staged', label: t('gitTab.scopeStaged' as never) },
    { id: 'scope:turn', label: t('gitTab.scopeTurn' as never) },
    ...(history?.items ?? []).map(item => ({ id: item.commit, label: item.commit.slice(0, 7) + ' ' + item.summary, title: item.time })),
  ]
  const scopeItems = scopeNeedle === '' ? everyScope : everyScope.filter(item => item.label.toLowerCase().includes(scopeNeedle))
  const baseTarget = base === undefined ? headLabel : (history?.items ?? []).some(item => item.commit === base) ? base.slice(0, 7) : base
  const entryIsStaged = (entry: WorkspaceGitEntry): boolean => entry.staged !== undefined
  const selectedEntry = snapshot?.entries.find(entry => entry.path === selected)
  const selectedIndex = filtered.findIndex(entry => entry.path === selected)
  const stepFile = (delta: number): void => {
    const next = filtered[selectedIndex + delta]
    if (next !== undefined) setSelected(next.path)
  }
  const selectedDir = selected === undefined ? '' : selected.slice(0, Math.max(0, selected.lastIndexOf('/')))
  const selectedName = selected === undefined ? '' : selected.slice(selectedDir.length + (selectedDir === '' ? 0 : 1))
  return (
    <div className={css.gitPage}>
      <div className={css.gitHead}>
        <Menu
          open={scopeOpen}
          onClose={() => { setScopeOpen(false); setScopeSearch('') }}
          className={css.menuAnchor}
          selectedId={base === undefined ? 'scope:' + scope : base}
          items={scopeItems}
          onSelect={(id) => {
            setScopeOpen(false); setScopeSearch('')
            if (id.startsWith('scope:')) { const next = id.slice('scope:'.length); setScope(next === 'all' || next === 'staged' || next === 'turn' ? next : 'unstaged'); setBase(undefined) }
            else setBase(id)
          }}
          search={{ label: t('gitTab.scope' as never), value: scopeSearch, onChange: setScopeSearch, emptyMessage: t('gitTab.noResults' as never) }}
          anchor={(
            <button type="button" className={css.gitPill + ' ' + css.gitPillButton} title={snapshot?.head ?? ''} aria-haspopup="menu" aria-expanded={scopeOpen} onClick={() => { setScopeOpen(open => !open) }}>
              <IconBranchOutlineRegular size={12} />
              <span className={css.gitPillBranch}>{branchName}</span>
              <span className={css.gitCounts}>
                <span className={css.gitAdded}>+{totals.added}</span>
                <span className={css.gitDeleted}>−{totals.deleted}</span>
              </span>
              <IconChevronDownOutlineRegular size={11} />
            </button>
          )}
        />
        <Menu
          open={baseOpen}
          onClose={() => { setBaseOpen(false); setBaseSearch('') }}
          className={css.menuAnchor}
          selectedId={baseLabel}
          items={baseItems}
          onSelect={(id) => { setBaseOpen(false); setBaseSearch(''); setBase(id === 'HEAD' ? undefined : id) }}
          search={{ label: t('gitTab.branches' as never), value: baseSearch, onChange: setBaseSearch, emptyMessage: t('gitTab.noResults' as never) }}
          anchor={(
            <button type="button" className={css.gitPill + ' ' + css.gitPillButton} aria-haspopup="menu" aria-expanded={baseOpen} onClick={() => { setBaseOpen(open => !open) }}>
              <span className={css.gitPillLabel}>{base === undefined ? t('gitTab.base' as never) + ' ' + headLabel : t('gitTab.baseRange' as never, { branch: branchName, target: baseTarget })}</span>
              <IconChevronDownOutlineRegular size={11} />
            </button>
          )}
        />
        {snapshot?.upstream !== undefined && (
          <span className={css.gitAheadBehind} title={snapshot.upstream.name}>{t('gitTab.upstreamCounts' as never, { name: snapshot.upstream.name, ahead: snapshot.upstream.ahead, behind: snapshot.upstream.behind })}</span>
        )}
        <Menu
          open={syncOpen}
          onClose={() => { setSyncOpen(false) }}
          className={css.menuAnchor}
          items={[
            { id: 'fetch', label: t('gitTab.fetch' as never) },
            { id: 'pull', label: t('gitTab.pull' as never) },
            { id: 'push', label: t('gitTab.push' as never) },
          ]}
          onSelect={(id) => { setSyncOpen(false); if (id === 'fetch' || id === 'pull' || id === 'push') runSync(id) }}
          anchor={(
            <button type="button" className={css.gitPill + ' ' + css.gitPillButton} aria-haspopup="menu" aria-expanded={syncOpen} disabled={syncing !== undefined} onClick={() => { setSyncOpen(open => !open) }}>
              <IconRefreshOutlineRegular size={12} />
              <span className={css.gitPillLabel}>{syncing === undefined ? t('gitTab.sync' as never) : t('gitTab.syncing' as never, { action: t(('gitTab.' + syncing) as never) })}</span>
              <IconChevronDownOutlineRegular size={11} />
            </button>
          )}
        />
        {snapshot?.ahead !== undefined && snapshot.behind !== undefined && base !== undefined && (
          <span className={css.gitAheadBehind}>{t('gitTab.aheadBehind' as never, { ahead: snapshot.ahead, behind: snapshot.behind })}</span>
        )}
        <span className={css.gitHeadSpacer} />
        <ToolButton label={t((hideGenerated ? 'gitTab.showGenerated' : 'gitTab.hideGenerated') as never)} onClick={() => { setHideGeneratedOverride(!hideGenerated) }}>
          {hideGenerated ? <IconEyeOffOutlineRegular size={14} /> : <IconEyeOutlineRegular size={14} />}
        </ToolButton>
        <ToolButton label={t((treeHidden ? 'gitTab.showTree' : 'gitTab.hideTree') as never)} onClick={() => { setTreeHidden(value => !value) }}><IconPanelLeftOutlineRegular size={14} /></ToolButton>
        <ToolButton label={t('gitTab.refresh' as never)} onClick={refresh}><IconRefreshOutlineRegular size={14} /></ToolButton>
      </div>
      {syncNote !== undefined && <div className={syncNote.error ? css.gitSyncNoteError : css.gitSyncNote}>{syncNote.text}</div>}
      <div className={css.gitBody}>
        <div ref={columnRef} className={css.gitDiffColumn}>
          <div className={css.gitFileBar}>
            <button type="button" className={css.gitStep} disabled={selectedIndex <= 0} onClick={() => { stepFile(-1) }} aria-label={t('gitTab.prevFile' as never)}><IconChevronLeftOutlineRegular size={12} /></button>
            <button type="button" className={css.gitStep} disabled={selectedIndex < 0 || selectedIndex >= filtered.length - 1} onClick={() => { stepFile(1) }} aria-label={t('gitTab.nextFile' as never)}><IconChevronRightOutlineRegular size={12} /></button>
            {selected === undefined
              ? <span className={css.gitFileName}>{t('gitTab.selectHint' as never)}</span>
              : (
                <>
                  <FileTypeIcon path={selected} size={14} />
                  <span className={css.gitFileDir}>{selectedDir === '' ? '' : selectedDir + '/'}</span>
                  <span className={css.gitFileName}>{selectedName}</span>
                  {selectedEntry !== undefined && <GitCounts entry={selectedEntry} t={t} />}
                </>
              )}
            <span className={css.gitHeadSpacer} />
            <button type="button" className={css.gitLinkButton} onClick={() => { setViewOverride(stacked ? 'single' : 'stacked') }}>{t((stacked ? 'gitTab.showSingle' : 'gitTab.showStacked') as never)}</button>
            <ToolButton label={t((mode === 'auto' ? 'gitTab.viewAuto' : mode === 'unified' ? 'gitTab.viewUnified' : 'gitTab.viewSplit') as never)} onClick={() => { setMode(VIEW_MODES[(VIEW_MODES.indexOf(mode) + 1) % VIEW_MODES.length] ?? 'auto') }}><IconCompareSplitOutlineRegular size={14} /></ToolButton>
            <ToolButton label={t('gitTab.wrap' as never)} onClick={() => { setWrap(!wrap) }}>{wrap ? <IconWrapFillRegular size={14} /> : <IconNowrapFillRegular size={14} />}</ToolButton>
            <ToolButton label={t('gitTab.copyApply' as never)} onClick={copyApply}><IconCopyOutlineRegular size={14} /></ToolButton>
            <ToolButton label={t('gitTab.openInEditor' as never)} onClick={() => { if (selected !== undefined) actions.openResource(fileAddressFor(sessionId, workspace.path, selected)) }}><IconChevronRightOutlineRegular size={14} /></ToolButton>
          </div>
          {scope === 'turn' && base === undefined && turnPaths !== undefined && (
            <div className={css.gitModeNotice}>{t((turnPaths.turn === undefined ? 'gitTab.turnNoticeNone' : 'gitTab.turnNotice') as never, { count: filtered.length, turn: turnPaths.turn ?? 0 })}</div>
          )}
          {!stacked && autoStacked !== true && filtered.length > 1 && (
            <div className={css.gitModeNotice}>{t((filtered.length > STACK_MAX_FILES ? 'gitTab.singleNoticeFiles' : 'gitTab.singleNoticeSize') as never)}</div>
          )}
          <div ref={scrollRef} className={css.gitDiffScroll}>
            {snapshot !== undefined && filtered.length === 0 && <div className={css.gitEmpty}>{t('gitTab.empty' as never)}</div>}
            {stacked
              ? filtered.map(entry => (
                <FileDiffSection key={entry.path + '@' + (base ?? '') + '#' + tick} entry={entry} active={entry.path === selected} foldable wrap={wrap} mode={mode} load={readDiff} onLoaded={publishDiff} onSelect={(path) => { setSelected(path) }} scrollRoot={scrollRef} t={t} renderHunkActions={hunksSelectable(entry.path) ? renderHunkActions : undefined} />
              ))
              : selectedEntry !== undefined && selected !== undefined
                ? <FileDiffSection key={selected + '@' + (base ?? '') + '#' + tick} entry={selectedEntry} active foldable={false} wrap={wrap} mode={mode} load={readDiff} onLoaded={publishDiff} onSelect={() => {}} scrollRoot={scrollRef} t={t} renderHunkActions={hunksSelectable(selected) ? renderHunkActions : undefined} />
                : <div className={css.gitEmpty}>{t('gitTab.selectHint' as never)}</div>}
          </div>
        </div>
        {!treeHidden && <div className={css.gitSplitter} role="separator" aria-orientation="vertical" aria-label={t('gitTab.resizeTree' as never)} title={t('gitTab.resizeTree' as never)} onPointerDown={startTreeResize} />}
        <div className={treeHidden ? css.gitTreeColumn + ' ' + css.gitTreeHidden : css.gitTreeColumn} style={{ flex: '0 0 ' + String(dragWidth ?? treeWidth) + 'px', maxWidth: 'none' }}>
          <div className={css.gitSearchWrap}>
            <input className={css.gitSearch} placeholder={t('gitTab.search' as never)} value={query} onChange={(event) => { setQuery(event.target.value) }} />
            <span className={css.gitSearchCount}>{snapshot === undefined ? '' : String(snapshot.total)}</span>
          </div>
          {snapshot !== undefined && snapshot.entries.length < snapshot.total && <div className={css.gitListMeta}>{t('gitTab.capped' as never, { count: snapshot.entries.length })}</div>}
          {hideGenerated && generatedCount > 0 && <div className={css.gitListMeta}>{t('gitTab.hiddenCount' as never, { count: generatedCount })}</div>}
          {staging && (
            <div className={css.gitCommitBox}>
              <textarea
                className={css.gitCommitInput}
                aria-label={t('gitTab.commitPlaceholder' as never)}
                placeholder={t('gitTab.commitPlaceholder' as never)}
                rows={3}
                value={message}
                disabled={writing !== undefined}
                onChange={(event) => { setMessage(event.target.value) }}
                onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submitCommit() } }}
              />
              <div className={css.gitCommitBar}>
                <span className={css.gitCommitCount}>{t('gitTab.stagedCount' as never, { count: stagedPaths.size })}</span>
                {filtered.some(entry => entry.staged !== undefined) && <button type="button" className={css.gitLinkButton} disabled={writing !== undefined} onClick={() => { toggleStage(filtered.filter(entry => entry.staged !== undefined).map(entry => entry.path), false) }}>{t('gitTab.unstageAll' as never)}</button>}
                {filtered.some(entry => entry.unstaged !== undefined) && <button type="button" className={css.gitLinkButton} disabled={writing !== undefined} onClick={() => { toggleStage(filtered.filter(entry => entry.unstaged !== undefined).map(entry => entry.path), true) }}>{t('gitTab.stageAll' as never)}</button>}
                <button type="button" className={css.gitLinkButton} disabled={writing !== undefined || stagedPaths.size === 0} onClick={draftMessage}>{t((writing === 'draft' ? 'gitTab.drafting' : 'gitTab.draft') as never)}</button>
                <span className={css.gitHeadSpacer} />
                <button type="button" className={css.gitCommitButton} disabled={writing !== undefined || stagedPaths.size === 0 || message.trim() === ''} onClick={submitCommit}>
                  {t((writing === 'commit' ? 'gitTab.committing' : 'gitTab.commit') as never)}
                </button>
              </div>
              {discardAsk !== undefined && (
                <div className={css.gitConfirm} role="alertdialog" aria-label={t('gitTab.discardConfirmTitle' as never, { count: discardAsk.length })}>
                  <span className={css.gitConfirmText}>{t('gitTab.discardConfirmBody' as never)}</span>
                  <button type="button" className={css.gitCommitButton} disabled={writing !== undefined} onClick={() => { const paths = discardAsk; setDiscardAsk(undefined); confirmDiscard(paths) }}>{t('gitTab.discardConfirmYes' as never)}</button>
                  <button type="button" className={css.gitLinkButton} onClick={() => { setDiscardAsk(undefined) }}>{t('gitTab.cancel' as never)}</button>
                </div>
              )}
              {hunkAsk !== undefined && (
                <div className={css.gitConfirm} role="alertdialog" aria-label={t('gitTab.revertHunkConfirmTitle' as never)}>
                  <span className={css.gitConfirmText}>{t('gitTab.revertHunkConfirmBody' as never)}</span>
                  <button type="button" className={css.gitCommitButton} disabled={writing !== undefined} onClick={() => { const ask = hunkAsk; setHunkAsk(undefined); writeHunks(discardHunks, ask.path, ask.hunks) }}>{t('gitTab.revertHunkConfirmYes' as never)}</button>
                  <button type="button" className={css.gitLinkButton} onClick={() => { setHunkAsk(undefined) }}>{t('gitTab.cancel' as never)}</button>
                </div>
              )}
              {commitOutcome !== undefined && <div className={css.gitCommitDone}>{t('gitTab.committed' as never, { commit: commitOutcome.commit.slice(0, 7), summary: commitOutcome.summary })}</div>}
              {commitOutcome !== undefined && pushHint && (snapshot?.upstream?.ahead ?? 0) > 0 && (
                <button type="button" className={css.gitLinkButton} disabled={syncing !== undefined} onClick={() => { setCommitOutcome(undefined); runSync('push') }}>{t('gitTab.pushHint' as never, { count: snapshot?.upstream?.ahead ?? 0 })}</button>
              )}
              {commitError !== undefined && <div className={css.gitCommitError}>{commitError}</div>}
            </div>
          )}
          <div className={css.gitTreeScroll}>
            {notRepo && <div className={css.gitEmpty}>{t('gitTab.notRepo' as never)}</div>}
            {snapshot === undefined && error === undefined && !notRepo && <div className={css.gitEmpty}>{t('gitTab.loading' as never)}</div>}
            {error !== undefined && <div className={css.gitEmpty}>{error}</div>}
            {snapshot !== undefined && filtered.length === 0 && (query.trim() === ''
              ? <div className={css.gitEmpty}>{t('gitTab.empty' as never)}</div>
              : <div className={css.gitEmpty}>{t('gitTab.noResults' as never)}</div>)}
            <FileTree
              nodes={buildTree(filtered)} selected={selected} viewed={viewed} onSelect={(path) => { setSelected(path) }}
              onMarkViewed={markViewed} staged={staging ? stagedPaths : undefined} entryStaged={entryIsStaged}
              onToggleStage={toggleStage} renderMore={renderRowMenu} t={t}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
