/** The bundle package names the clh installation selects, offers, installs on demand, or retires. */

/** Installation-owned defaults used when a shipped profile is first opened. */
export interface ProfileTemplate {
  /** Ordered bundle layer list. */
  bundles: readonly string[]
}

/** The shipped profile templates auto-initialized on first use, by name. */
export const PROFILE_TEMPLATES: Record<string, ProfileTemplate> = {
  acp: {
    bundles: ['@cinlan/clh-base', '@cinlan/clh-acp-app'],
  },
  web: {
    bundles: ['@cinlan/clh-base', '@cinlan/clh-web-app', '@cinlan/cinlan-account', '@cinlan/cinlan-security-bundle', '@cinlan/cinlan-redaction-bundle'],
  },
  headless: {
    bundles: ['@cinlan/clh-base', '@cinlan/clh-headless'],
  },
  sdk: {
    bundles: ['@cinlan/clh-base', '@cinlan/clh-sdk-app'],
  },
  'sdk-minimal': {
    bundles: ['@cinlan/clh-sdk-minimal'],
  },
}

/**
 * Installation-owned bundle tuples that an earlier release wrote into a shipped profile; app-boot replaces an exact
 * match with the {@link PROFILE_TEMPLATES} entry of the same name and leaves every other list untouched.
 */
export const INSTALLATION_OWNED_PROFILE_TUPLES: Readonly<Record<string, readonly string[]>> = {
  headless: ['@cinlan/clh-base', '@cinlan/clh-web-app', '@cinlan/clh-headless'],
}

/** Bundles an earlier release shipped and the installation no longer carries; app-boot removes them from profiles. */
export const RETIRED_BUNDLES: ReadonlySet<string> = new Set([
  // The Web composition mounts Schedule itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.0-rc.2/schedule-bundle-retired/guide.md)).
  '@cinlan/clh-experimental-schedule-bundle',
  '@cinlan/clh-experimental-agent-team-profile',
  // The Web composition mounts personalized recommendations itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.2-rc.5/personalized-recommendations-bundle-retired/guide.md)).
  '@cinlan/clh-personalized-recommendations',
])

/** The bundle list a `clh plugin` init uses for a name with no shipped template. */
export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@cinlan/clh-base']

/**
 * The bundles the clh installation ships for a person to switch on: each a
 * runtime dependency of the installation that declares `clh.bundle.patch`,
 * an `icon`, and `./locale/*.json` display metadata, selected by no shipped
 * template, and offered switched off by the plugin manager when listed
 * ([rationale](../../../../.agents/notes/implemented/process/2026-09-15-shipped-optional-bundles.md),
 * [admission](../../../../.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.md)).
 */
export const OPTIONAL_BUNDLES: readonly string[] = [
  '@cinlan/clh-cua-bundle',
  '@cinlan/clh-cua-mcp',
  '@cinlan/clh-timeline',
  '@cinlan/clh-office-frame-forwarding-bundle',
  '@cinlan/clh-experimental-session-search',
  '@cinlan/clh-experimental-ralph-bundle',
  '@cinlan/clh-experimental-terminal-bundle',
  '@cinlan/clh-experimental-badge-skill-bundle',
  '@cinlan/clh-experimental-session-titles-bundle',
  '@cinlan/clh-experimental-voice-input-bundle',
  '@cinlan/clh-read-aloud-bundle',
  '@cinlan/clh-experimental-cot-translation-bundle',
  '@cinlan/clh-experimental-auto-review',
  '@cinlan/clh-experimental-inspector-profile',
  '@cinlan/clh-experimental-liveshare',
  '@cinlan/clh-experimental-plugin-market-bundle',
  '@cinlan/clh-experimental-tool-worktree',
  '@cinlan/clh-experimental-forge-bundle',
  '@cinlan/clh-cinlan-chat-import',
  '@cinlan/clh-client-ui-connectors',
]

/** Public CLH release members available through the ordinary on-demand bundle installer. */
export const ON_DEMAND_BUNDLES: readonly string[] = [
  '@cinlan/clh-subagent-claude-code',
  '@cinlan/clh-subagent-codex',
]

/**
 * The official connector bundles: public CLH release members published at the CLH version and installed separately.
 * The installation does not ship them, and the plugin manager does not list one until a profile installs it.
 * `OFFICIAL_CONNECTOR_CATALOG` embeds their metadata in this order.
 */
export const CONNECTOR_BUNDLES: readonly string[] = [
  '@cinlan/clh-feishu',
  '@cinlan/clh-wecom',
  '@cinlan/clh-dingtalk',
  '@cinlan/clh-tencent-meeting',
  '@cinlan/clh-notion',
  '@cinlan/clh-tencent-docs',
  '@cinlan/clh-linear',
]
