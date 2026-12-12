/**
 * Node half of the cinlan-redaction composition bundle. The bundle is a patch
 * vessel: its rows mount through `cordis.patch.yml`, and this entry exists so
 * the package satisfies the workspace's host build like every other member.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-redaction-bundle
 */

/** Loader-visible no-op body; the patch carries the feature. */
export function apply(): void {}
