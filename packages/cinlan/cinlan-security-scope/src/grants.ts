/**
 * Internal owner of the grant store: `$CLH_HOME/security/grants/<id>.json`,
 * read from disk on every evaluation so an authorization can never go stale.
 *
 * Every file is validated at this boundary. A record that is not JSON, is not
 * an object, whose `id` differs from its file name, or whose `name`, `scope`,
 * `targets`, or `actions` is missing or malformed is left out with its reason,
 * and the remaining records are still evaluated; one damaged file never
 * removes the rest of the store. `window` is optional: a record without one
 * authorizes at every instant until it is removed, while a declared window
 * that is malformed, names only one of its two instants, or does not start
 * before it ends is left out like any other malformed field.
 *
 * The result is bounded twice: a record larger than {@link MAX_GRANT_FILE_BYTES}
 * is rejected without being read, and at most `limit` records are returned,
 * newest file modification time first (ties ordered by file name), so the
 * records a deployment just wrote are the ones that survive the cap.
 *
 * {@link writeGrant} and {@link removeGrantFile} are the store's only write
 * path. A write validates the record with the same {@link validateGrant} the
 * read path applies, so a record that reaches the directory is one the
 * evaluator accepts; nothing here widens what a grant can authorize.
 *
 * @module @cinlan/clh-cinlan-security-scope/src/grants
 */

import { randomUUID } from 'node:crypto'
import type { Dirent } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { HarnessError } from '@cinlan/clh-error'
import { parseTargetEntry } from './targets.ts'
import type { Grant, GrantAction, GrantScope, GrantWindow } from './types.ts'

/** Suffix of one grant record inside the grants directory. */
export const GRANT_FILE_SUFFIX = '.json'

/**
 * Largest grant record this store reads. Authorization records are small
 * declarations, so the limit is a fixed invariant rather than a deployment
 * knob: it bounds the memory one evaluation spends before any validation runs.
 */
export const MAX_GRANT_FILE_BYTES = 64 * 1024

/** The four scope values a record may carry. */
const SCOPES: readonly GrantScope[] = ['external', 'lab', 'self-owned', 'loopback']

/** The four action classes a record may list and a guarded tool may declare. */
export const GRANT_ACTIONS: readonly GrantAction[] = ['recon', 'scan', 'exploit', 'lateral']

/** Report one file the store left out, with the reason it carries no grant. */
export type GrantSkipReporter = (file: string, reason: string) => void

/** One grant file's outcome: a validated record, or the reason it is rejected. */
export type GrantRead =
  | { readonly ok: true; readonly grant: Grant }
  | { readonly ok: false; readonly reason: string }

/** An ISO-8601 instant with an explicit zone: calendar date, time, optional fraction, `Z` or `±hh:mm`. */
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/

/**
 * Parse one ISO-8601 instant strictly, rejecting impossible calendar dates
 * that `Date.parse` would silently roll over.
 * @param text - the candidate instant.
 * @returns the epoch milliseconds, or undefined when the text is not a valid instant.
 */
function parseInstant(text: string): number | undefined {
  const match = ISO_INSTANT.exec(text)
  if (match === null) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const zone = match[7] ?? 'Z'
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined
  if (hour > 23 || minute > 59 || second > 59) return undefined
  if (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59)) return undefined
  const probe = new Date(0)
  probe.setUTCFullYear(year, month - 1, day)
  probe.setUTCHours(hour, minute, second, 0)
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return undefined
  const parsed = Date.parse(text)
  return Number.isNaN(parsed) ? undefined : parsed
}

/** Whether a value is a non-empty string. */
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

/** Whether a value is one of the four scope values. */
function isScope(value: unknown): value is GrantScope {
  return SCOPES.includes(value as GrantScope)
}

/** Whether a value is one of the four action classes. */
function isAction(value: unknown): value is GrantAction {
  return GRANT_ACTIONS.includes(value as GrantAction)
}

/**
 * Validate one parsed grant record against the file name it was read from.
 * @param value - the parsed JSON value; every field is checked here.
 * @param expectedId - the file name without its `.json` suffix.
 * @returns the record, or the reason it is rejected.
 */
