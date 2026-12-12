/**
 * What a record shows of one rewritten request field: excerpts cut from the
 * rewritten text around its placeholders, and the text around one
 * placeholder. Both are built from the masked text the engine produced and
 * never from the text the caller wrote. A value the warn action left in the
 * text appears as its placeholder, and a run that still repeats part of a
 * value appears as replacement characters, so no excerpt and no context holds
 * a value or a part of one.
 *
 * @module @cinlan/clh-cinlan-redaction/src/excerpts
 */

import type { MaskOutcome, RedactionMark, RedactionRange } from './engine.ts'

/** Most Unicode code points of one excerpt. */
export const EXCERPT_CHARS = 600

/** Most characters of the rewritten text before and after a placeholder in the context of a hit. */
export const CONTEXT_CHARS = 24

/** Characters of the rewritten text kept before and after a placeholder in an excerpt. */
const EXCERPT_MARGIN = 60

/** Mark of a text that stands in for characters a record does not repeat. */
const ELLIPSIS = '…'

/** Stand-in for a run of the rewritten text that repeats part of a value. */
const CONCEALED = '\uFFFD'

/** One replacement inside a rendered range of the rewritten text. */
interface Edit extends RedactionRange {
  /** Text shown in place of the range. */
  readonly shown: string
}

/** The first offset at or after `at` that does not split a surrogate pair. */
function afterPair(text: string, at: number): number {
  const code = text.charCodeAt(at)
  return code >= 0xDC00 && code <= 0xDFFF ? at + 1 : at
}

/** The first offset at or before `at` that does not split a surrogate pair. */
function beforePair(text: string, at: number): number {
  const code = text.charCodeAt(at - 1)
  return code >= 0xD800 && code <= 0xDBFF ? at - 1 : at
}

/**
 * Render one range of the rewritten text for a record.
 * @param outcome - engine result of the field.
 * @param from - first offset of the range.
 * @param to - end of the range.
 * @returns the range with each kept value shown as its placeholder and each residual run replaced by replacement characters.
 */
function render(outcome: MaskOutcome, from: number, to: number): string {
  const edits: Edit[] = []
  for (const mark of outcome.marks) {
    if (mark.kept && mark.start < to && mark.end > from) edits.push({ start: mark.start, end: mark.end, shown: mark.placeholder })
  }
  for (const leak of outcome.leaks) {
    if (leak.start < to && leak.end > from) {
      const start = Math.max(leak.start, from)
      const end = Math.min(leak.end, to)
      edits.push({ start, end, shown: CONCEALED.repeat(end - start) })
    }
  }
  edits.sort((a, b) => a.start - b.start)
  let out = ''
  let at = from
  for (const edit of edits) {
    out += outcome.text.slice(at, edit.start) + edit.shown
    at = edit.end
  }
  return out + outcome.text.slice(at, to)
}

/** The text with an ellipsis in place of what exceeds the excerpt limit. */
function clipped(text: string): string {
  const points = Array.from(text)
  return points.length <= EXCERPT_CHARS ? text : points.slice(0, EXCERPT_CHARS - 1).join('') + ELLIPSIS
}

/** The excerpt around one run of placeholders, clipped to the excerpt limit. */
function excerpt(outcome: MaskOutcome, marks: readonly RedactionMark[]): string {
  const text = outcome.text
  const first = marks[0]
  const last = marks.at(-1)
  if (first === undefined || last === undefined) return ''
  const from = beforePair(text, Math.max(0, first.start - EXCERPT_MARGIN))
  const to = afterPair(text, Math.min(text.length, last.end + EXCERPT_MARGIN))
  const body = (from > 0 ? ELLIPSIS : '') + render(outcome, from, to) + (to < text.length ? ELLIPSIS : '')
  return clipped(body)
}

/** Whether the window of the placeholder reaches the window of the last placeholder of a run. */
const joins = (run: readonly RedactionMark[], mark: RedactionMark): boolean => {
  const last = run.at(-1)
  return last !== undefined && mark.start - EXCERPT_MARGIN < last.end + EXCERPT_MARGIN
}

/**
 * The room one request has left for its excerpts.
 */
export class ExcerptBudget {
  private left: number

  /**
   * @param total - most code points of excerpts one request records.
   */
  constructor(readonly total: number) {
    this.left = total
  }

  /**
   * Reserve the room of one excerpt.
   * @param text - the excerpt.
   * @returns whether the excerpt fits and its room is reserved; false leaves the room as it was.
   */
  take(text: string): boolean {
    const chars = Array.from(text).length
    if (chars > this.left) return false
    this.left -= chars
    return true
  }
}

/**
 * The excerpts of one rewritten field: one around each placeholder, and one around a run of
 * placeholders whose windows meet, in text order. An excerpt that does not fit the budget ends the list.
 * @param outcome - engine result of the field.
 * @param budget - room left for the excerpts of the request.
 * @returns the excerpts; none for a field without a replaced value or without room left.
 */
export function excerptsOf(outcome: MaskOutcome, budget: ExcerptBudget): string[] {
  const out: string[] = []
  const keep = (marks: readonly RedactionMark[]): boolean => {
    const text = excerpt(outcome, marks)
    if (!budget.take(text)) return false
    out.push(text)
    return true
  }
  let run: RedactionMark[] = []
  for (const mark of outcome.marks) {
    if (mark.kept) continue
    if (run.length > 0 && !joins(run, mark)) {
      if (!flush(outcome, run, keep)) return out
      run = []
    }
    run.push(mark)
  }
  if (run.length > 0) flush(outcome, run, keep)
  return out
}

/** Record one run of placeholders: as one excerpt, or around each placeholder when the run exceeds the excerpt limit. */
function flush(
  outcome: MaskOutcome, run: readonly RedactionMark[], keep: (marks: readonly RedactionMark[]) => boolean,
): boolean {
  if (run.length === 1) return keep(run)
  if (Array.from(excerpt(outcome, run)).length <= EXCERPT_CHARS) return keep(run)
  for (const mark of run) {
    if (!keep([mark])) return false
  }
  return true
}

/**
 * The rewritten text around the first occurrence of one placeholder in a field.
 * @param outcome - engine result of the field.
 * @param placeholder - placeholder of a hit of the field.
 * @returns at most {@link CONTEXT_CHARS} characters before and after the placeholder, or undefined when the field holds none.
 */
export function contextOf(outcome: MaskOutcome, placeholder: string): string | undefined {
  const mark = outcome.marks.find(candidate => candidate.placeholder === placeholder)
  if (mark === undefined) return undefined
  const text = outcome.text
  const from = beforePair(text, Math.max(0, mark.start - CONTEXT_CHARS))
  const to = afterPair(text, Math.min(text.length, mark.end + CONTEXT_CHARS))
  return render(outcome, from, to)
}
