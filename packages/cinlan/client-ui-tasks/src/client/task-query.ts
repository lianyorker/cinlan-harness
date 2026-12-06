/**
 * GitHub-style task query parsing, ported from orca's
 * `shared/work-items/task-query.ts` (stablyai/orca @ 7810f0ea). The grammar
 * round-trips the qualifiers the tasks panel edits structurally — scope,
 * state, participants, labels — while unknown qualifiers and quoted phrases
 * pass through as free text so the search box never corrupts a hand-written
 * GitHub query.
 */

/** Structural reading of one raw query string. */
export interface ParsedTaskQuery {
  scope: 'all' | 'issue' | 'pr'
  state: 'open' | 'closed' | 'all' | 'merged' | null
  draft: boolean
  assignee: string | null
  authors: string[]
  reviewRequested: string | null
  reviewedBy: string | null
  labels: string[]
  freeText: string
}

interface SearchQueryToken {
  value: string
  raw: string
}

function tokenizeSearchQueryWithRaw(rawQuery: string): SearchQueryToken[] {
  const tokens: SearchQueryToken[] = []
  let value = ''
  let raw = ''
  let quote: '"' | "'" | null = null

  const flush = (): void => {
    if (value || raw) {
      tokens.push({ value, raw })
      value = ''
      raw = ''
    }
  }

  for (let i = 0; i < rawQuery.length; i += 1) {
    const char = rawQuery.charAt(i)
    if (/\s/.test(char) && quote === null) {
      flush()
      continue
    }
    raw += char
    if ((char === '"' || char === "'") && quote === null) {
      quote = char
      continue
    }
    if (char === quote) {
      quote = null
      continue
    }
    value += char
  }
  flush()
  return tokens
}

/**
 * Whitespace-split query tokens with quote pairs honoured.
 * @param rawQuery - raw query text.
 * @returns one token per whitespace-separated word, quotes removed.
 */
export function tokenizeSearchQuery(rawQuery: string): string[] {
  return tokenizeSearchQueryWithRaw(rawQuery).map(token => token.value)
}

/**
 * Parse one raw query into its structural reading; unknown input survives as free text.
 * @param rawQuery - raw query text.
 * @returns the recognized qualifiers and the surviving free text.
 */
export function parseTaskQuery(rawQuery: string): ParsedTaskQuery {
  const query: ParsedTaskQuery = {
    scope: 'all',
    state: null,
    draft: false,
    assignee: null,
    authors: [],
    reviewRequested: null,
    reviewedBy: null,
    labels: [],
    freeText: '',
  }

  const freeTextTokens: string[] = []
  let sawIssueScope = false
  let sawPRScope = false
  for (const { value: token, raw } of tokenizeSearchQueryWithRaw(rawQuery.trim())) {
    if (raw.startsWith('"') || raw.startsWith("'")) {
      freeTextTokens.push(raw)
      continue
    }
    const normalized = token.toLowerCase()
    if (normalized === 'is:issue') {
      sawIssueScope = true
      query.scope = sawPRScope ? 'all' : 'issue'
      continue
    }
    if (normalized === 'is:pr' || normalized === 'is:pull-request') {
      sawPRScope = true
      query.scope = sawIssueScope ? 'all' : 'pr'
      continue
    }
    if (normalized === 'is:open') {
      query.state = 'open'
      continue
    }
    if (normalized === 'is:closed') {
      query.state = 'closed'
      continue
    }
    if (normalized === 'is:merged') {
      query.state = 'merged'
      continue
    }
    if (normalized === 'is:draft') {
      query.scope = 'pr'
      query.state = 'open'
      query.draft = true
      continue
    }

    const firstColon = token.indexOf(':')
    if (firstColon <= 0) {
      freeTextTokens.push(raw)
      continue
    }
    const key = token.slice(0, firstColon).toLowerCase()
    const value = token.slice(firstColon + 1).trim()
    if (!value) {
      freeTextTokens.push(raw)
      continue
    }

    if (key === 'assignee') {
      query.assignee = value
      continue
    }
    if (key === 'author') {
      query.authors.push(value)
      continue
    }
    if (key === 'review-requested') {
      query.scope = 'pr'
      query.reviewRequested = value
      continue
    }
    if (key === 'reviewed-by') {
      query.scope = 'pr'
      query.reviewedBy = value
      continue
    }
    if (key === 'label') {
      query.labels.push(value)
      continue
    }
    const normalizedValue = value.toLowerCase()
    if (
      key === 'state'
      && (normalizedValue === 'open'
        || normalizedValue === 'closed'
        || normalizedValue === 'merged'
        || normalizedValue === 'all')
    ) {
      query.state = normalizedValue as ParsedTaskQuery['state']
      continue
    }

    // Preserve unknown qualifiers/exact-phrase quoting for GitHub search semantics.
    freeTextTokens.push(raw)
  }

  if (query.draft) {
    query.scope = 'pr'
    query.state = 'open'
  } else if (
    query.state === 'merged'
    || query.reviewRequested !== null
    || query.reviewedBy !== null
  ) {
    query.scope = 'pr'
  }
  query.freeText = freeTextTokens.join(' ').trim()
  return query
}

