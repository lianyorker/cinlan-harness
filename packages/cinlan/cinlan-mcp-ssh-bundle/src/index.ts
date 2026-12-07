/**
 * The MCP over SSH bundle carries no code: `cordis.patch.yml` inserts the `cinlan-mcp-ssh` row, and the
 * implementation package comes from the same installation as the running clh.
 * @module @cinlan/cinlan-mcp-ssh-bundle
 */

/** Loader-visible no-op body; the bundle patch is the contribution. */
export function apply(): void {}
