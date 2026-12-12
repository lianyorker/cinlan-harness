/**
 * Cheap candidate test that runs before the full rule set. Every rule's regular
 * expression contributes the literal text each of its matches must contain; a
 * text that contains none of those literals cannot match any rule. A rule with
 * no required literal disables the test, so the engine then scans every text.
 *
 * @module @cinlan/clh-cinlan-redaction/src/prefilter
 */

/** One quantified atom of a regular-expression branch. */
interface Part {
  /** Literal character the part matches; absent for a class, a group, or a zero-width assertion. */
  readonly literal?: string
  /** Nested alternation when the part is a capturing, non-capturing, or positive lookaround group. */
  readonly group?: Branches
  /** Fewest times the part must match; zero marks an optional part. */
  min: number
}

/** Alternation branches, each a sequence of parts. */
type Branches = readonly (readonly Part[])[]

/** Required literal runs of one alternation, or null when some match path has none. */
interface Collected {
  readonly runs: readonly string[]
  readonly ok: boolean
}

/** Quantifier parsed after an atom. */
interface Quantifier {
  readonly min: number
  readonly end: number
}

const ESCAPED_CLASSES = /^[dDsSwWbBknpPAzZcux0-9]/u

/** Read the quantifier that starts at `index`, when one does. */
function quantifier(source: string, index: number): Quantifier | undefined {
  const char = source[index]
  if (char === '?') return { min: 0, end: index + 1 }
  if (char === '*') return { min: 0, end: index + 1 }
  if (char === '+') return { min: 1, end: index + 1 }
  if (char === '{') {
    const match = /^\{(\d+)(,(\d*)?)?\}/u.exec(source.slice(index))
    if (match === null) return undefined
    return { min: Number(match[1]), end: index + match[0].length }
  }
  return undefined
}

/** Index just past the character class that starts at `index`. */
function classEnd(source: string, index: number): number {
  let i = index + 1
  if (source[i] === '^') i++
  if (source[i] === ']') i++
  while (i < source.length && source[i] !== ']') i += source[i] === '\\' ? 2 : 1
  return Math.min(i + 1, source.length)
}

/** Index just past the parenthesis group that starts at `index`, and the index of its closing parenthesis. */
function groupEnd(source: string, index: number): { body: number; close: number } {
  let depth = 0
  for (let i = index; i < source.length; i++) {
    const char = source[i]
    if (char === '\\') { i++; continue }
    if (char === '[') { i = classEnd(source, i) - 1; continue }
    if (char === '(') depth++
    else if (char === ')' && --depth === 0) return { body: index + 1, close: i }
  }
  return { body: index + 1, close: source.length }
}

/**
 * Parse one alternation of a regular-expression source into branches of parts.
 * @param source - regular-expression source without delimiters.
 * @param start - index of the first character to parse.
 * @param nested - whether a closing parenthesis ends this alternation.
 * @returns the branches and the index just past them.
 */
