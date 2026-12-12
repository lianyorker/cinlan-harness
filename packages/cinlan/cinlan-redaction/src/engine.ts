/**
 * Redaction engine: rule compilation, the candidate prefilter, span merging,
 * masking with per-kind actions, the result cache, the rule fingerprint, and
 * placeholder restoration for model output.
 *
 * @module @cinlan/clh-cinlan-redaction/src/engine
 */

import { createHash } from 'node:crypto'
import { HarnessError } from '@cinlan/clh-error'
import { RedactionPrefilter, anchorLiterals } from './prefilter.ts'
import { CATEGORY_DEFAULT, RULES, type RuleDef } from './rules.ts'
import type { PlaceholderStore } from './store.ts'
import type {
  RedactionAction, RedactionCustomRule, RedactionFieldHit, RedactionFinder, RedactionSettings,
} from './types.ts'

/** Bumped whenever a change to matching or placeholders can change a result under the same settings. */
export const ENGINE_VERSION = 1

/** One compiled rule set: the resolved options plus everything derived from them. */
export interface EngineOptions {
  /** Whether secret rules are active. */
  readonly secrets: boolean
  /** Whether personal-data rules are active. */
  readonly personal: boolean
  /** Per-kind switches below the personal-data master switch. */
  readonly kinds: Readonly<Record<string, boolean>>
  /** Keywords the user named. */
  readonly words: readonly string[]
  /** Match keywords regardless of letter case. */
  readonly wordsAnyCase: boolean
  /** Match keywords only as whole words. */
  readonly wordsWhole: boolean
  /** Compiled custom rules. */
  readonly rules: readonly RuleDef[]
  /** Literal values that always pass unchanged, lower-cased. */
  readonly allow: ReadonlySet<string>
  /** Patterns that always pass unchanged. */
  readonly allowPatterns: readonly RegExp[]
  /** Per-kind action; a kind absent here redacts. */
  readonly actions: Readonly<Record<string, RedactionAction>>
}

/** What masking one text produced. */
export interface MaskOutcome {
  /** Text with every redacting match replaced by its placeholder. */
  readonly text: string
  /** Number of replaced occurrences. */
  readonly replaced: number
  /** One entry per distinct value in the text. */
  readonly hits: readonly RedactionFieldHit[]
  /** Where each found value sits in `text`, in text order. */
  readonly marks: readonly RedactionMark[]
  /** Runs of `text` outside the marks that repeat four or more consecutive characters of a value found in the text. */
  readonly leaks: readonly RedactionRange[]
}

/** A range of text offsets, `[start, end)`. */
export interface RedactionRange {
  /** Offset where the range begins. */
  readonly start: number
  /** Offset where the range ends. */
  readonly end: number
}

/** Where one found value sits in the masked text of its field. */
export interface RedactionMark extends RedactionRange {
  /** Placeholder the value became, or would have become. */
  readonly placeholder: string
  /** Whether `text` holds the value itself here: the warn action left it in place. */
  readonly kept: boolean
}

/** Fewest consecutive characters of a found value that count as a part of the value left in a text. */
const RESIDUAL_CHARS = 4

/** An empty list of marks or of leaks. */
const NONE: readonly never[] = Object.freeze([])

/** What restoring one text produced. */
export interface RestoreResult {
  /** Text with every known placeholder replaced by its value. */
  readonly text: string
  /** Number of replaced placeholders. */
  readonly restored: number
}

/** A rule or allow-list entry that cannot be used; the engine refuses the request that needed it. */
export class RedactionRuleError extends HarnessError {
  /**
   * @param detail - what is wrong with the rule, without repeating the rule text.
   */
  constructor(detail: string) {
    super(`redaction rule is not usable: ${detail}`, 'REDACTION_RULE_INVALID')
  }
}

/** A value found in a text. */
interface Span {
  readonly start: number
  readonly end: number
  readonly kind: string
  readonly by: RedactionFinder
}