function quoteIfNeeded(value: string): string {
  return /\s/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value
}

/**
 * Round-trip recognized qualifiers, appending freeText last.
 * @param q - the structural reading to re-emit.
 * @returns the raw query text.
 */
export function serializeTaskQuery(q: ParsedTaskQuery): string {
  const parts: string[] = []
  if (q.scope === 'pr') {
    parts.push('is:pr')
  } else if (q.scope === 'issue') {
    parts.push('is:issue')
  }
  if (q.state === 'open') {
    parts.push('is:open')
  } else if (q.state === 'closed') {
    parts.push('is:closed')
  } else if (q.state === 'merged') {
    parts.push('is:merged')
  } else if (q.state === 'all') {
    parts.push('state:all')
  }
  if (q.draft) {
    parts.push('is:draft')
  }
  for (const author of q.authors) {
    parts.push(`author:${quoteIfNeeded(author)}`)
  }
  if (q.assignee) {
    parts.push(`assignee:${quoteIfNeeded(q.assignee)}`)
  }
  if (q.reviewRequested) {
    parts.push(`review-requested:${quoteIfNeeded(q.reviewRequested)}`)
  }
  if (q.reviewedBy) {
    parts.push(`reviewed-by:${quoteIfNeeded(q.reviewedBy)}`)
  }
  for (const label of q.labels) {
    parts.push(`label:${quoteIfNeeded(label)}`)
  }
  if (q.freeText) {
    parts.push(q.freeText)
  }
  return parts.join(' ')
}

/**
 * Structural equality of two raw queries, insensitive to token order and quoting style.
 * @param a - one raw query.
 * @param b - the other raw query.
 * @returns whether both parse to the same structural reading.
 */
export function sameTaskQuery(a: string, b: string): boolean {
  return serializeTaskQuery(parseTaskQuery(a)) === serializeTaskQuery(parseTaskQuery(b))
}

/** Filter facets the panel edits as structured qualifier groups. */
export type TaskQueryFilterKey =
  | 'authors'
  | 'assignee'
  | 'reviewRequested'
  | 'reviewedBy'
  | 'labels'
  | 'state'
  | 'draft'

/**
 * Rewrite one facet of a raw query, preserving everything else. A null or
 * non-string single value clears the qualifier; authors and labels replace
 * the full array (the caller manages membership).
 * @param rawQuery - the raw query to rewrite.
 * @param key - the facet to rewrite.
 * @param value - the facet's next value, array, string, or null to clear.
 * @returns the rewritten raw query.
 */
export function withQualifier(
  rawQuery: string,
  key: TaskQueryFilterKey,
  value: string | string[] | null,
): string {
  const parsed = parseTaskQuery(rawQuery)
  switch (key) {
    case 'authors':
      parsed.authors = Array.isArray(value) ? value : []
      break
    case 'assignee':
      parsed.assignee = typeof value === 'string' ? value : null
      break
    case 'reviewRequested':
      parsed.reviewRequested = typeof value === 'string' ? value : null
      if (parsed.reviewRequested) {
        parsed.scope = 'pr'
      }
      break
    case 'reviewedBy':
      parsed.reviewedBy = typeof value === 'string' ? value : null
      if (parsed.reviewedBy) {
        parsed.scope = 'pr'
      }
      break
    case 'labels':
      parsed.labels = Array.isArray(value) ? value : []
      break
    case 'state':
      parsed.state =
        value === 'open' || value === 'closed' || value === 'merged' || value === 'all'
          ? value
          : null
      if (parsed.state === 'merged') {
        parsed.scope = 'pr'
      }
      if (parsed.state !== 'open') {
        parsed.draft = false
      }
      break
    case 'draft':
      parsed.draft = value === 'true'
      if (parsed.draft) {
        parsed.scope = 'pr'
        parsed.state = 'open'
      }
      break
  }
  return serializeTaskQuery(parsed)
}
