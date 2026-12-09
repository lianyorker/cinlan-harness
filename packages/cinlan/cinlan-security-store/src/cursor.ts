/**
 * Continuation cursors of the ledger listings: a base64url payload naming the
 * listing and the offset the next page starts at. A cursor is validated on
 * every use, so a stale, foreign, or hand-written one fails the call instead
 * of returning a wrong page.
 * @module @cinlan/clh-cinlan-security-store/src/cursor
 */

import { brandString } from '@cinlan/clh-brand'
import type { Branded } from '@cinlan/clh-brand'
import { SecurityStoreError } from './errors.ts'

/**
 * Opaque continuation token of one ledger listing. The store validates it on
 * every use and no consumer reads inside it, so it crosses package and wire
 * boundaries as a branded string rather than as an interchangeable `string`.
 */
export type LedgerCursor = Branded<'LedgerCursor'>

/** The payload one cursor carries. */
interface CursorPayload {
  readonly v: 1
  readonly scope: string
  readonly offset: number
}

/**
 * Encode the continuation of one listing.
 * @param scope - the listing the cursor continues.
 * @param offset - row offset the next page starts at.
 * @returns the opaque cursor.
 */
export function encodeCursor(scope: string, offset: number): LedgerCursor {
  const payload: CursorPayload = { v: 1, scope, offset }
  return brandString<LedgerCursor>(Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url'))
}

/**
 * Decode one cursor and prove it still addresses this listing.
 * @param cursor - the cursor a caller passed back.
 * @param scope - the listing the cursor must belong to.
 * @param rowCount - rows the listing currently holds; a cursor at or past the end is refused.
 * @returns the row offset the next page starts at.
 * @throws {SecurityStoreError} `SECURITY_STORE_CURSOR_INVALID` when the cursor is unreadable, belongs to another
 * listing, or points at or past the last row.
 */
export function decodeCursor(cursor: LedgerCursor, scope: string, rowCount: number): number {
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
  } catch (_notJson) {
    throw new SecurityStoreError('The listing cursor is not a cursor this ledger issued; call the listing again without a cursor.', 'SECURITY_STORE_CURSOR_INVALID')
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SecurityStoreError('The listing cursor is not a cursor this ledger issued; call the listing again without a cursor.', 'SECURITY_STORE_CURSOR_INVALID')
  }
  const payload = parsed as Record<string, unknown>
  if (payload['v'] !== 1 || payload['scope'] !== scope || typeof payload['offset'] !== 'number'
    || !Number.isInteger(payload['offset']) || payload['offset'] < 0) {
    throw new SecurityStoreError(
      'The listing cursor belongs to another listing or to another ledger version; call the listing again without a cursor.',
      'SECURITY_STORE_CURSOR_INVALID',
    )
  }
  if (payload['offset'] >= rowCount) {
    throw new SecurityStoreError(
      'The listing cursor points past the end of the listing, which changed since the cursor was issued; call the listing again without a cursor.',
      'SECURITY_STORE_CURSOR_INVALID',
    )
  }
  return payload['offset']
}
