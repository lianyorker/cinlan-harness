/** Explicit exceptions and Host packages for the published dependency policy. */

/** Packages treated as Client/Host packages without declaring `clh.client`. */
const CLIENT_FACE_INCLUDE: readonly string[] = []

/** Packages exempted from automatic Client/Host treatment despite declaring `clh.client`. */
const CLIENT_FACE_EXCLUDE: readonly string[] = [
  '@cinlan/clh-api-session-controller',
  '@cinlan/clh-api-workspace-controller',
]

/** Host-only packages whose peer relays are deliberately flattened. */
const HOST_DEPENDENCY_PACKAGES: readonly string[] = [
  '@cinlan/clh-llm',
  '@cinlan/clh-session',
]

/** Required Cordis services whose Host imports are type-only. */
const REQUIRED_SERVICE_PEERS = {
  '@cinlan/clh-api-terminal-controller': ['@cinlan/clh-subprocess'],
} as const satisfies Readonly<Record<string, readonly string[]>>

/** Development-only package relationships not represented by source imports. */
const CONFIGURATION_ONLY_DEV_DEPENDENCIES = {
  '@cinlan/clh-client-locale': ['@cinlan/clh-api-remotes'],
  '@cinlan/clh-client-ui-conversation': [
    '@cinlan/clh-api-remotes',
    '@cinlan/clh-client-ui-workspace',
  ],
  '@cinlan/clh-client-ui-model-selection': ['@cinlan/clh-client-ui-input-trigger'],
  '@cinlan/clh-client-ui-sidebar': ['@cinlan/clh-client-ui-workspace'],
  '@cinlan/clh-client-ui-subagent': ['@cinlan/clh-client-ui-input-trigger'],
  '@cinlan/clh-client-ui-theme': ['@cinlan/clh-api-remotes'],
  '@cinlan/clh-client-ui-tool': ['@cinlan/clh-api-remotes'],
} as const satisfies Readonly<Record<string, readonly string[]>>

/** Workspace packages whose complete runtime surface is safe across duplicate installations. */
const DUPLICATE_SAFE_PACKAGES: readonly string[] = [
  '@cinlan/clh-brand',
  '@cinlan/clh-lazy-require',
  '@cinlan/clh-typert-protocol',
  '@cinlan/clh-util-code-language',
  '@cinlan/clh-util-crypto',
  '@cinlan/clh-util-text-search',
  '@cinlan/clh-util-values',
]

/**
 * Runtime exports whose values remain valid when npm installs another package copy.
 * New entries are forbidden by default. Automated agents must not add an
 * exception; every addition requires explicit human review and a dedicated,
 * prominent heading in the pull request description.
 */
const SAFE_HOST_DEPENDENCY_EXPORTS = {
  '@cinlan/clh-atomic-write': ['withFileLock', 'writeFileAtomic'],
  '@cinlan/clh-deque': ['Deque'],
  // Builds a dispatcher from the resolved proxy policy; the caller owns and closes it.
  '@cinlan/clh-http-proxy': ['createRouteDispatcher'],
  // The Liveshare wire codec and identity helpers are stateless functions over caller-owned values.
  '@cinlan/clh-experimental-liveshare-protocol': [
    'LIVESHARE_CAPABILITIES', 'LIVESHARE_PROTOCOL_VERSION', 'parseRelayFrame', 'parseShareAccessState',
    'parseTunnelWorkerCommand', 'parseTunnelWorkerEvent', 'rawText', 'sendFrame', 'unsupportedFrameRefusal',
    'viewerRequestFields', 'identityFromKey', 'identityKeyOf',
  ],
  // The shipped profile templates are plain data; a consumer reads their bundle names only.
  '@cinlan/clh-official-bundles': ['PROFILE_TEMPLATES'],
  // Messages and assembled blocks are plain data. Each caller owns its assembler.
  '@cinlan/clh-llm': ['BlockAssembler', 'callConfigEquals', 'createUserMessage'],
  '@cinlan/clh-session-format': ['sessionFormatLogFilename'],
  '@cinlan/clh-storage-domain': ['defineDomain'],
  '@cinlan/clh-timeout': ['MAX_TIMER_DELAY_MS'],
  // Both only resolve paths under the caller's Harness home or read a caller-named OpenSSH file; neither keeps state.
  '@cinlan/clh-home-paths': ['clhHomePath', 'clhPath'],
  '@cinlan/clh-ssh-config': ['discoverSshHosts'],
  // Pure text helpers over the caller's own arguments: ssh probe classification and remote-shell quoting.
  '@cinlan/clh-cinlan-mcp-ssh/ssh-command': ['classifyProbe', 'quoteRemote'],
  // The guard's model-facing denial text, shared so every enforcement point reports the same reason.
  '@cinlan/clh-cinlan-security-scope/session': ['denialReason'],
  // The guard's own target vocabulary: a pure parse of one host text, shared so the ledger tools accept exactly what a grant can match.
  '@cinlan/clh-cinlan-security-scope': ['parseHost'],
  // The evidence ledger's redaction: pure functions over the caller's text and rules, shared so every ledger write redacts the same way.
  '@cinlan/clh-cinlan-security-evidence/redact': ['compileRedactRules', 'redactValue'],
  // Both operate only on the caller's subprocess service and handle; the module memoizes only the binary path.
  '@cinlan/clh-util-ripgrep': ['readRipgrepLines', 'spawnRipgrep'],
  '@cinlan/schemastery': ['default'],
} as const satisfies HostDependencyExports

