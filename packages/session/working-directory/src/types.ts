/**
 * Import-free type declarations of the `workingDirectory` Session projection, for Client programs that read it.
 * @module @cinlan/clh-working-directory/types
 */

import type {} from '@cinlan/clh-session-projection/types'

declare module '@cinlan/clh-session-projection/types' {
  interface SessionProjectionMap {
    /** Recorded directory of the Session for observations, or null when none is recorded. */
    workingDirectory: string | null
  }
}
