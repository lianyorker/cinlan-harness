/**
 * Header reader of a nuclei template file: the four fields the template index
 * keeps — `id`, `info.name`, `info.severity`, and `info.tags`. It reads the
 * text of a template the way the index needs it and nothing more: it is not a
 * general YAML parser, it never evaluates a template, and a file whose header it
 * cannot read is left out of the index instead of being guessed at.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/nuclei
 */

/** The header fields one nuclei template declares. */
export interface NucleiHeader {
  /** Template id, the identity a hit is reported by. */
  readonly id: string
  /** `info.name`, the human title of the template. */
  readonly name: string
  /** `info.severity`, when the template declares one. */
  readonly severity?: string
  /** `info.tags`, in the order the template lists them. */
  readonly tags: readonly string[]
}

/** One `key: value` line, with the text after the colon. */
interface KeyLine {
  readonly name: string
  readonly rest: string
}

/** A key line at any indentation: a name of letters, digits, dots, dashes, and underscores, then a colon. */
const KEY_LINE = /^([A-Za-z_][A-Za-z0-9_.-]*):(?:[ \t]+(.*))?$/

/**
 * Read the scalar text of one value: the surrounding quotes of a quoted value
 * are dropped, and an empty value is no value.
 * @param text - the text after the colon, or one entry of a list.
 * @returns the value, or undefined when the text holds none.
 */
function scalar(text: string): string | undefined {
  const trimmed = text.trim()
  if (trimmed.length === 0) return undefined
  const quoted = /^(["'])(.*)\1$/.exec(trimmed)
  const unquoted = quoted?.[2]
  const value = unquoted ?? trimmed
  return value.length === 0 ? undefined : value
}

/**
 * Read one key line.
 * @param line - the trimmed line to read.
 * @returns the key and the text after its colon, or undefined when the line is not a key line.
 */
function keyLine(line: string): KeyLine | undefined {
  const matched = KEY_LINE.exec(line)
  const name = matched?.[1]
  if (name === undefined) return undefined
  return { name, rest: matched?.[2] ?? '' }
}

/**
 * Read the header of one nuclei template.
 *
 * The reader walks the file once: a top-level `id` is the template's identity,
 * and the direct children of the top-level `info` block are read for `name`,
 * `severity`, and `tags`, whose value may be one scalar, a comma-separated
 * list, a flow list, or a block list. A file that declares no `id` or no
 * `info.name` is not indexable and yields nothing.
 * @param text - the file's text, as the corpus read it.
 * @returns the header, or undefined when the file does not declare one.
 */
export function readNucleiHeader(text: string): NucleiHeader | undefined {
  let id: string | undefined
  let name: string | undefined
  let severity: string | undefined
  const tags: string[] = []
  let inInfo = false
  let childIndent = -1
  let collectingTags = false
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '')
    const trimmed = line.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue
    const indent = line.length - line.trimStart().length
    if (indent === 0) {
      inInfo = false
      collectingTags = false
      const key = keyLine(trimmed)
      if (key === undefined) continue
      if (key.name === 'info') {
        inInfo = true
        childIndent = -1
      } else if (key.name === 'id' && id === undefined) {
        id = scalar(key.rest)
      }
      continue
    }
    if (!inInfo) continue
    if (childIndent < 0) childIndent = indent
    if (indent !== childIndent) {
      // A block list entry of the tags key; every other deeper line belongs to a field this index does not keep.
      if (collectingTags && trimmed.startsWith('- ')) {
        const entry = scalar(trimmed.slice(2))
        if (entry !== undefined) tags.push(entry)
      }
      continue
    }
    collectingTags = false
    const key = keyLine(trimmed)
    if (key === undefined) continue
    if (key.name === 'name') {
      name = scalar(key.rest) ?? name
    } else if (key.name === 'severity') {
      severity = scalar(key.rest) ?? severity
    } else if (key.name === 'tags') {
      const rest = key.rest.trim()
      if (rest.length === 0) {
        collectingTags = true
        continue
      }
      const listed = rest.startsWith('[') ? rest.slice(1, rest.lastIndexOf(']')) : rest
      for (const part of listed.split(',')) {
        const entry = scalar(part)
        if (entry !== undefined) tags.push(entry)
      }
    }
  }
  if (id === undefined || name === undefined) return undefined
  return { id, name, tags, ...severity === undefined ? {} : { severity } }
}
