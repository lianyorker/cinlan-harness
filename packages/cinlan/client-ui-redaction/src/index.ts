/**
 * Node half of the redaction browser plugin. The browser half in `src/client/`
 * owns every contribution; this entry exists so the package appears as an
 * ordinary Loader row.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-client-ui-redaction
 */

/** Loader-visible no-op body; the browser half carries the feature. */
export function apply(): void {}
