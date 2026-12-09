/**
 * Open sequence and transaction control of the security ledger database. The
 * package owns its `node:sqlite` handle: it depends on no storage provider, so
 * the open sequence, the busy retry, and the transaction keywords live here.
 * @module @cinlan/clh-cinlan-security-store/src/database
 */

import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { DatabaseSync, StatementSync } from 'node:sqlite'
import { SecurityStoreError } from './errors.ts'

/** SQLite primary result code of a locked database; extended codes retain the low byte. */
const SQLITE_BUSY = 5

/**
 * Whether a SQLite failure reports a database locked by another connection.
 * @param error - the caught value.
 * @returns true only for a busy result code.
 */
function isBusy(error: unknown): boolean {
  const code = (error as { errcode?: unknown } | null)?.errcode
  return typeof code === 'number' && (code & 0xff) === SQLITE_BUSY
}

/**
 * Create the database file with owner-only permissions when it is missing.
 * @param path - absolute path of the database file.
 */
async function createDatabaseFile(path: string): Promise<void> {
  try {
    const file = await open(path, 'wx', 0o600)
    await file.close()
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
}

/**
 * Open the ledger database and apply the pragmas every connection needs.
 * Missing directories and the database file are created owner-only, the
 * journal mode is switched to WAL with a busy retry, and a lock that outlasts
 * the busy timeout is reported instead of being worked around.
 * @param path - absolute path of the database file.
 * @param busyTimeoutMs - milliseconds SQLite waits for a lock before failing.
 * @returns the open handle; the caller prepares the schema and owns the handle from then on.
 * @throws {SecurityStoreError} `SECURITY_STORE_LOCKED` when another process holds the database past the timeout.
 */
export async function openDatabase(path: string, busyTimeoutMs: number): Promise<DatabaseSync> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await createDatabaseFile(path)
  const { DatabaseSync } = await import('node:sqlite')
  const handle = new DatabaseSync(path, { timeout: busyTimeoutMs })
  try {
    handle.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL;')
    const deadline = performance.now() + busyTimeoutMs
    for (;;) {
      try {
        handle.exec('PRAGMA journal_mode = WAL')
        break
      } catch (error: unknown) {
        // SQLite can bypass its busy handler during the journal-mode lock upgrade, so the pragma is retried.
        if (!isBusy(error)) throw error
        if (performance.now() >= deadline) {
          throw new SecurityStoreError(
            `Security ledger database "${path}" is locked by another process, which may be writing it; `
            + 'close every other CLH process that uses this Harness home and open the ledger again',
            'SECURITY_STORE_LOCKED',
            { cause: error },
          )
        }
        await new Promise<void>((resolve) => { setImmediate(resolve) })
      }
    }
    return handle
  } catch (error: unknown) {
    handle.close()
    throw error
  }
}

/** One open ledger database with its transaction control and its failure latch. */
export class LedgerDatabase {
  /** The failure that leaves the handle unusable; every later statement rethrows it. */
  private failure: Error | undefined

  /**
   * @param handle - the open `node:sqlite` handle.
   * @param path - absolute path of the database file, named in every failure.
   */
  constructor(private readonly handle: DatabaseSync, readonly path: string) {}

  /**
   * Prepare one statement.
   * @param sql - the statement text; every value travels as a bound parameter.
   * @returns the prepared statement.
   */
  statement(sql: string): StatementSync {
    this.assertHealthy()
    return this.handle.prepare(sql)
  }

  /**
   * Run one operation inside an immediate write transaction.
   *
   * A failed operation rolls back and rethrows its own failure. A failed
   * COMMIT, or a failed ROLLBACK, leaves the outcome of the write unknown, so
   * the handle latches that failure and every later statement rethrows it
   * instead of writing on top of an unknown state.
   * @param operation - the statements to run; it must not open another transaction.
   * @returns the operation's value.
   * @throws {SecurityStoreError} `SECURITY_STORE_UNKNOWN_OUTCOME` when the transaction could not be settled.
   */
  transaction<T>(operation: () => T): T {
    this.assertHealthy()
    this.handle.exec('BEGIN IMMEDIATE')
    let result: T
    try {
      result = operation()
    } catch (error: unknown) {
      try {
        if (this.handle.isTransaction) this.handle.exec('ROLLBACK')
      } catch (rollbackError: unknown) {
        this.failure = new SecurityStoreError(
          `Security ledger database "${this.path}" could not roll back a failed write, so its outcome is unknown; `
          + 'restart the Host before writing to the ledger again',
          'SECURITY_STORE_UNKNOWN_OUTCOME',
          { cause: new AggregateError([error, rollbackError], 'ledger operation and rollback failed') },
        )
        throw this.failure
      }
      throw error
    }
    try {
      this.handle.exec('COMMIT')
      return result
    } catch (commitError: unknown) {
      this.failure = new SecurityStoreError(
        `Security ledger database "${this.path}" could not commit a write, so its outcome is unknown; `
        + 'restart the Host before writing to the ledger again',
        'SECURITY_STORE_UNKNOWN_OUTCOME',
        { cause: commitError },
      )
      try {
        if (this.handle.isTransaction) this.handle.exec('ROLLBACK')
      } catch (rollbackError: unknown) {
        this.failure = new SecurityStoreError(
          `Security ledger database "${this.path}" could not commit or roll back a write, so its outcome is unknown; `
          + 'restart the Host before writing to the ledger again',
          'SECURITY_STORE_UNKNOWN_OUTCOME',
          { cause: new AggregateError([commitError, rollbackError], 'ledger COMMIT and ROLLBACK failed') },
        )
      }
      throw this.failure
    }
  }

  /** Close the handle; the database object is unusable afterwards. */
  close(): void {
    this.handle.close()
  }

  /** Rethrow the latched failure, if a transaction left one. */
  private assertHealthy(): void {
    if (this.failure !== undefined) throw this.failure
  }
}