/**
 * Whether a kind name is a valid placeholder kind: a letter, then letters, digits, and underscores.
 * @param kind - kind name a custom rule declared.
 * @returns whether the name can head a placeholder.
 */
export function validKind(kind: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_]*$/u.test(kind)
}

/** Escape one literal so it matches only itself in a regular expression. */
function escapeLiteral(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/** Compile the user-defined rules and allow list of one settings value. */
function compile(options: {
  readonly rules: readonly RedactionCustomRule[]
  readonly allow: readonly string[]
}): Pick<EngineOptions, 'rules' | 'allow' | 'allowPatterns'> {
  const rules: RuleDef[] = []
  for (const rule of options.rules) {
    if (!validKind(rule.kind)) throw new RedactionRuleError('a custom rule kind must be letters, digits, and underscores')
    if (rule.prefix !== undefined && rule.prefix !== '') {
      rules.push({
        id: `custom-prefix:${rule.kind}`, kind: rule.kind,
        re: new RegExp(`${escapeLiteral(rule.prefix)}[A-Za-z0-9_-]{6,}`),
      })
    } else if (rule.regex !== undefined && rule.regex !== '') {
      let re: RegExp
      try {
        re = new RegExp(rule.regex)
      } catch {
        // The rule text stays out of the message: a pattern can hold a secret of its own.
        throw new RedactionRuleError(`the regular expression of kind "${rule.kind}" does not compile`)
      }
      rules.push({ id: `custom-regex:${rule.kind}`, kind: rule.kind, re })
    } else {
      throw new RedactionRuleError(`custom rule "${rule.kind}" names neither a prefix nor a regular expression`)
    }
  }
  const allow = new Set<string>()
  const allowPatterns: RegExp[] = []
  for (const entry of options.allow) {
    const pattern = /^\/(.+)\/(i)?$/u.exec(entry)
    if (pattern === null) {
      allow.add(entry.toLowerCase())
      continue
    }
    try {
      const source = pattern[1] ?? ''
      allowPatterns.push(new RegExp(source, pattern[2]))
    } catch {
      // The entry text stays out of the message for the same reason as a rule.
      throw new RedactionRuleError('an allow-list pattern does not compile')
    }
  }
  return { rules, allow, allowPatterns }
}

/**
 * Resolve one settings value into the options the engine runs with.
 * @param settings - settings in force.
 * @returns the compiled rule set.
 * @throws {RedactionRuleError} when a custom rule or an allow-list pattern is not usable.
 */
export function compileOptions(settings: RedactionSettings): EngineOptions {
  return {
    secrets: settings.secrets,
    personal: settings.personal,
    kinds: { ...settings.kinds },
    words: settings.words.filter(word => word !== ''),
    wordsAnyCase: settings.wordsAnyCase,
    wordsWhole: settings.wordsWhole,
    actions: settings.actions,
    ...compile(settings),
  }
}

/**
 * Compute the fingerprint of one settings value: every setting that changes a result takes part.
 * @param settings - settings in force.
 * @returns sixteen lowercase hexadecimal characters.
 */
export function rulesFingerprint(settings: RedactionSettings): string {
  return createHash('sha256').update(`${ENGINE_VERSION}:${canonical(settings)}`).digest('hex').slice(0, 16)
}

/** Serialize a JSON value with object keys sorted, so equal settings always serialize alike. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
  }
  // JSON.stringify answers undefined for undefined, a case its overload types omit.
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  return JSON.stringify(value) ?? 'null'
}

/** Whether a built-in rule is active under the options. */
function covers(rule: RuleDef, o: EngineOptions): boolean {
  const cat = rule.cat ?? ''
  if (cat === '') return o.secrets
  if (!o.personal) return false
  if (cat === 'personal') return o.kinds[rule.kind] ?? true
  return o.kinds[cat] ?? CATEGORY_DEFAULT[cat] ?? false
}

/**
 * Whether redaction acts on requests at all under one settings value.
 * @param settings - settings in force.
 * @returns whether a master switch is on or a keyword or custom rule is named.
 */
export function settingsEnabled(settings: RedactionSettings): boolean {
  return settings.secrets || settings.personal || settings.words.length > 0 || settings.rules.length > 0
}

/**
 * Find every match of the active built-in and custom rules.
 * @param text - text of one request field.
 * @param o - compiled rule set.
 * @returns one span per match, unsorted and possibly overlapping.
 */
function ruleSpans(text: string, o: EngineOptions): Span[] {
  const spans: Span[] = []
  const allowed = (value: string): boolean => o.allow.has(value) || o.allow.has(value.toLowerCase())
    || o.allowPatterns.some(pattern => pattern.test(value))
  // A groups rule's match range swallows an EMAIL span that lies inside it (user@host is not an email).
  const splits: Array<[number, number]> = []
  for (const rule of RULES) {
    if (!covers(rule, o)) continue
    const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : rule.re.flags + 'g')
    let m: RegExpExecArray | null
    let prevStart = -1
    while ((m = re.exec(text)) !== null) {
      if (rule.groups) {
        if (rule.at && !rule.at(text, m.index, m.index + m[0].length)) {
          re.lastIndex = m.index + 1
          continue
        }
        let took = false
        let cursor = m.index
        const match = m
        for (const [gi, kind] of rule.groups.entries()) {
          const g = match[gi + 1]
          if (g === undefined) continue
          const start = text.indexOf(g, cursor)
          if (start < 0) continue
          cursor = start + g.length
          if (allowed(g)) continue
          const accepts = rule.groupOK?.[gi]
          if (accepts !== undefined && !accepts(g)) continue
          spans.push({ start, end: cursor, kind, by: 'rule' })
          took = true
        }
        if (took) splits.push([m.index, m.index + m[0].length])
        if (re.lastIndex === m.index) re.lastIndex++
        continue
      }
      let value: string | undefined
      if (rule.anyGroup === true) {
        // The first group the match filled; an optional group that stayed empty is skipped.
        const groups = m.slice(1)
        for (let gi = 0; gi < groups.length && value === undefined; gi++) value = groups[gi]
      }
      else value = rule.group === true ? m[1] : m[0]
      if (!value || allowed(value)) {
        if (re.lastIndex === m.index) re.lastIndex++
        continue
      }
      const offset = rule.group === true || rule.anyGroup === true ? m[0].indexOf(value) : -1
      let start = m.index + Math.max(offset, 0)
      let end = start + value.length
      if (rule.fix) {
        const fixed = rule.fix(text, start, end)
        if (!fixed) continue
        ;[start, end] = fixed
        value = text.slice(start, end)
        if (!value || allowed(value)) continue
      }
      if (rule.ok && !rule.ok(value)) continue
      if (rule.at && !rule.at(text, start, end)) {
        // Context rejected this candidate; resume from the match start so an overlapping candidate still gets its chance.
        re.lastIndex = m.index + 1
        continue
      }
      if (start === prevStart) { re.lastIndex = Math.max(re.lastIndex, start + 1); continue }
      prevStart = start
      spans.push({ start, end, kind: rule.kind, by: 'rule' })
      if (re.lastIndex === m.index) re.lastIndex++
    }
  }
  for (const [a, b] of splits) {
    for (let i = spans.length - 1; i >= 0; i--) {
      const s = spans[i]
      if (s !== undefined && s.kind === 'EMAIL' && s.start >= a && s.end <= b) spans.splice(i, 1)
    }
  }
  for (const rule of o.rules) {
    const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : rule.re.flags + 'g')
    for (const m of text.matchAll(re)) {
      const value = m[0]
      if (value !== '' && !allowed(value)) {
        spans.push({ start: m.index, end: m.index + value.length, kind: rule.kind, by: 'custom' })
      }
    }
  }
  return spans
}