export function validateGrant(value: unknown, expectedId: string): GrantRead {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, reason: 'the record is not a JSON object' }
  }
  const record = value as Record<string, unknown>
  const id = record['id']
  const name = record['name']
  const scope = record['scope']
  const targets = record['targets']
  const actions = record['actions']
  const window = record['window']
  if (!isNonEmptyString(id)) return { ok: false, reason: 'the field "id" is not a non-empty string' }
  if (id !== expectedId) return { ok: false, reason: 'the field "id" does not match the file name' }
  if (!isNonEmptyString(name)) return { ok: false, reason: 'the field "name" is not a non-empty string' }
  if (!isScope(scope)) return { ok: false, reason: 'the field "scope" is not one of ' + SCOPES.join(', ') }
  if (!Array.isArray(targets) || targets.length === 0) {
    return { ok: false, reason: 'the field "targets" is not a non-empty array' }
  }
  for (const target of targets) {
    if (typeof target !== 'string' || parseTargetEntry(target) === undefined) {
      return { ok: false, reason: 'the field "targets" holds an entry that is not an IP address, a CIDR block, or a domain name: ' + JSON.stringify(target) }
    }
  }
  if (!Array.isArray(actions) || actions.length === 0 || !actions.every(isAction)) {
    return { ok: false, reason: 'the field "actions" is not a non-empty array of ' + GRANT_ACTIONS.join(', ') }
  }
  let declaredWindow: GrantWindow | undefined
  if (window !== undefined) {
    if (typeof window !== 'object' || window === null || Array.isArray(window)) {
      return { ok: false, reason: 'the field "window" is not an object' }
    }
    const from = (window as Record<string, unknown>)['from']
    const to = (window as Record<string, unknown>)['to']
    const fromAt = typeof from === 'string' ? parseInstant(from) : undefined
    const toAt = typeof to === 'string' ? parseInstant(to) : undefined
    if (fromAt === undefined || toAt === undefined) {
      return { ok: false, reason: 'the field "window" does not hold two ISO-8601 instants' }
    }
    if (fromAt >= toAt) return { ok: false, reason: 'the field "window" does not start before it ends' }
    declaredWindow = { from: from as string, to: to as string }
  }

  const backends = record['backends']
  if (backends !== undefined && (!Array.isArray(backends) || !backends.every(isNonEmptyString))) {
    return { ok: false, reason: 'the field "backends" is not an array of non-empty strings' }
  }
  const proxyEntries = record['proxyEntries']
  let stageEntries: Partial<Record<GrantAction, string>> | undefined
  if (proxyEntries !== undefined) {
    if (typeof proxyEntries !== 'object' || proxyEntries === null || Array.isArray(proxyEntries)) {
      return { ok: false, reason: 'the field "proxyEntries" is not an object' }
    }
    const parsed: Partial<Record<GrantAction, string>> = {}
    for (const [key, value] of Object.entries(proxyEntries)) {
      if (!isAction(key)) {
        return { ok: false, reason: 'the field "proxyEntries" holds a key that is not one of ' + GRANT_ACTIONS.join(', ') + ': ' + JSON.stringify(key) }
      }
      if (!isNonEmptyString(value)) {
        return { ok: false, reason: 'the field "proxyEntries.' + key + '" is not a non-empty string' }
      }
      parsed[key] = value
    }
    stageEntries = parsed
  }
  const egressPolicy = record['egressPolicy']
  let requireNonHostEgress: boolean | undefined
  if (egressPolicy !== undefined) {
    if (typeof egressPolicy !== 'object' || egressPolicy === null || Array.isArray(egressPolicy)) {
      return { ok: false, reason: 'the field "egressPolicy" is not an object' }
    }
    const declared = (egressPolicy as Record<string, unknown>)['requireNonHostEgress']
    if (declared !== undefined && typeof declared !== 'boolean') {
      return { ok: false, reason: 'the field "egressPolicy.requireNonHostEgress" is not a boolean' }
    }
    requireNonHostEgress = declared
  }
  const evidencePolicy = record['evidencePolicy']
  if (evidencePolicy !== undefined && typeof evidencePolicy !== 'string') {
    return { ok: false, reason: 'the field "evidencePolicy" is not a string' }
  }

  return {
    ok: true,
    grant: {
      id,
      name,
      scope,
      targets: targets as string[],
      actions,
      ...declaredWindow === undefined ? {} : { window: declaredWindow },
      ...backends === undefined ? {} : { backends },
      ...stageEntries === undefined ? {} : { proxyEntries: stageEntries },
      ...egressPolicy === undefined ? {} : { egressPolicy: { ...requireNonHostEgress === undefined ? {} : { requireNonHostEgress } } },
      ...evidencePolicy === undefined ? {} : { evidencePolicy },
    },
  }
}