function parse(source: string, start: number, nested: boolean): { branches: Branches; end: number } {
  const branches: Part[][] = [[]]
  let index = start
  const state = { atom: false }
  const push = (part: Part): void => {
    branches[branches.length - 1]?.push(part)
    state.atom = true
  }
  while (index < source.length) {
    const char = source[index]
    if (char === ')') {
      if (nested) return { branches, end: index + 1 }
      push({ literal: ')', min: 1 })
      index++
      continue
    }
    const bound = state.atom ? quantifier(source, index) : undefined
    if (bound !== undefined) {
      const branch = branches[branches.length - 1]
      const last = branch?.[branch.length - 1]
      if (branch !== undefined && last !== undefined) {
        branch[branch.length - 1] = { ...last, min: Math.max(last.min, 0) * bound.min }
      }
      index = bound.end
      continue
    }
    state.atom = false
    if (char === '|') {
      branches.push([])
      index++
    } else if (char === '\\') {
      const next = source[index + 1] ?? ''
      if (next === 'n') push({ literal: '\n', min: 1 })
      else if (next === 't') push({ literal: '\t', min: 1 })
      else if (next === 'r') push({ literal: '\r', min: 1 })
      else if (ESCAPED_CLASSES.test(next)) push({ min: 1 })
      else push({ literal: next, min: 1 })
      index += 2
    } else if (char === '[') {
      push({ min: 1 })
      index = classEnd(source, index)
    } else if (char === '(') {
      const kind = source.slice(index, index + 3)
      const look = kind === '(?=' || kind === '(?!' ? 3 : source.slice(index, index + 4) === '(?<=' || source.slice(index, index + 4) === '(?<!' ? 4 : 0
      if (look > 0) {
        const span = groupEnd(source, index)
        if (source[index + 2] !== '!') {
          const inner = parse(source, index + look, true)
          push({ group: inner.branches, min: 1 })
        }
        index = span.close + 1
      } else {
        const span = groupEnd(source, index)
        const head = source.startsWith('(?:', index) ? 3 : /^\(\?<[A-Za-z_][A-Za-z0-9_]*>/u.test(source.slice(index)) ? source.indexOf('>', index) - index + 1 : 1
        const inner = parse(source, index + head, true)
        push({ group: inner.branches, min: 1 })
        index = span.close + 1
      }
    } else if (char === '^' || char === '$') {
      index++
    } else {
      push({ literal: char ?? '', min: 1 })
      index++
    }
  }
  return { branches, end: index }
}

/**
 * Collect the literal runs one sequence requires on every path.
 * @param parts - one branch.
 * @returns the runs and whether every path through the branch has at least one.
 */
function collect(parts: readonly Part[]): Collected {
  const runs: string[] = []
  let current = ''
  let ok = false
  const flush = (): void => {
    if (current === '') return
    runs.push(current)
    ok = true
    current = ''
  }
  for (const part of parts) {
    if (part.min === 0) {
      flush()
    } else if (part.literal !== undefined) {
      current += part.literal
    } else {
      flush()
      if (part.group !== undefined) {
        const inner = collectAlt(part.group)
        if (!inner.ok) return { runs: [], ok: false }
        runs.push(...inner.runs)
        ok = true
      }
    }
  }
  flush()
  return { runs, ok }
}

/**
 * Collect the literal runs one alternation requires on every path of every branch.
 * @param branches - the branches of one alternation.
 * @returns the union of the branches' runs, or not ok when one branch has none.
 */
function collectAlt(branches: Branches): Collected {
  const runs: string[] = []
  for (const branch of branches) {
    const collected = collect(branch)
    if (!collected.ok) return { runs: [], ok: false }
    runs.push(...collected.runs)
  }
  return { runs, ok: true }
}

/**
 * List the literal text each match of a regular expression must contain.
 * @param pattern - regular expression to inspect.
 * @returns the distinct required literals, or null when some match path contains none.
 */
export function anchorLiterals(pattern: RegExp): readonly string[] | null {
  const collected = collectAlt(parse(pattern.source, 0, false).branches)
  if (!collected.ok) return null
  return [...new Set(collected.runs)]
}

/** Escape one literal for use as a regular-expression alternative. */
function escape(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}
/** A prefilter built from the required literals and explicit anchors of every active rule and keyword. */
export class RedactionPrefilter {
  private constructor(private readonly literals: RegExp | null, private readonly anchors: readonly RegExp[]) {}

  /**
   * Build the prefilter of one rule set.
   * @param literals - required literals, each of which makes a text a candidate; a null entry marks a rule or keyword without one.
   * @param anchors - explicit anchor tests of rules that declare one.
   * @returns a prefilter that skips no text any rule can match.
   */
  static build(literals: readonly (readonly string[] | null)[], anchors: readonly RegExp[] = []): RedactionPrefilter {
    if (literals.some(entry => entry === null)) return new RedactionPrefilter(null, [])
    const joined = [...new Set(literals.flat())].filter((literal): literal is string => literal !== null && literal !== '')
    const pattern = joined.length === 0 ? null : new RegExp(joined.map(escape).join('|'), 'iu')
    return new RedactionPrefilter(pattern, anchors)
  }

  /**
   * Test whether any active rule or keyword can match the text.
   * @param text - text of one request field.
   * @returns true when the full rule set must run over the text.
   */
  candidate(text: string): boolean {
    return this.literals === null || this.literals.test(text) || this.anchors.some(anchor => anchor.test(text))
  }
}