/** Whether the word at `[a, b)` stands alone: no word character beside it and no digit-dot-digit run growing it. */
function wholeWord(s: string, a: number, b: number): boolean {
  const wordByte = (c: string): boolean => /[A-Za-z0-9_]/.test(c)
  const first = s[a] ?? ''
  const last = s[b - 1] ?? ''
  if (wordByte(first) && a > 0) {
    const r = s[a - 1] ?? ''
    if (wordByte(r)) return false
    if (/[0-9]/.test(first) && r === '.') {
      if (a - 2 >= 0 && /[0-9]/.test(s[a - 2] ?? '')) return false
    }
  }
  if (wordByte(last) && b < s.length) {
    const r = s[b] ?? ''
    if (wordByte(r)) return false
    if (/[0-9]/.test(last) && r === '.') {
      if (b + 1 < s.length && /[0-9]/.test(s[b + 1] ?? '')) return false
    }
  }
  return true
}

/** Find every keyword match. */
function wordSpans(text: string, o: EngineOptions): Span[] {
  const spans: Span[] = []
  for (const w of o.words) {
    const needle = o.wordsAnyCase ? w.toLowerCase() : w
    const haystack = o.wordsAnyCase ? text.toLowerCase() : text
    let i = haystack.indexOf(needle)
    while (i !== -1) {
      const value = text.slice(i, i + w.length)
      const pass = o.allow.has(value) || o.allow.has(value.toLowerCase()) || o.allowPatterns.some(pattern => pattern.test(value))
      if (!pass && (!o.wordsWhole || wholeWord(text, i, i + w.length))) {
        spans.push({ start: i, end: i + w.length, kind: 'WORD', by: 'word' })
      }
      i = haystack.indexOf(needle, i + Math.max(w.length, 1))
    }
  }
  return spans
}

