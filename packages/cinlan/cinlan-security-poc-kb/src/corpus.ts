/**
 * Read-only index of the local corpora the POC search reads: the playbook files
 * of a deployment and the nuclei templates of this machine. The scan opens every
 * file for reading only, follows no symbolic link, and stops at the bounds it is
 * given, so pointing it at a directory cannot write to it, cannot leave it, and
 * cannot take longer than its bounds allow.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/corpus
 */

import { open, readdir, lstat, realpath } from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import { basename, extname, join, sep } from 'node:path'
import { readNucleiHeader } from './nuclei.ts'
import type { NucleiHeader } from './nuclei.ts'

/** The file extensions the playbook corpus reads. */
export const PLAYBOOK_EXTENSIONS: ReadonlySet<string> = new Set(['.md', '.yml', '.yaml'])

/** The file extensions the nuclei index reads; a template is a `.yaml` file. */
export const NUCLEI_EXTENSIONS: ReadonlySet<string> = new Set(['.yaml'])

/** Longest passage one corpus hit reports around its first match, in characters. */
const SNIPPET_LENGTH = 200

/** How many lines of a playbook file are read for its title. */
const TITLE_LINES = 20

/** One file the scan read. */
export interface CorpusFile {
  /** Absolute path of the file. */
  readonly path: string
  /** The file's text, or its first `maxFileBytes` bytes. */
  readonly text: string
  /** Whether the file was longer than `maxFileBytes` and was read up to it. */
  readonly truncated: boolean
}

/** What one scan of the configured paths read. */
export interface CorpusScan {
  /** Every file the scan read, in path order per root. */
  readonly files: readonly CorpusFile[]
  /** One reason per path or directory the scan could not read. */
  readonly unreadable: readonly string[]
  /** Whether a bound stopped the scan before every file was read. */
  readonly truncated: boolean
}

/** The bounds one scan runs under. */
export interface ScanOptions {
  /** File extensions the scan reads; every other file is skipped. */
  readonly extensions: ReadonlySet<string>
  /** Most files the scan reads, and most directories it enters. */
  readonly maxFiles: number
  /** Most bytes the scan reads from one file. */
  readonly maxFileBytes: number
}

/** One indexed playbook file. */
export interface PlaybookEntry {
  /** Absolute path of the file. */
  readonly path: string
  /** The file's title, or its name when the file declares none. */
  readonly title: string
  /** The file's text, or its first `maxFileBytes` bytes. */
  readonly text: string
  /** Whether the file was longer than the per-file bound. */
  readonly truncated: boolean
}

/** One indexed nuclei template. */
export interface NucleiEntry {
  /** Absolute path of the template file. */
  readonly path: string
  /** The header fields the index keeps. */
  readonly header: NucleiHeader
}

/** The mutable state one scan carries from directory to directory. */
interface ScanState {
  readonly files: CorpusFile[]
  readonly unreadable: string[]
  directories: number
  truncated: boolean
}

/**
 * Read one file up to a byte bound.
 * @param path - absolute path of the file.
 * @param maxBytes - most bytes to read.
 * @returns the text read and whether the file held more.
 */
async function readBounded(path: string, maxBytes: number): Promise<CorpusFile> {
  const handle = await open(path, 'r')
  try {
    const info = await handle.stat()
    const size = Math.min(info.size, maxBytes)
    const buffer = Buffer.alloc(size)
    const { bytesRead } = await handle.read(buffer, 0, size, 0)
    return { path, text: buffer.subarray(0, bytesRead).toString('utf8'), truncated: info.size > maxBytes }
  } finally {
    await handle.close()
  }
}

/**
 * Describe one failure a filesystem call raised, without leaking a stack.
 * @param error - the caught value.
 * @returns the errno code, or a plain word when the value carries none.
 */
export function describe(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : 'unreadable'
}

/**
 * Scan the configured paths and read every file whose extension the options
 * name, up to the bounds they carry.
 *
 * A path that does not exist, a path that is neither a file nor a directory, and
 * a path that is itself a symbolic link are reported in `unreadable` and
 * skipped; a symbolic link inside a directory is skipped without being followed,
 * so the scan can never leave the directory it was pointed at. The scan stops as
 * soon as it has read `maxFiles` files or entered `maxFiles` directories.
 * @param roots - absolute paths to scan; each is a file or a directory.
 * @param options - the extensions to read and the bounds to run under.
 * @returns the files read, the paths that could not be read, and whether a bound stopped the scan.
 */
export async function scanCorpus(roots: readonly string[], options: ScanOptions): Promise<CorpusScan> {
  const state: ScanState = { files: [], unreadable: [], directories: 0, truncated: false }
  for (const root of roots) {
    let info: Awaited<ReturnType<typeof lstat>>
    try {
      info = await lstat(root)
    } catch (error: unknown) {
      state.unreadable.push(`"${root}" could not be read (${describe(error)})`)
      continue
    }
    if (info.isSymbolicLink()) {
      state.unreadable.push(`"${root}" is a symbolic link and is not followed`)
      continue
    }
    if (info.isFile()) {
      if (options.extensions.has(extname(root).toLowerCase())) {
        await readInto(state, root, options)
      }
      continue
    }
    if (!info.isDirectory()) {
      state.unreadable.push(`"${root}" is neither a file nor a directory`)
      continue
    }
    await walk(state, root, options)
  }
  return { files: state.files, unreadable: state.unreadable, truncated: state.truncated }
}

/**
 * Read one file into the scan state, unless a bound has already stopped the scan.
 * @param state - the scan state.
 * @param path - absolute path of the file.
 * @param options - the bounds to run under.
 */
