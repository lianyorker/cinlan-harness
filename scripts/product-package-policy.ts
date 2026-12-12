/** Non-default package roles retained outside the experimental group. */

/** Product role that does not require a default runtime mount. */
export type ProductPackageCategory = 'optional' | 'sdk' | 'build' | 'test' | 'web-distribution' | 'declarations'

/** One explicitly maintained package role and its reason. */
export interface ProductPackagePolicy {
  /** Why this package remains outside the experimental group. */
  readonly reason: string
  /** The supported product role checked against its directory. */
  readonly category: ProductPackageCategory
}

/**
 * Exceptions to default runtime reachability, keyed by repository-relative package directory.
 * Optional integrations may be reached by an optional bundle without becoming default capabilities.
 */
export const PRODUCT_PACKAGE_POLICY: Readonly<Record<string, ProductPackagePolicy>> = {
  'packages/session-query/tool-session-list': { category: 'optional', reason: 'Explicitly grants model callers read access to runtime Workspace and Session metadata.' },
  'packages/host/authentication-desktop': { category: 'optional', reason: 'Mounted by the private Desktop Host with its parent-process credential, outside default Web profiles.' },
  'packages/core/agent-tool-presentation': { category: 'optional', reason: 'Deprecated selector retained for existing executor configurations.' },
  'packages/browser-use/browser-use': { category: 'optional', reason: 'Service definition used by explicitly selected browser providers.' },
  'packages/computer-use/computer-use': { category: 'optional', reason: 'Service definition used by explicitly selected computer providers.' },
  'packages/lsp/lsp': { category: 'optional', reason: 'Service definition for deployment-configured language servers.' },
  'packages/lsp/lsp-stdio': { category: 'optional', reason: 'Requires an explicit server list and language-server executables.' },
  'packages/lsp/tool-lsp': { category: 'optional', reason: 'Model tools selected together with a configured LSP provider.' },
  'packages/ssh/ssh': { category: 'optional', reason: 'Explicit remote connection and helper configuration.' },
  'packages/ssh/ssh-helper-runtime': { category: 'optional', reason: 'Private executable carrier for explicitly configured SSH connections.' },
  'packages/ssh/fs-ssh': { category: 'optional', reason: 'Remote filesystem provider selected in an SSH composition.' },
  'packages/ssh/sandbox-ssh': { category: 'optional', reason: 'Remote confinement provider selected in an SSH composition.' },
  'packages/ssh/subprocess-ssh': { category: 'optional', reason: 'Remote process provider selected in an SSH composition.' },
  'packages/session/tool-session-control': { category: 'optional', reason: 'Cross-Session messaging enabled explicitly on the disabled clh-web-app row.' },
  'packages/storage/storage-sqlite': { category: 'optional', reason: 'Persistent storage requires an explicit database path and backend selection.' },
  'packages/session/session-persistence-sqlite': { category: 'optional', reason: 'Selected through global or profile Cordis patches; imports retained JSONL history on first open.' },
  'packages/subagent/subagent-acp': { category: 'optional', reason: 'Requires a configured external ACP agent command.' },
  'packages/subagent/subagent-claude-code': { category: 'optional', reason: 'Separately installed native Claude Code agent integration.' },
  'packages/subagent/subagent-codex': { category: 'optional', reason: 'Separately installed native Codex agent integration.' },
  'packages/subagent/subagent-clh-sdk': { category: 'optional', reason: 'Requires an explicitly configured external CLH home.' },
  'packages/connector/linear': { category: 'optional', reason: 'Separately installed app plugin that requires the user to authorize a Linear account.' },
  'packages/connector/notion': { category: 'optional', reason: 'Separately installed app plugin that requires the user to authorize a Notion account.' },
  'packages/connector/tencent-docs': { category: 'optional', reason: 'Separately installed app plugin that requires the user to authorize a Tencent Docs account.' },
  'packages/connector/wecom': { category: 'optional', reason: 'Separately installed app plugin that requires wecom-cli and a user-authorized WeCom bot.' },
  'packages/connector/dingtalk': { category: 'optional', reason: 'Separately installed app plugin that downloads dws and requires a DingTalk account in an organization with CLI access.' },
  'packages/context/tmux-context': { category: 'optional', reason: 'Context contribution requiring a tmux pane.' },
  'packages/fs/tool-str-replace-editor': { category: 'optional', reason: 'Explicit alternative to the default filesystem editing tools.' },
  'packages/connector/feishu': { category: 'optional', reason: 'Separately installed app plugin: the Feishu CLI, its skills, and the account operations of a user-authorized Feishu account.' },
  'packages/connector/tencent-meeting': { category: 'optional', reason: 'Separately installed app plugin that requires tmeet and a user-authorized Tencent Meeting account.' },
  'packages/fs/fs-observation-policy': { category: 'optional', reason: 'Read-before-mutation guard that a deployment enables on the disabled clh-base row.' },
  'packages/sdk/client': { category: 'sdk', reason: 'Published TypeScript embedding client runs in the consumer process.' },
  'packages/typert/generator': { category: 'build', reason: 'Build-time generation of type metadata.' },
  'packages/test-support/agent-loop-testkit': { category: 'test', reason: 'Published agent-loop test harness.' },
  'packages/test-support/tool-testkit': { category: 'test', reason: 'Shared tool definition and execution fixtures for tests and benchmarks.' },
  'packages/test-support/client-runtime': { category: 'test', reason: 'Published browser plugin test harness.' },
  'packages/test-support/llm-mock-server': { category: 'test', reason: 'Published model-provider test server.' },
  'packages/test-support/llm-replay': { category: 'test', reason: 'Published recorded-model replay harness.' },
  'packages/test-support/loader-smoke': { category: 'test', reason: 'Published plugin Loader smoke-test harness.' },
  'packages/test-support/remote-mock': { category: 'test', reason: 'Published typed Remote test proxies.' },
  'packages/test-support/session-snapshot': { category: 'test', reason: 'Published Session snapshot replay harness.' },
  'packages/client/web': { category: 'web-distribution', reason: 'Browser boot kernel bundled into the Web distribution.' },
  'packages/client/ui-dockkit': { category: 'web-distribution', reason: 'Dock layout package composed into the Web distribution.' },
  'packages/cinlan/cinlan-account': { category: 'optional', reason: 'Relay gateway bundle that a profile stacks explicitly; no shipped template selects it.' },
  'packages/cinlan/cinlan-tasks-bundle': { category: 'optional', reason: 'Patch-only bundle that a profile stacks to mount the task sources; no shipped template selects it.' },
  'packages/cinlan/cinlan-tasks': { category: 'optional', reason: 'cinlanTasks Host service, mounted only through cinlan-tasks-bundle.' },
  'packages/cinlan/client-ui-tasks': { category: 'optional', reason: 'Changes tab and Tasks panel, mounted only through cinlan-tasks-bundle.' },
  'packages/cinlan/cinlan-mcp-ssh-bundle': { category: 'optional', reason: 'Patch-only bundle that a profile stacks to mount MCP over SSH; no shipped template selects it.' },
  'packages/cinlan/cinlan-mcp-ssh': { category: 'optional', reason: 'cinlanMcpSsh Host service and its SSH and MCP settings sections, mounted only through cinlan-mcp-ssh-bundle.' },
  'packages/cinlan/cinlan-security-range': { category: 'optional', reason: 'securityRange Host service and engagement store, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-admin': { category: 'optional', reason: 'securityAdmin Host service behind the settings-page Remote namespace over the security services, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/client-ui-security-admin': { category: 'optional', reason: 'Security research settings page, Session panel section, and Environment row, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/client-ui-redaction': { category: 'optional', reason: 'Redaction settings section and right-column tab, mounted only through cinlan-redaction-bundle.' },
  'packages/cinlan/client-ui-security-range': { category: 'optional', reason: 'Security research sidebar entry and engagement panel, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-store': { category: 'optional', reason: 'securityStore Host service and the SQLite ledger database, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-ledger': { category: 'optional', reason: 'securityLedger Host service, the engagement report, and the ledger tools of its session entry, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-finding': { category: 'optional', reason: 'securityFinding Host service and the guarded finding tool of its session entry, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-evidence': { category: 'optional', reason: 'securityEvidence Host service, the redaction every ledger write passes through, and the evidence tools of its session entry, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-score': { category: 'optional', reason: 'securityScore Host service, the machine-score engine, and the score tools of its session entry, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-poc-kb': { category: 'optional', reason: 'securityPocKb Host service, the three-layer read-only POC search, and the POC tools of its session entry, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-preset': { category: 'optional', reason: 'Preset-scoped tool-subset guard mounted only by the six security-research presets of cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-scope': { category: 'optional', reason: 'securityScope Host service and grant store, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-backend': { category: 'optional', reason: 'securityBackend Host service and its local and ssh-exec providers, mounted only through cinlan-security-bundle; its session entry is mounted by a preset.' },
  'packages/cinlan/cinlan-security-egress': { category: 'optional', reason: 'securityEgress Host service and the egress gate the security_exec tool consults, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-toolkit': { category: 'optional', reason: 'securityToolkit Host service, its declared tool manifest and preflight, and the toolchain gate the security_exec tool consults, mounted only through cinlan-security-bundle.' },
  'packages/cinlan/cinlan-security-bundle': { category: 'optional', reason: 'Patch-only bundle that a profile stacks to mount the security-research panel; no shipped template selects it.' },
  'packages/util/ssh-config': { category: 'optional', reason: 'OpenSSH configuration reader shared by the optional cinlan-mcp-ssh package and the experimental environment-ssh-config provider.' },
  'packages/util/package-manifest': { category: 'declarations', reason: 'Shared package metadata declarations have no runtime mount.' },
  'packages/client/config': { category: 'declarations', reason: 'Types of browser-synced plugin configuration; Client Modules implements them and plugins import them type-only.' },
}