/** Runtime exports that require every consumer to resolve the provider's shared peer instance. */
const PEER_REQUIRED_HOST_EXPORTS = {
  // Agent notifications must use the installed Agent and scope dispatch implementation.
  '@cinlan/clh-agent': ['emitAgentEvent'],
  // Profile settings must match the installed Node provider's configuration schema.
  '@cinlan/clh-ptc-runtime-node/configuration': ['resolvePersistentExecution'],
  // CUA mounts the installed provider and shares registry error classes with PTC.
  '@cinlan/clh-ptc-runtime-node': ['default'],
  '@cinlan/clh-tool-registry-ptc': ['PtcToolRegistry'],
  // CUA checks UserQuestionError and preserves AttachmentError from image admission; longEdgeDimensions is pure
  // arithmetic that rides the same peer.
  '@cinlan/clh-attachment': ['admitEncodedImages', 'longEdgeDimensions'],
  '@cinlan/clh-user-questions': ['UserQuestionError'],
  // The tool registry and every subclass rely on `instanceof` against one HarnessError class.
  '@cinlan/clh-error': ['HarnessError'],
  // The Remote plugin uses the injected credential service; its key helper follows that peer.
  '@cinlan/clh-credentials': ['credentialKey'],
  // `instanceof` checks need the translator's own class instance.
  '@cinlan/clh-experimental-translator': ['TranslationError'],
  // Stateless; a safe classification would turn the forge panel's forge and worktree peers into dependencies.
  '@cinlan/clh-experimental-forge': ['changeRequestKey'],
  '@cinlan/clh-experimental-worktree': ['generatedWorktreeName', 'CREATED_RECORD', 'createdWorktreeSchema'],
  // Stateless; the injected WebServer remains a peer.
  '@cinlan/clh-host-webserver': ['normalizeBindAddress'],
  // A server saved from the Connectors form must match the installed MCP manager's server row schema.
  '@cinlan/clh-mcp-manager/server': ['Config'],
  // The forge panel matches ctx.fs failures with `instanceof FsError`.
  '@cinlan/clh-fs': ['FsError'],
  '@cinlan/clh-scope': ['carrierKeyOf', 'createScope', 'scopeChainOf', 'scopeOf', 'scopeTarget'],
  // appendPluginRecord writes through the Session class's private log; pluginRecordOf is stateless.
  // The Cinlan chat importer validates its seed with the installed Session log validation before storing it.
  '@cinlan/clh-session': ['SESSION_FORMAT_VERSION', 'appendPluginRecord', 'pluginRecordOf', 'validateSessionLog'],
  '@cinlan/clh-session-persistence': ['SessionPersistenceNotFoundError'],
  // Imported titles follow the installed title service's normalization.
  '@cinlan/clh-session-title': ['normalizeSessionTitle'],
  // Error classes have instance identity; CUA and Liveshare throw the registry's own copy so `instanceof` against it matches.
  '@cinlan/clh-tools': ['defineTool', 'ToolArgsError', 'ToolContextUnavailableError', 'RUN_CODE_NAME'],
  // Readers recognize a deadline's TimeoutReason only by `instanceof` against their own copy.
  '@cinlan/clh-timeout': ['deadline', 'timeoutOf'],
  // Imported web tool results must render exactly like the installed web tools' results and cards.
  '@cinlan/clh-tool-web': ['fetchMetaFromValue', 'formatFetchOutput', 'formatSearchOutput', 'searchMetaFromValue'],
} as const satisfies HostDependencyExports

/** Exact import specifier to reviewed runtime exports. */
type HostDependencyExports = Readonly<Record<string, readonly string[]>>

/** Complete configurable input to package dependency classification. */
export interface PackageDependencyPolicy {
  readonly clientFaceInclude: readonly string[]
  readonly clientFaceExclude: readonly string[]
  readonly hostPackages: readonly string[]
  readonly requiredServicePeers?: Readonly<Record<string, readonly string[]>>
  readonly configurationOnlyDevDependencies: Readonly<Record<string, readonly string[]>>
  readonly duplicateSafePackages?: readonly string[]
  readonly safeHostDependencyExports: HostDependencyExports
  readonly peerRequiredHostExports: HostDependencyExports
}

/** Repository dependency policy consumed by verification and benchmarking. */
export const PACKAGE_DEPENDENCY_POLICY: PackageDependencyPolicy = {
  clientFaceInclude: CLIENT_FACE_INCLUDE,
  clientFaceExclude: CLIENT_FACE_EXCLUDE,
  hostPackages: HOST_DEPENDENCY_PACKAGES,
  requiredServicePeers: REQUIRED_SERVICE_PEERS,
  configurationOnlyDevDependencies: CONFIGURATION_ONLY_DEV_DEPENDENCIES,
  duplicateSafePackages: DUPLICATE_SAFE_PACKAGES,
  safeHostDependencyExports: SAFE_HOST_DEPENDENCY_EXPORTS,
  peerRequiredHostExports: PEER_REQUIRED_HOST_EXPORTS,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether a package manifest declares a dynamically loaded Client entry. */
export function hasClientDeclaration(clhField: unknown): boolean {
  return isRecord(clhField) && Object.hasOwn(clhField, 'client')
}