/**
 * Keep the non-overlapping spans: the first to start wins, and of two that start together the longer one wins.
 * @param spans - overlapping spans.
 * @returns the kept spans in text order.
 */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const out: Span[] = []
  const sorted = [...spans].sort((a, b) => (a.start - b.start) || (b.end - a.end))
  let next = 0
  for (const s of sorted) {
    if (s.end <= s.start) continue
    if (s.start < next) continue
    next = s.end
    out.push(s)
  }
  return out
}

/**
 * Find the runs of a masked text that still repeat part of a value the rule set found: four or more
 * consecutive characters of a value, outside the placeholders that stand for the values.
 * @param text - the masked text.
 * @param values - every value the rule set found in the field.
 * @param marks - where the values sit in the masked text; a placeholder there is not a residual run.
 * @returns the runs in text order, each as long as the repeated characters allow.
 */
function residual(text: string, values: readonly string[], marks: readonly RedactionMark[]): RedactionRange[] {
  const windows = new Set<string>()
  for (const value of values) {
    for (let at = 0; at + RESIDUAL_CHARS <= value.length; at++) windows.add(value.slice(at, at + RESIDUAL_CHARS))
  }
  const ranges: { start: number; end: number }[] = []
  let placeholder = 0
  for (let at = 0; at + RESIDUAL_CHARS <= text.length; at++) {
    let under = marks[placeholder]
    while (under !== undefined && under.end <= at) under = marks[++placeholder]
    if (under !== undefined && under.start < at + RESIDUAL_CHARS) continue
    if (!windows.has(text.slice(at, at + RESIDUAL_CHARS))) continue
    const last = ranges.at(-1)
    if (last !== undefined && last.end >= at) last.end = at + RESIDUAL_CHARS
    else ranges.push({ start: at, end: at + RESIDUAL_CHARS })
  }
  return ranges
}

/** Masked first characters of a value: the first character, then stars, at most three characters. */
function head(value: string): string {
  const first = value[0] ?? ''
  return first.padEnd(Math.min(3, Math.max(1, value.length)), '*')
}

