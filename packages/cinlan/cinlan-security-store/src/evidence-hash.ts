/**
 * Content addressing of the evidence ledger: the semantic hash that names one
 * evidence row and the digest that names one residual unknown. Both ids are
 * recomputed from the stored row on every read, so a row whose content no
 * longer hashes to its id is reported instead of being returned.
 *
 * Rules and their origin:
 * - canonical JSON with keys in code-point order, so equal content hashes equal
 *   (`docs/skills/research/dsh-purge/lib/redteam/evidence-ledger.mjs:43-49`);
 * - `ev_id = "ev_" + sha256(canonicalize(semantic))`
 *   (`evidence-ledger.mjs:51-55`, `docs/LLM越狱/dsh-purge/04-攻击链.md:91-97`);
 * - the semantic is operation, parameters, result, confidence, authority,
 *   limitations, and the sorted supporting ids
 *   (`evidence-ledger.mjs:474-477`);
 * - values JSON cannot express are replaced before hashing
 *   (`evidence-ledger.mjs:505-516`);
 * - `unk_id` hashes the whitespace-normalized question with its domain
 *   (`evidence-ledger.mjs:369-371`).
 *
 * @module @cinlan/clh-cinlan-security-store/src/evidence-hash
 */

import { createHash } from 'node:crypto'

/** The hash-participating fields of one evidence row; every other column is free to change. */
export interface EvidenceSemantic {
  /** Operation the evidence records. */
  readonly operation: string
  /** Parameters the operation ran with. */
  readonly parameters: string
  /** Result the operation produced. */
  readonly result: string
  /** Confidence level the evidence carries. */
  readonly confidence: string
  /** Authority the recorder declared; an absent authority hashes as null. */
  readonly authority?: string
  /** Limitations the recorder declared; absent limitations hash as null. */
  readonly limitations?: string
  /** Supporting evidence ids; they hash in sorted order, so their order is not part of the identity. */
  readonly supporting_ev_ids: readonly string[]
}

/**
 * Replace the values JSON cannot express, so two semantically equal inputs
 * never hash differently because of an `undefined`, a `BigInt`, a function,
 * or a symbol.
 * @param value - the value to normalize.
 * @returns a JSON-expressible value.
 */
export function sanitizeForHash(value: unknown): unknown {
  if (value === undefined) return null
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'function') return '[function]'
  if (typeof value === 'symbol') return '[symbol]'
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(entry => sanitizeForHash(entry))
  const normalized: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) normalized[key] = sanitizeForHash(entry)
  return normalized
}

/**
 * Compare two strings by Unicode code point.
 * @param left - first string.
 * @param right - second string.
 * @returns a negative number, zero, or a positive number.
 */
function compareCodePoints(left: string, right: string): number {
  const leftPoints = Array.from(left)
  const rightPoints = Array.from(right)
  const shared = Math.min(leftPoints.length, rightPoints.length)
  for (let index = 0; index < shared; index += 1) {
    const difference = (leftPoints[index]?.codePointAt(0) ?? 0) - (rightPoints[index]?.codePointAt(0) ?? 0)
    if (difference !== 0) return difference
  }
  return leftPoints.length - rightPoints.length
}

/**
 * Canonical JSON text of one value: object keys in code-point order, arrays in
 * their own order, and no insignificant whitespace.
 * @param value - a JSON-expressible value.
 * @returns the canonical text.
 */
export function canonicalize(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(entry => canonicalize(entry)).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort(compareCodePoints)
  return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`
}

/**
 * The content-addressed id of one evidence row.
 * @param semantic - the hash-participating fields of the row.
 * @returns `ev_` followed by the SHA-256 hex digest of the canonical semantic.
 */
export function evidenceId(semantic: EvidenceSemantic): string {
  const canonical = canonicalize({
    operation: semantic.operation,
    parameters: sanitizeForHash(semantic.parameters),
    result: sanitizeForHash(semantic.result),
    confidence: semantic.confidence,
    authority: sanitizeForHash(semantic.authority),
    limitations: sanitizeForHash(semantic.limitations),
    supporting_ev_ids: [...semantic.supporting_ev_ids].sort(compareCodePoints),
  })
  return 'ev_' + createHash('sha256').update(canonical, 'utf8').digest('hex')
}

/**
 * The content-addressed id of one residual unknown: the SHA-256 hex digest of
 * the canonical object holding the whitespace-normalized question and its
 * domain, so the same question written with different spacing is one row.
 * @param question - the question as the caller wrote it.
 * @param domain - the domain the question belongs to.
 * @returns the digest.
 */
export function residualUnknownId(question: string, domain: string): string {
  const canonical = canonicalize({ question: question.replace(/\s+/gu, ' ').trim(), domain })
  return createHash('sha256').update(canonical, 'utf8').digest('hex')
}
