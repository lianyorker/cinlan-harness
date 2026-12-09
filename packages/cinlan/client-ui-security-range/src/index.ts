/**
 * Node half of the security research panel plugin. The browser half in
 * `src/client/` owns every contribution; this entry exists so the package
 * appears as an ordinary Loader row.
 * @module @cinlan/clh-client-ui-security-range
 */

/** Loader-visible no-op body; the browser half carries the feature. */
export function apply(): void {}
