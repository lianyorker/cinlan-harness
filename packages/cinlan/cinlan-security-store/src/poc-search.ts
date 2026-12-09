/**
 * Full-text query of the POC library: how one caller's query text becomes an
 * FTS5 `MATCH` expression the database can run. A caller's text is never passed
 * through, because a stray quote or operator would make the database refuse the
 * statement instead of answering the question.
 * @module @cinlan/clh-cinlan-security-store/src/poc-search
 */

/**
 * Terms one query contributes: runs of letters, digits, dots, underscores, and
 * hyphens, which is what a product name, a version, a CVE id, or a host is made
 * of. The pattern excludes the double quote, so a term needs no escaping.
 */
const TERM = /[\p{L}\p{N}][\p{L}\p{N}._-]*/gu

/**
 * Build the FTS5 expression of one query: every distinct term, quoted as a
 * phrase and matched as a prefix, joined by `AND`.
 * @param query - the query text a caller passed.
 * @returns the expression, or undefined when the text holds no term, which the
 * caller reads as "no full-text query".
 */
export function ftsMatchExpression(query: string): string | undefined {
  const terms = query.match(TERM)
  if (terms === null) return undefined
  const distinct = [...new Set(terms.map(term => term.toLowerCase()))]
  if (distinct.length === 0) return undefined
  return distinct.map(term => `"${term}"*`).join(' AND ')
}