/** The redaction engine of one rule set. Its cache is discardable: a cache miss recomputes the same result. */
export class RedactionEngine {
  private readonly cache = new Map<string, MaskOutcome>()
  private readonly prefilter: RedactionPrefilter

  /**
   * @param options - compiled rule set.
   * @param store - placeholder table that derives and remembers placeholders.
   * @param cacheEntries - most texts whose result is kept; the least recently used result leaves first.
   * @param fingerprint - rule fingerprint the cache keys are bound to.
   * @param prefilter - candidate test to apply before the rule set; omitted, the test is derived from the active rules.
   */
  constructor(
    readonly options: EngineOptions,
    private readonly store: PlaceholderStore,
    private readonly cacheEntries: number,
    readonly fingerprint: string,
    prefilter?: RedactionPrefilter,
  ) {
    const active = RULES.filter(rule => covers(rule, options))
    this.prefilter = prefilter ?? RedactionPrefilter.build([
      ...active.map(rule => rule.anchor === undefined ? anchorLiterals(rule.re) : []),
      ...options.rules.map(rule => anchorLiterals(rule.re)),
      ...options.words.map(word => [word]),
    ], active.flatMap(rule => rule.anchor === undefined ? [] : [rule.anchor]))
  }

  /**
   * Mask one text: the prefilter decides whether the rule set runs at all.
   * @param text - text of one request field.
   * @returns the masked text and one entry per distinct value; an equal text under the same rules returns the cached result.
   */
  mask(text: string): MaskOutcome {
    if (text === '') return { text, replaced: 0, hits: [], marks: NONE, leaks: NONE }
    const key = createHash('sha256').update(this.fingerprint).update('\0').update(text).digest('hex')
    const cached = this.cache.get(key)
    if (cached !== undefined) {
      this.cache.delete(key)
      this.cache.set(key, cached)
      return cached
    }
    const untouched = { text, replaced: 0, hits: [] as RedactionFieldHit[], marks: NONE, leaks: NONE }
    const outcome = this.prefilter.candidate(text) ? this.scan(text) : untouched
    const frozen: MaskOutcome = Object.freeze({
      ...outcome, hits: Object.freeze([...outcome.hits]), marks: Object.freeze([...outcome.marks]),
      leaks: Object.freeze([...outcome.leaks]),
    })
    this.cache.set(key, frozen)
    if (this.cache.size > this.cacheEntries) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    return frozen
  }

  /** Scan the whole text and replace the redacting spans. */
  private scan(text: string): MaskOutcome {
    const spans = mergeSpans([...ruleSpans(text, this.options), ...wordSpans(text, this.options)])
    const hits = new Map<string, RedactionFieldHit>()
    const marks: RedactionMark[] = []
    let out = ''
    let last = 0
    let replaced = 0
    for (const s of spans) {
      const value = text.slice(s.start, s.end)
      const action = this.options.actions[s.kind] ?? 'redact'
      const placeholder = action === 'warn' ? this.store.tag(s.kind, value) : this.store.placeholder(s.kind, value)
      // Where the value sits in the masked text: after the text that precedes it in the output.
      const at = out.length + (s.start - last)
      const prior = hits.get(placeholder)
      if (prior !== undefined) {
        hits.set(placeholder, { ...prior, count: prior.count + 1 })
      } else {
        hits.set(placeholder, { kind: s.kind, by: s.by, placeholder, action, head: head(value), len: Array.from(value).length, count: 1 })
      }
      if (action === 'warn') {
        marks.push({ start: at, end: at + value.length, placeholder, kept: true })
        continue
      }
      marks.push({ start: at, end: at + placeholder.length, placeholder, kept: false })
      out += text.slice(last, s.start) + placeholder
      last = s.end
      replaced++
    }
    out += text.slice(last)
    return { text: out, replaced, hits: [...hits.values()], marks, leaks: residual(out, spans.map(s => text.slice(s.start, s.end)), marks) }
  }
}

