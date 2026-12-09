/**
 * Types of the preset tool-subset guard.
 *
 * @module @cinlan/clh-cinlan-security-preset/src/types
 */

/** The validated lists one preset applies. */
export interface ToolPolicy {
  /** Names removed from visibility and denied at execution. */
  readonly deny: readonly string[]
  /** Names the guard admits; every other name is denied at execution. */
  readonly allow: readonly string[]
}