/** Describe one caught failure for a log line. */
function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Read and validate one grant file.
 * @param file - absolute path of the record.
 * @param expectedId - the file name without its `.json` suffix.
 * @returns the validated record, or the reason it is rejected.
 */
async function readGrant(file: string, expectedId: string): Promise<GrantRead> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    // One unreadable file never removes the rest of the store; the reason names what happened.
    return { ok: false, reason: 'the record could not be read: ' + describe(error) }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (_notJson) {
    return { ok: false, reason: 'the record is not valid JSON' }
  }
  return validateGrant(parsed, expectedId)
}

/** One grant file with the metadata the cap orders by. */
interface GrantFile {
  readonly name: string
  readonly path: string
  readonly modifiedAt: number
}

/**
 * List the grant files of one directory, newest modification time first.
 * @param root - absolute path of the grants directory.
 * @param onSkip - called once per file the listing leaves out.
 * @returns the candidate files, or an empty list when the directory does not exist.
 * @throws when the directory exists but cannot be listed.
 */
async function listGrantFiles(root: string, onSkip: GrantSkipReporter): Promise<GrantFile[]> {
  let entries: Dirent[]
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  const files: GrantFile[] = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(GRANT_FILE_SUFFIX) || entry.name.length === GRANT_FILE_SUFFIX.length) continue
    const path = join(root, entry.name)
    try {
      const stats = await stat(path)
      if (stats.size > MAX_GRANT_FILE_BYTES) {
        onSkip(entry.name, 'the record is larger than ' + String(MAX_GRANT_FILE_BYTES) + ' bytes')
        continue
      }
      files.push({ name: entry.name, path, modifiedAt: stats.mtimeMs })
    } catch (error) {
      onSkip(entry.name, 'the record could not be inspected: ' + describe(error))
    }
  }
  return files.sort((left, right) =>
    right.modifiedAt - left.modifiedAt || left.name.localeCompare(right.name))
}

/**
 * Read the grants the store holds.
 * @param root - absolute path of the grants directory; an absent directory holds no grant.
 * @param limit - maximum number of records returned; the newest files win.
 * @param onSkip - called once per file the store leaves out.
 * @returns the validated records, at most `limit` of them.
 * @throws when the grants directory exists but cannot be listed.
 */
export async function readGrants(
  root: string, limit: number, onSkip: GrantSkipReporter,
): Promise<readonly Grant[]> {
  const files = await listGrantFiles(root, onSkip)
  const selected = files.length <= limit ? files : files.slice(0, limit)
  if (files.length > limit) {
    onSkip('*', 'the store is capped at ' + String(limit) + ' of ' + String(files.length) + ' grants; the newest files are evaluated')
  }
  const grants: Grant[] = []
  for (const file of selected) {
    const read = await readGrant(file.path, file.name.slice(0, -GRANT_FILE_SUFFIX.length))
    if (read.ok) grants.push(read.grant)
    else onSkip(file.name, read.reason)
  }
  return grants
}

/**
 * The identity rule of one grant record and of the file that holds it: 1 to 64
 * characters of lowercase letters, digits, dots, underscores, or hyphens,
 * starting with a letter or a digit. No separator and no leading dot can pass,
 * so the file name built from an id stays inside the grants directory.
 */
export const GRANT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

/**
 * The file that holds one grant.
 * @param root - absolute path of the grants directory.
 * @param id - the record identity.
 * @returns the absolute path of the record file inside `root`.
 * @throws {HarnessError} `SECURITY_SCOPE_GRANT_INVALID` when the id is not a record identity or would leave `root`.
 */
function grantPath(root: string, id: string): string {
  const path = join(root, id + GRANT_FILE_SUFFIX)
  if (!GRANT_ID.test(id) || dirname(resolve(path)) !== resolve(root)) {
    throw new HarnessError(
      `cinlan-security-scope: "${id}" is not a grant id; it must be 1 to 64 characters of lowercase letters, `
      + 'digits, dots, underscores, or hyphens, starting with a letter or a digit',
      'SECURITY_SCOPE_GRANT_INVALID',
    )
  }
  return path
}

