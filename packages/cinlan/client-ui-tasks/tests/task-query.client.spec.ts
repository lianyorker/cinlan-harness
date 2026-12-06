/**
 * Task query grammar behavior: structural parsing, lossless round-trips of
 * hand-written GitHub queries, and single-facet rewrites that leave every
 * other qualifier intact.
 */
import { describe, expect, it } from 'vitest'
import { parseTaskQuery, sameTaskQuery, serializeTaskQuery, withQualifier } from '../src/client/task-query.ts'

describe('parseTaskQuery', () => {
  it('reads scope, state, and participant qualifiers', () => {
    const parsed = parseTaskQuery('is:issue is:open assignee:@me author:octocat label:bug label:ux')
    expect(parsed.scope).toBe('issue')
    expect(parsed.state).toBe('open')
    expect(parsed.assignee).toBe('@me')
    expect(parsed.authors).toEqual(['octocat'])
    expect(parsed.labels).toEqual(['bug', 'ux'])
    expect(parsed.freeText).toBe('')
  })

  it('keeps unknown qualifiers and quoted phrases as free text', () => {
    const parsed = parseTaskQuery('milestone:v1 "exact phrase" mentions:octocat')
    expect(parsed.freeText).toBe('milestone:v1 "exact phrase" mentions:octocat')
  })

  it('promotes review and merged qualifiers to pull-request scope', () => {
    expect(parseTaskQuery('is:merged').scope).toBe('pr')
    expect(parseTaskQuery('review-requested:@me').scope).toBe('pr')
    expect(parseTaskQuery('reviewed-by:octocat').scope).toBe('pr')
  })

  it('reads state through the state: qualifier and lowercase-normalizes it', () => {
    expect(parseTaskQuery('state:closed').state).toBe('closed')
    expect(parseTaskQuery('state:ALL').state).toBe('all')
  })

  it('treats contradictory scope markers as all', () => {
    expect(parseTaskQuery('is:pr is:issue').scope).toBe('all')
  })

  it('drops a qualifier value of only a colon to free text', () => {
    const parsed = parseTaskQuery('label: crashed')
    expect(parsed.labels).toEqual([])
    expect(parsed.freeText).toBe('label: crashed')
  })
})

describe('serializeTaskQuery round-trip', () => {
  it('re-emits recognized qualifiers and preserves free text byte-for-byte', () => {
    const raw = 'is:issue is:open author:octocat author:octokat label:"needs triage" crash in login'
    expect(serializeTaskQuery(parseTaskQuery(raw))).toBe(raw)
  })

  it('sorts nothing but keeps every author and label', () => {
    const parsed = parseTaskQuery('author:a author:b label:x label:y')
    expect(serializeTaskQuery(parsed)).toBe('author:a author:b label:x label:y')
  })
})

describe('sameTaskQuery', () => {
  it('ignores token order and quoting style', () => {
    expect(sameTaskQuery('is:open is:issue label:bug', 'is:issue  is:open label:bug')).toBe(true)
    expect(sameTaskQuery('label:bug', 'label:"bug"')).toBe(true)
    expect(sameTaskQuery('is:open', 'is:closed')).toBe(false)
  })
})

describe('withQualifier', () => {
  it('rewrites one facet and leaves the rest untouched', () => {
    const rewritten = withQualifier('is:issue is:open author:octocat label:bug', 'assignee', '@me')
    expect(parseTaskQuery(rewritten).assignee).toBe('@me')
    expect(parseTaskQuery(rewritten).authors).toEqual(['octocat'])
    expect(parseTaskQuery(rewritten).labels).toEqual(['bug'])
  })

  it('clears a facet on null and replaces arrays wholesale', () => {
    expect(parseTaskQuery(withQualifier('assignee:@me', 'assignee', null)).assignee).toBeNull()
    const replaced = withQualifier('author:a author:b label:x', 'authors', ['c'])
    expect(parseTaskQuery(replaced).authors).toEqual(['c'])
    expect(parseTaskQuery(withQualifier('label:x label:y', 'labels', null)).labels).toEqual([])
  })

  it('moves to pull-request scope when a PR-only facet appears', () => {
    expect(parseTaskQuery(withQualifier('is:issue', 'state', 'merged')).scope).toBe('pr')
    expect(parseTaskQuery(withQualifier('is:issue', 'reviewRequested', '@me')).scope).toBe('pr')
  })

  it('drops draft when the state leaves open', () => {
    expect(parseTaskQuery(withQualifier('is:draft', 'state', 'closed')).draft).toBe(false)
  })

  it('rejects a non-state string instead of guessing', () => {
    expect(parseTaskQuery(withQualifier('is:open', 'state', 'bananas')).state).toBeNull()
  })
})
