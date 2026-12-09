/**
 * The FTS5 capability probe of the POC library: whether the SQLite build behind
 * this runtime can create the full-text index the library search runs on. The
 * probe runs on its own in-memory database, so it touches no ledger and leaves
 * no file behind.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/fts-probe
 */

import { DatabaseSync } from 'node:sqlite'
import { SecurityPocKbError } from './errors.ts'

/** How the service decides whether FTS5 is available. */
export type Fts5Mode = 'probe' | 'unavailable'

/**
 * Prove that this runtime can create an FTS5 table, or fail with the code every
 * caller routes on. A composition that declares the mode `unavailable` fails
 * the same way without touching the driver, which is how the refusal path is
 * proved on a build whose driver does carry FTS5.
 * @param mode - `probe` to ask the driver, `unavailable` to fail without asking.
 * @throws {SecurityPocKbError} `SECURITY_POC_FTS_UNAVAILABLE` when the driver cannot create an FTS5 table.
 */
export function assertFts5(mode: Fts5Mode): void {
  if (mode === 'unavailable') {
    throw new SecurityPocKbError(
      'The POC knowledge base is configured to run without a full-text index, so its search cannot answer. '
      + 'Set "fts5" to "probe" in the security POC knowledge-base configuration, or unmount the service.',
      'SECURITY_POC_FTS_UNAVAILABLE',
    )
  }
  let handle: DatabaseSync | undefined
  try {
    handle = new DatabaseSync(':memory:')
    handle.exec('CREATE VIRTUAL TABLE clh_poc_fts_probe USING fts5(probe)')
  } catch (error: unknown) {
    throw new SecurityPocKbError(
      'The SQLite build behind this Node.js runtime cannot create an FTS5 table, so the POC knowledge base cannot search its library. '
      + 'Run this Harness on a Node.js build whose bundled SQLite carries FTS5, or unmount the service.',
      'SECURITY_POC_FTS_UNAVAILABLE',
      { cause: error },
    )
  } finally {
    handle?.close()
  }
}