/**
 * Write one grant record into the store, replacing the record of the same id.
 *
 * The record is validated by {@link validateGrant} before the directory is
 * touched, so an invalid record never reaches disk. The validated record, not
 * the caller's value, is what gets written, so the file holds exactly what
 * the evaluator reads back. The write is atomic: the text goes to a temporary
 * file in the same directory, that file is read back through {@link readGrant},
 * and only a record that reads back as valid is renamed over the record path.
 *
 * @param root - absolute path of the grants directory; it is created when absent.
 * @param grant - the record to write; its `id` names the file.
 * @throws {HarnessError} `SECURITY_SCOPE_GRANT_INVALID` when the id is not a record identity, the record is
 * invalid, or the serialized record is larger than {@link MAX_GRANT_FILE_BYTES}, and
 * `SECURITY_SCOPE_GRANT_WRITE_FAILED` when the directory, the temporary file, or the rename fails, or when
 * the record does not read back as valid; no partial file is left behind.
 */
export async function writeGrant(root: string, grant: Grant): Promise<void> {
  const path = grantPath(root, grant.id)
  const validated = validateGrant(grant, grant.id)
  if (!validated.ok) {
    throw new HarnessError(
      `cinlan-security-scope: grant "${grant.id}" is not a valid record: ${validated.reason}`,
      'SECURITY_SCOPE_GRANT_INVALID',
    )
  }
  const text = JSON.stringify(validated.grant, null, 2) + '\n'
  if (Buffer.byteLength(text, 'utf8') > MAX_GRANT_FILE_BYTES) {
    throw new HarnessError(
      `cinlan-security-scope: grant "${grant.id}" is larger than ${String(MAX_GRANT_FILE_BYTES)} bytes and is not written`,
      'SECURITY_SCOPE_GRANT_INVALID',
    )
  }
  // The temporary name does not end with the record suffix, so a concurrent read never sees it as a record.
  const temporary = join(root, `${grant.id}.${randomUUID()}.tmp`)
  try {
    await mkdir(root, { recursive: true })
    await writeFile(temporary, text, 'utf8')
    const readBack = await readGrant(temporary, grant.id)
    /* v8 ignore next 6 -- the text written is the validated record, so only a file system that alters it fails here. */
    if (!readBack.ok) {
      throw new HarnessError(
        `cinlan-security-scope: grant "${grant.id}" did not read back as a valid record: ${readBack.reason}`,
        'SECURITY_SCOPE_GRANT_WRITE_FAILED',
      )
    }
  } catch (error) {
    await rm(temporary, { force: true })
    if (error instanceof HarnessError) throw error
    throw new HarnessError(
      `cinlan-security-scope: grant "${grant.id}" could not be written: ${describe(error)}`,
      'SECURITY_SCOPE_GRANT_WRITE_FAILED',
    )
  }
  try {
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true })
    throw new HarnessError(
      `cinlan-security-scope: grant "${grant.id}" could not be put in place: ${describe(error)}`,
      'SECURITY_SCOPE_GRANT_WRITE_FAILED',
    )
  }
}

/**
 * Remove one grant record from the store.
 * @param root - absolute path of the grants directory.
 * @param id - the record identity to remove.
 * @throws {HarnessError} `SECURITY_SCOPE_GRANT_INVALID` when the id is not a record identity,
 * `SECURITY_SCOPE_GRANT_NOT_FOUND` when the store holds no record of that id, and
 * `SECURITY_SCOPE_GRANT_WRITE_FAILED` when the file exists but could not be removed.
 */
export async function removeGrantFile(root: string, id: string): Promise<void> {
  const path = grantPath(root, id)
  try {
    await unlink(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new HarnessError(
        `cinlan-security-scope: the store holds no grant "${id}"`,
        'SECURITY_SCOPE_GRANT_NOT_FOUND',
      )
    }
    throw new HarnessError(
      `cinlan-security-scope: grant "${id}" could not be removed: ${describe(error)}`,
      'SECURITY_SCOPE_GRANT_WRITE_FAILED',
    )
  }
}
