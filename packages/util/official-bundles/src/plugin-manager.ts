/** The package names the plugin manager protects, hides, orders, or marks experimental. */

/**
 * Plugin packages the plugin manager refuses to disable or remove, because management itself needs them; a bundle that
 * contains one is read-only as well. Removing a name drops only this `management-required` refusal; the manager's own
 * entry, installation-carried bundles, and unaddressable rows stay protected by their own rules.
 */
export const PROTECTED_PLUGINS: ReadonlySet<string> = new Set([
  '@cinlan/clh-plugin-manager', '@cinlan/cordis-plugin-loader',
  '@cinlan/cordis-plugin-include', '@cinlan/clh-api-gateway',
  '@cinlan/clh-host-webserver', '@cinlan/clh-client-modules',
  '@cinlan/clh-client-ui-plugin-manager',
  '@cinlan/clh-host-plugin-inventory', '@cinlan/clh-typert-registry',
  '@cinlan/clh-api-remotes', '@cinlan/clh-api-remote-access',
  '@cinlan/cordis-plugin-timer', '@cinlan/clh-client-connection',
  '@cinlan/clh-host-frontend-static', '@cinlan/clh-tools',
  '@cinlan/clh-hmr',
])

/**
 * Built-in profile bundles, the standalone worktree tool, and the Computer Use MCP profile
 * bundle, which have no plugin manager page.
 * Their Host availability and activation stay intact.
 */
export const HIDDEN_BUNDLES: ReadonlySet<string> = new Set([
  '@cinlan/clh-base',
  '@cinlan/clh-web-app',
  '@cinlan/clh-headless',
  '@cinlan/clh-sdk-app',
  '@cinlan/clh-acp-app',
  '@cinlan/clh-sdk-minimal',
  '@cinlan/clh-experimental-tool-worktree',
  '@cinlan/clh-cua-mcp',
])

/** Bundles whose plugin manager cards and details require the Desktop renderer. */
export const DESKTOP_ONLY_BUNDLES: ReadonlySet<string> = new Set([
  '@cinlan/clh-office-frame-forwarding-bundle',
])

/**
 * The optional bundles the plugin manager's main and More lists rank first, in this order. {@link MORE_BUNDLES}, not
 * this list, decides whether a bundle appears on the main list.
 */
export const EXTENSION_BUNDLES: readonly string[] = [
  '@cinlan/clh-experimental-voice-input-bundle',
  '@cinlan/clh-read-aloud-bundle',
  '@cinlan/clh-experimental-plugin-market-bundle',
  '@cinlan/clh-experimental-auto-review',
]

/**
 * The optional bundles the plugin manager's main list leaves out until the profile enables them; its More list,
 * which includes every eligible bundle, ranks them last in this order.
 */
export const MORE_BUNDLES: readonly string[] = [
  '@cinlan/clh-experimental-inspector-profile',
  '@cinlan/clh-cua-bundle',
  '@cinlan/clh-timeline',
  '@cinlan/clh-experimental-terminal-bundle',
  '@cinlan/clh-experimental-cot-translation-bundle',
  '@cinlan/clh-experimental-session-search',
  '@cinlan/clh-experimental-session-titles-bundle',
  '@cinlan/clh-experimental-badge-skill-bundle',
  '@cinlan/clh-experimental-ralph-bundle',
  '@cinlan/clh-cinlan-chat-import',
  '@cinlan/clh-office-frame-forwarding-bundle',
  '@cinlan/clh-subagent-codex',
  '@cinlan/clh-subagent-claude-code',
]

/** Official bundles the plugin manager marks with the Experimental badge. */
export const EXPERIMENTAL_BUNDLES: ReadonlySet<string> = new Set([
  '@cinlan/clh-cua-bundle',
  '@cinlan/clh-cua-mcp',
  '@cinlan/clh-timeline',
  '@cinlan/clh-experimental-terminal-bundle',
  '@cinlan/clh-experimental-voice-input-bundle',
  '@cinlan/clh-read-aloud-bundle',
  '@cinlan/clh-experimental-auto-review',
  '@cinlan/clh-experimental-inspector-profile',
  '@cinlan/clh-experimental-forge-bundle',
  '@cinlan/clh-experimental-tool-worktree',
  '@cinlan/clh-experimental-cot-translation-bundle',
  '@cinlan/clh-experimental-session-search',
  '@cinlan/clh-experimental-session-titles-bundle',
  '@cinlan/clh-experimental-badge-skill-bundle',
  '@cinlan/clh-experimental-ralph-bundle',
  '@cinlan/clh-experimental-plugin-market-bundle',
  '@cinlan/clh-experimental-liveshare',
  '@cinlan/clh-cinlan-chat-import',
  '@cinlan/clh-client-ui-connectors',
  '@cinlan/clh-office-frame-forwarding-bundle',
])