async function readInto(state: ScanState, path: string, options: ScanOptions): Promise<void> {
  if (state.files.length >= options.maxFiles) {
    state.truncated = true
    return
  }
  try {
    state.files.push(await readBounded(path, options.maxFileBytes))
  } catch (error: unknown) {
    state.unreadable.push(`"${path}" could not be read (${describe(error)})`)
  }
}

/**
 * Walk one directory, breadth first, without following a symbolic link.
 * @param state - the scan state.
 * @param root - absolute path of the directory.
 * @param options - the extensions to read and the bounds to run under.
 */
async function walk(state: ScanState, root: string, options: ScanOptions): Promise<void> {
  const rootReal = await realpath(root).catch(() => root)
  const queue: string[] = [root]
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) return
    let entries: Dirent[]
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch (error: unknown) {
      state.unreadable.push(`directory "${current}" could not be read (${describe(error)})`)
      continue
    }
    for (const entry of entries) {
      if (state.files.length >= options.maxFiles || state.directories >= options.maxFiles) {
        state.truncated = true
        return
      }
      // A link is never followed: it is the only way a scan could leave the directory it was pointed at.
      if (entry.isSymbolicLink()) continue
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        // A directory entry the platform does not report as a link is still proved to stay inside the root.
        const real = await realpath(full).catch(() => undefined)
        if (real === undefined || !isInside(rootReal, real)) {
          state.unreadable.push(`directory "${full}" leads outside "${root}" and is not followed`)
          continue
        }
        state.directories += 1
        queue.push(full)
        continue
      }
      if (!entry.isFile()) continue
      if (!options.extensions.has(extname(entry.name).toLowerCase())) continue
      await readInto(state, full, options)
    }
  }
}

/**
 * Whether one resolved path is the root itself or lies below it.
 * @param root - the resolved root path.
 * @param path - the resolved path to judge.
 * @returns true only when the path is the root or is below it.
 */
function isInside(root: string, path: string): boolean {
  return path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
}

/**
 * Read the title of one playbook file: its first Markdown heading, or the first
 * top-level `name` of a YAML file, or the file's own name.
 * @param path - absolute path of the file.
 * @param text - the file's text.
 * @returns the title.
 */
export function playbookTitle(path: string, text: string): string {
  const markdown = extname(path).toLowerCase() === '.md'
  for (const raw of text.split(/\r?\n/).slice(0, TITLE_LINES)) {
    const line = raw.trim()
    const heading = /^#{1,6}\s+(.+)$/.exec(line)
    const headingText = heading?.[1]
    if (markdown && headingText !== undefined) return headingText.trim()
    const named = /^name:\s*(.+)$/.exec(line)
    const namedText = named?.[1]
    if (!markdown && namedText !== undefined) {
      const value = namedText.trim().replace(/^["'](.*)["']$/, '$1')
      if (value.length > 0) return value
    }
  }
  return basename(path)
}

/**
 * The terms one search matches the corpus layers by: every word of the query and
 * of the fingerprint, lowercased. The corpus layers have no fingerprint binding
 * and no full-text index, so both inputs are matched as text.
 * @param input - the fingerprint and the query a call carried.
 * @returns the distinct terms, in the order they were first seen.
 */
export function matchTerms(input: { readonly fingerprint?: string; readonly query?: string }): readonly string[] {
  const terms: string[] = []
  for (const text of [input.fingerprint ?? '', input.query ?? '']) {
    for (const term of text.toLowerCase().split(/[^\p{L}\p{N}._-]+/u)) {
      if (term.length > 0 && !terms.includes(term)) terms.push(term)
    }
  }
  return terms
}

/**
 * Whether one text holds every term.
 * @param text - the text to search.
 * @param terms - the terms every one of which must appear; an empty list matches nothing.
 * @returns true only when every term appears, ignoring case.
 */
export function containsAll(text: string, terms: readonly string[]): boolean {
  if (terms.length === 0) return false
  const haystack = text.toLowerCase()
  return terms.every(term => haystack.includes(term))
}

/**
 * The passage of one text around the first term it holds.
 * @param text - the text to cut from.
 * @param terms - the terms to look for.
 * @returns at most {@link SNIPPET_LENGTH} characters, with an ellipsis on each side that was cut.
 */
export function snippetAround(text: string, terms: readonly string[]): string {
  const haystack = text.toLowerCase()
  let at = -1
  for (const term of terms) {
    const found = haystack.indexOf(term)
    if (found >= 0 && (at < 0 || found < at)) at = found
  }
  const start = at < 0 ? 0 : Math.max(0, at - SNIPPET_LENGTH / 4)
  const cut = text.slice(start, start + SNIPPET_LENGTH).replace(/\s+/g, ' ').trim()
  return (start > 0 ? '…' : '') + cut + (start + SNIPPET_LENGTH < text.length ? '…' : '')
}

/**
 * Index the playbook files of one scan.
 * @param scan - the scan to index.
 * @returns one entry per file read.
 */
export function playbookEntries(scan: CorpusScan): readonly PlaybookEntry[] {
  return scan.files.map(file => ({
    path: file.path,
    title: playbookTitle(file.path, file.text),
    text: file.text,
    truncated: file.truncated,
  }))
}

/**
 * Index the nuclei templates of one scan; a file whose header cannot be read is
 * left out, because a template with no id cannot be reported as a hit.
 * @param scan - the scan to index.
 * @returns one entry per readable template.
 */
export function nucleiEntries(scan: CorpusScan): readonly NucleiEntry[] {
  const entries: NucleiEntry[] = []
  for (const file of scan.files) {
    const header = readNucleiHeader(file.text)
    if (header !== undefined) entries.push({ path: file.path, header })
  }
  return entries
}