/** One placeholder-shaped token: a braced `{{KIND_tag}}` or a bare `KIND_tag` body the model wrote without braces. */
const PLACEHOLDER_TOKEN_RE = /\{\{([A-Za-z][A-Za-z0-9_]*_[A-Za-z2-7]{8})\}\}|([A-Za-z][A-Za-z0-9_]*_[A-Za-z2-7]{8})/gu

/** Canonical braced keys to try for one body whose kind the model wrote in another letter case. */
function bodyCandidates(m: string): string[] {
  const i = m.lastIndexOf('_')
  if (i < 1 || m.length - i !== 9) return []
  const tag = m.slice(i + 1)
  if (!/^[A-Za-z2-7]{8}$/u.test(tag)) return []
  const kind = m.slice(0, i)
  if (!/^[A-Za-z][A-Za-z0-9_]*$/u.test(kind)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const k of [kind, kind.toUpperCase(), kind.toLowerCase()]) {
    const b = `{{${k}_${tag.toLowerCase()}}}`
    if (!seen.has(b)) { seen.add(b); out.push(b) }
  }
  return out
}

/**
 * Replace every known placeholder in a complete text with its value.
 * @param text - model output or another complete text.
 * @param store - placeholder table holding the values.
 * @returns the text and how many placeholders it replaced; an unknown placeholder stays as written.
 */
export function restoreText(text: string, store: PlaceholderStore): RestoreResult {
  let restored = 0
  const out = text.replace(PLACEHOLDER_TOKEN_RE, (m, braced: string | undefined, bare: string | undefined) => {
    const inner = braced ?? bare
    if (inner === undefined) return m
    for (const key of bodyCandidates(inner)) {
      const v = store.value(key)
      if (v !== undefined) {
        restored++
        return v
      }
    }
    return m
  })
  return { text: out, restored }
}

/**
 * Count how many trailing characters could still grow into a placeholder.
 * @param s - text emitted so far.
 * @returns the length of the held tail; zero when the text cannot grow into a placeholder.
 */
export function holdLen(s: string): number {
  for (let n = Math.min(s.length, 40); n > 0; n--) {
    const tail = s.slice(-n)
    if (/^\{\{[A-Za-z][A-Za-z0-9_]{0,30}(_[a-z2-7]{0,8})?$/u.test(tail)) return n
    if (/^[A-Za-z][A-Za-z0-9_]{1,30}_[a-z2-7]{0,8}$/u.test(tail)) return n
  }
  return 0
}

/**
 * Streaming restorer: a trailing fragment that could still complete into a
 * placeholder is held back until the next chunk, so a placeholder split
 * across chunks is restored as one value.
 */
export class StreamRestorer {
  private buf = ''
  private done = false
  /** Placeholders replaced so far. */
  restored = 0
  private readonly store: PlaceholderStore

  /**
   * @param store - placeholder table holding the values.
   */
  constructor(store: PlaceholderStore) {
    this.store = store
  }

  /**
   * Restore one chunk.
   * @param chunk - next text of the stream.
   * @returns the text that is safe to emit; the held tail leaves with a later chunk or `flush()`.
   */
  push(chunk: string): string {
    if (this.done) throw new HarnessError('StreamRestorer was flushed already', 'REDACTION_INTERNAL')
    this.buf += chunk
    const keep = holdLen(this.buf)
    const emit = this.buf.slice(0, this.buf.length - keep)
    this.buf = this.buf.slice(this.buf.length - keep)
    const { text, restored } = restoreText(emit, this.store)
    this.restored += restored
    return text
  }

  /**
   * Release the held tail at the end of the stream.
   * @returns the remaining text.
   */
  flush(): string {
    this.done = true
    const { text, restored } = restoreText(this.buf, this.store)
    this.restored += restored
    this.buf = ''
    return text
  }
}
