/**
 * One-time import of the file layout the first milestone wrote: one directory
 * per engagement under `$CLH_HOME/security/engagements`, each holding
 * `engagement.json`. The import runs on every open, validates every record,
 * never overwrites a row the table already holds, and reports each directory
 * it leaves out, so one damaged record never removes the rest and a repeated
 * open changes nothing.
 * @module @cinlan/clh-cinlan-security-store/src/import
 */

import type { Dirent } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { LedgerDatabase } from './database.ts'
import type { NewEngagement } from './types.ts'

/** File name of one engagement record inside its directory. */
export const ENGAGEMENT_FILE = 'engagement.json'

/** Report one directory the import left out, with the reason it carries no record. */
export type EngagementSkipReporter = (directory: string, reason: string) => void

/** One engagement file's outcome: a record to import, or the reason it is rejected. */
type EngagementRead =
  | { readonly ok: true; readonly record: NewEngagement }
  | { readonly ok: false; readonly reason: string }

/**
 * Read one engagement file and validate its fields.
 * @param directory - absolute path of the engagement directory.
 * @returns the record to import, or the reason the file is rejected.
 */
async function readEngagement(directory: string): Promise<EngagementRead> {
  let text: string
  try {
    text = await readFile(join(directory, ENGAGEMENT_FILE), 'utf8')
  } catch (error: unknown) {
    // One unreadable directory never removes the rest of the import; the reason names what happened.
    const code = (error as NodeJS.ErrnoException).code
    return {
      ok: false,
      reason: code === 'ENOENT'
        ? ENGAGEMENT_FILE + ' is missing'
        : 'the record could not be read: ' + (error instanceof Error ? error.message : String(error)),
    }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (_notJson) {
    return { ok: false, reason: ENGAGEMENT_FILE + ' is not valid JSON' }
  }
  return validateEngagement(parsed)
}

/**
 * Validate one parsed engagement file.
 * @param value - the parsed JSON value; every field is checked at this file boundary.
 * @returns the record to import, or the reason the file is rejected.
 */
function validateEngagement(value: unknown): EngagementRead {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: ENGAGEMENT_FILE + ' is not a JSON object' }
  }
  const record = value as Record<string, unknown>
  const id = record['id']
  const name = record['name']
  const status = record['status']
  const createdAt = record['createdAt']
  if (typeof id !== 'string' || id.length === 0) return { ok: false, reason: 'the field "id" is not a non-empty string' }
  if (typeof name !== 'string' || name.length === 0) return { ok: false, reason: 'the field "name" is not a non-empty string' }
  if (typeof status !== 'string' || status.length === 0) return { ok: false, reason: 'the field "status" is not a non-empty string' }
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    return { ok: false, reason: 'the field "createdAt" is not an ISO-8601 instant' }
  }
  return { ok: true, record: { id, name, status, createdAt } }
}

/**
 * Import every valid engagement file of one directory into the table.
 *
 * The table is the authority: a row whose id already exists is left exactly as
 * it is, so the import is idempotent and never restores a record the ledger
 * has since changed.
 * @param database - the open ledger database.
 * @param root - absolute path of the engagements directory; an absent directory imports nothing.
 * @param onSkip - called once per directory the import leaves out.
 * @returns the number of rows the import added.
 */
export async function importEngagementFiles(
  database: LedgerDatabase,
  root: string,
  onSkip: EngagementSkipReporter,
): Promise<number> {
  let entries: Dirent[]
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0
    onSkip('*', 'the engagements directory could not be listed: ' + (error instanceof Error ? error.message : String(error)))
    return 0
  }
  const records: NewEngagement[] = []
  for (const entry of [...entries].sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isDirectory()) continue
    const read = await readEngagement(join(root, entry.name))
    if (read.ok) records.push(read.record)
    else onSkip(entry.name, read.reason)
  }
  return database.transaction(() => {
    const insert = database.statement(
      'INSERT INTO engagement (id, name, status, scope, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?) '
      + 'ON CONFLICT (id) DO NOTHING',
    )
    let added = 0
    for (const record of records) {
      added += Number(insert.run(record.id, record.name, record.status, record.createdAt, record.createdAt).changes)
    }
    return added
  })
}
