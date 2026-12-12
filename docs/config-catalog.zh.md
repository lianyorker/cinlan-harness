<!-- 由 scripts/gen-config-catalog.ts 生成——请勿手工编辑。
     运行 `pnpm run gen-config-catalog` 重新生成。 -->

# 插件配置目录

[English](config-catalog.md) | 中文

每个 `config:` 块均可由 `cordis.yml` 条目设置：针对每个可加载的 harness 包，原样列出其 `apply` 函数或服务构造函数接收的配置声明（包括 JSDoc），并附上所有引用类型——包内类型直接粘贴，其他类型则提供链接。粘贴的内容是插件声明的完整配置类型——运行时 schema 有意排除的字段是仅供运行时使用的 seam（其自身的 JSDoc 会如此说明），不能通过 `cordis.yml` 设置。这是以**部署**为轴的参考文档——插件作者所依据的连接方式请参阅各[子系统页面](subsystems/core.zh.md)中的生成 `cordis-surface` 区域，面向模型的工具 schema 请参阅[工具目录](tool-catalog.zh.md)，而 [subsystems/](subsystems/core.zh.md) 则记录了这些声明所引用的类型。

本文件的两种语言版本都由源代码（`scripts/gen-config-catalog.ts`）生成，并通过 `pnpm run verify-config-catalog`（`doc-sync` 的一部分）验证新鲜度——请勿手工编辑。声明块使用 `ts config-catalog` 围栏（doc-typecheck 会跳过它，因为单独引用导入项的声明无法独立编译）。生成器还会将运行时 schemastery schema 与粘贴的声明进行交叉核对——每个经 schema 验证的键（包括嵌套键）都必须能在声明的配置类型中找到——因此，粘贴内容无法隐藏加载器接受的字段。

每个包的条目用三个标识符标注：`inject` 列出插件注入的服务键，其 `cordis.yml` 树还必须加载这些服务的提供者；`refs` 列出声明引用、但未粘贴在此处的类型；`source` 链接到声明配置的源文件。范围限定为 harness 层级（`packages/`）；配置树还可能加载的 vendored cordis 插件（控制台日志记录器等）固定为上游源代码（参见 [vendoring policy](../vendor/README.md)），未收录于此目录。

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-acp -->
<a id="cinlanclh-acp"></a>

## `@cinlan/clh-acp`

- `inject`: `agents` · `llm` · `sessionPersistence` · `sessions`
- `refs`: `Stream` (`@agentclientprotocol/sdk`)
- `source`: [`packages/acp/acp/src/index.ts:74`](../packages/acp/acp/src/index.ts)

```ts config-catalog
/** Plugin config: the provider/model selection used for each ACP-created agent. */
export interface AcpConfig {
  /** Provider route for created agents. */
  provider?: string
  /** Model name for created agents. */
  model?: string
  /** Maximum summaries returned by one session/list page. */
  sessionListPageSize?: number
  /** Runtime-only transport override; production uses stdio. */
  stream?: Stream
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-acp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-action-cards -->
<a id="cinlanclh-action-cards"></a>

## `@cinlan/clh-action-cards`

- `inject`: `agents` · `sessionProjections` · `remoteAccess`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/interaction/action-cards/src/index.ts:21`](../packages/interaction/action-cards/src/index.ts)

```ts config-catalog
/** The user switch for the skills that offer cards. */
export interface Config {
  /**
   * List the skills that kinds register through `skillProvider` in later skill catalogs; Settings → General edits it.
   * Off, those skills can be neither listed nor loaded, while a card block the model still writes becomes a card.
   * Defaults to `true`.
   */
  enabled: Volatile<boolean>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-action-cards -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-default-model -->
<a id="cinlanclh-agent-default-model"></a>

## `@cinlan/clh-agent-default-model`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/core/agent-default-model/src/index.ts:25`](../packages/core/agent-default-model/src/index.ts)

```ts config-catalog
/** Default model selection supplied by plugin configuration. */
export interface Config {
  /** Registered provider route. */
  provider: Volatile<string>
  /** Provider-owned model id. */
  model: Volatile<string>
  /** Adapter-owned reasoning effort; omission follows the provider default. */
  reasoningEffort: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-default-model -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-instructions -->
<a id="cinlanclh-agent-instructions"></a>

## `@cinlan/clh-agent-instructions`

- `inject`: `agents` · `workingDirectory`
- `source`: [`packages/context/agent-instructions/src/config.ts:18`](../packages/context/agent-instructions/src/config.ts)

```ts config-catalog
/** User-facing workspace instruction loader configuration. */
export interface Config {
  /** Directory entries that identify the project root while walking upward from the current working directory. */
  projectRootMarkers?: string[]
  /**
   * UTF-8 byte cap for each instruction chain (user-global, project) within one
   * rendered baseline or dynamic batch, so a baseline or batch holding both
   * chains is at most twice this size; non-positive or non-finite disables loading.
   */
  maxBytes: number
  /** Maximum UTF-8 bytes read from one instruction file; larger files are ignored. */
  maxSourceBytes?: number
  /**
   * Ordered same-directory project candidates; every existing file loads, with
   * per-directory trimmed-content duplicates collapsed to the earliest candidate.
   */
  instructionFileCandidates?: string[]
  /**
   * Ordered same-directory local-overlay candidates loaded after the base files
   * under the same per-directory trimmed-content dedup; empty disables the overlay.
   */
  localInstructionFileCandidates?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-instructions -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-loop -->
<a id="cinlanclh-agent-loop"></a>

## `@cinlan/clh-agent-loop`

- `inject`: `agents` · `sessions` · `llm` · `tools` · `systemPrompt` · `sessionProjections`
- `refs`: [`AgentOptions`](subsystems/core.zh.md) · [`SessionId`](subsystems/core.zh.md) · `Volatile` (`@cinlan/cosmokit`)
- `source`: [`packages/core/agent-loop/src/index.ts:251`](../packages/core/agent-loop/src/index.ts)

```ts config-catalog
/** Agent-loop plugin configuration. */
export interface Config {
  /**
   * Maximum parallel-safe calls in flight per agent step. `1` is serial;
   * omission defaults to {@link DEFAULT_MAX_PARALLEL_TOOL_CALLS}.
   */
  maxParallelToolCalls: Volatile<number>
  /** Agents created or resumed at plugin startup; a resumed agent records its configured route as the Session's model selection. */
  agents: (AgentOptions & {
    /** Stable config label used in logs and as the fresh combined-id prefix. */
    id: string
    /** Optional stable identity; remounts resume its materialized history, while first use creates it fresh. */
    sessionId?: SessionId
    /** Optional workspace for a fresh session. */
    cwd?: string
    /** Persisted session to resume instead of creating a fresh session. */
    resumeSessionId?: SessionId
  })[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-loop -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-preset -->
<a id="cinlanclh-agent-preset"></a>

## `@cinlan/clh-agent-preset`

- `inject`: `agentPresets`
- `refs`: [`PresetDefinition`](../packages/preset/agent-preset-registry/src/index.ts)
- `source`: [`packages/preset/agent-preset/src/index.ts:9`](../packages/preset/agent-preset/src/index.ts)

```ts config-catalog
/** Definition submitted to the preset registry. */
export type Config = PresetDefinition
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-preset -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-preset-registry -->
<a id="cinlanclh-agent-preset-registry"></a>

## `@cinlan/clh-agent-preset-registry`

- `inject`: `loader` · `sessionProjections` · `agents`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/preset/agent-preset-registry/src/preset.ts:18`](../packages/preset/agent-preset-registry/src/preset.ts)

```ts config-catalog
/** Registry selection policy. */
export interface Config {
  /** Deployment default when the caller omits a preset. Without one, such a caller fails. */
  default?: string
  /** User-selected default; edited through Settings. */
  selectedDefault: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-preset-registry -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-team -->
<a id="cinlanclh-agent-team"></a>

## `@cinlan/clh-agent-team`

- `inject`: `agents` · `sessions` · `sessionPersistence` · `sessionProjections` · `subagents`
- `source`: [`packages/team/agent-team/src/types.ts:136`](../packages/team/agent-team/src/types.ts)

```ts config-catalog
/** Team-service defaults and deployment limits. */
export interface Config {
  /** Enable new roots without a saved selection before their first step; defaults to false. Resumes retain saved mode. */
  readonly defaultEnabled?: boolean
  /** Maximum non-deleted tasks retained by one Team. */
  readonly maxTasks?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-team -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-agent-tool-presentation -->
<a id="cinlanclh-agent-tool-presentation"></a>

## `@cinlan/clh-agent-tool-presentation`

- `inject`: `tools`
- `source`: [`packages/core/agent-tool-presentation/src/index.ts:25`](../packages/core/agent-tool-presentation/src/index.ts)

```ts config-catalog
/**
 * Plugin config.
 * @deprecated Select the native or PTC root registry plugin directly instead of configuring a mode.
 */
export interface Config {
  /**
   * The form this agent's model sees. `native` sends every visible schema,
   * `ptc` sends only `run_code` plus a generated SDK.
   * Required rather than defaulted: the deployment default is what a preset
   * without this row already gets, so an omitted value would mean the row was
   * composed for nothing.
   */
  mode: 'native' | 'ptc'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-agent-tool-presentation -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-gateway -->
<a id="cinlanclh-api-gateway"></a>

## `@cinlan/clh-api-gateway`

- `inject`: `typert` · `remoteAccess`
- `source`: [`packages/api/gateway/src/index.ts:158`](../packages/api/gateway/src/index.ts)

```ts config-catalog
/** Gateway transport configuration. */
export interface Config {
  /** WebSocket Ping interval from 1 through 2,147,483,647 milliseconds. @default 2000 */
  readonly websocketHeartbeatIntervalMs?: number
  /** Buffered uplink frame bytes one logical stream may hold before it fails with `gateway/uplink-overflow`. @default 262144 */
  readonly streamInboxBytes?: number
  /**
   * Encoded downlink bytes one WebSocket connection may have queued and unwritten before every logical stream on it
   * pauses reading its source. Items leave in the order their streams produced them. @default 1048576
   */
  readonly streamOutboxBytes?: number
  /** Per-message compression for the Remote stream WebSocket; `'none'` disables the extension. @default 'deflate' */
  readonly websocketCompression?: 'none' | 'deflate'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-gateway -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-job-controller -->
<a id="cinlanclh-api-job-controller"></a>

## `@cinlan/clh-api-job-controller`

- `inject`: `jobs` · `typert`
- `source`: [`packages/api/job-controller/src/index.ts:35`](../packages/api/job-controller/src/index.ts)

```ts config-catalog
/** Job Controller deployment policy. */
export interface Config {
  /** Coalescing window after a registry commit before the next rows or output read, in milliseconds (default 100). */
  readonly observeFlushMs?: number
  /** Soft byte budget per observation output frame (default 65536); one larger chunk ships whole. */
  readonly observeMaxFrameBytes?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-job-controller -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-session-controller -->
<a id="cinlanclh-api-session-controller"></a>

## `@cinlan/clh-api-session-controller`

- `inject`: `agentDefaultModel` · `agents` · `attachments` · `fileUploads` · `fs` · `llm` · `remoteAccess` · `sessions` · `sessionProjections` · `sessionQuery` · `typert` · `typertGateway` · `workspaceRegistry`
- `source`: [`packages/api/session-controller/src/index.ts:83`](../packages/api/session-controller/src/index.ts)

```ts config-catalog
/** Session Controller deployment policy. */
export interface Config {
  /** Override platform desktop-opener detection. */
  readonly nativeOpen?: boolean
  /** Positive integral milliseconds of list work before yielding between complete rows. */
  readonly listWorkSliceMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-session-controller -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-settings-controller -->
<a id="cinlanclh-api-settings-controller"></a>

## `@cinlan/clh-api-settings-controller`

- `source`: [`packages/api/settings-controller/src/index.ts:35`](../packages/api/settings-controller/src/index.ts)

```ts config-catalog
/** Host integrations replaceable by direct unit tests. */
export interface SettingsControllerInternals {
  /** Host text-editor integration used to open the settings document. */
  readonly openTextFile?: (path: string, signal: AbortSignal) => Promise<void>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-settings-controller -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-terminal-controller -->
<a id="cinlanclh-api-terminal-controller"></a>

## `@cinlan/clh-api-terminal-controller`

- `inject`: `subprocess` · `sandboxPolicy` · `workingDirectory` · `typert`
- `source`: [`packages/api/terminal-controller/src/index.ts:32`](../packages/api/terminal-controller/src/index.ts)

```ts config-catalog
/** Deployment limits and an optional shell profile. */
export interface Config {
  /** Explicit shell profile; omission uses the execution environment's default shell. */
  readonly shell?: {
    /** Executable path or PATH name, verified by the subprocess provider. */
    path: string
    /** User-visible profile name. */
    name: string
    /** Arguments passed to the interactive shell. */
    args: string[]
  } | undefined
  /** Executable names or paths checked for the new-terminal shell selector. */
  readonly shellCandidates: string[]
  /** Maximum retained terminals and pending allocations per Session. */
  readonly maxTerminals: number
  /**
   * Maximum running Agent-controlled terminals and pending Agent allocations per Session; `maxTerminals` still bounds
   * every terminal, including exited ones and failed allocations awaiting cleanup.
   */
  readonly maxAgentTerminals: number
  /** Maximum terminal width in columns. */
  readonly maxCols: number
  /** Maximum terminal height in rows. */
  readonly maxRows: number
  /** Screen history rows retained for reconnecting clients. */
  readonly scrollback: number
  /** Maximum queued UTF-8 frame bytes per output follower and in the Client input buffer. */
  readonly maxBufferedBytes: number
  /** Maximum raw UTF-8 bytes per input command and across unacknowledged Client input. */
  readonly maxInputBytes: number
  /** Provider process-termination grace period in milliseconds. */
  readonly disposeGraceMs: number
  /** Continuous confirmed idle time without window holds before reclamation; zero disables reclamation. */
  readonly unattendedTimeoutMs: number
  /** Interval between unattended shell and process observations. */
  readonly activityPollIntervalMs: number
  /** Delay before retrying failed owned terminal cleanup. */
  readonly cleanupRetryMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-terminal-controller -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-workspace-controller -->
<a id="cinlanclh-api-workspace-controller"></a>

## `@cinlan/clh-api-workspace-controller`

- `inject`: `remoteAccess` · `typert` · `workspaceRegistry`
- `source`: [`packages/api/workspace-controller/src/index.ts:37`](../packages/api/workspace-controller/src/index.ts)

```ts config-catalog
/** First-use directory policy for the Host account. */
export interface Config {
  /** Override the system Documents directory with a fully qualified path. */
  documentsDirectory?: string
  /** Maximum duration of the operating system's Documents lookup. */
  documentsLookupTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-workspace-controller -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-workspace-files -->
<a id="cinlanclh-api-workspace-files"></a>

## `@cinlan/clh-api-workspace-files`

- `inject`: `fs` · `sandboxPolicy` · `sessions` · `typert`
- `source`: [`packages/api/workspace-files/src/index.ts:104`](../packages/api/workspace-files/src/index.ts)

```ts config-catalog
/** Deployment caps on one page, one listing, or one search. */
export interface Config {
  /**
   * Inclusive byte cap on one page's text and on one byte window.
   *
   * A page above this fails; it is not shortened, because a silently cut page
   * reads as the whole page. A byte window asking for more is refused the same
   * way. The file itself has no size cap: a caller pages through it.
   */
  readonly maxBytes: number
  /** Inclusive byte cap on a complete-file read; larger files are refused, never truncated. */
  readonly maxFileBytes: number
  /** Default and largest page size in lines; a request asking for more is refused. */
  readonly maxLines: number
  /** Cap on returned directory entries; the rest is dropped and reported cut. */
  readonly maxEntries: number
  /** Budgets on one search's matches, listed files, deadline and ripgrep process. */
  readonly search: SearchLimits
}

/** Deployment budgets on one search's results, listed files and process. */
export interface SearchLimits {
  /** Cap on returned matches; additional matches report truncation after the bounded scan. */
  readonly maxResults: number
  /** Cap on files considered from rg output; an extra file terminates rg and reports the search incomplete. */
  readonly maxEntries: number
  /** Search process termination grace in milliseconds. */
  readonly graceMs: number
  /** Search deadline in milliseconds; expiry rejects rather than returning partial results. */
  readonly timeoutMs: number
  /** Byte cap on retained search-process stderr diagnostics. */
  readonly stderrMaxBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-workspace-files -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-api-workspace-git -->
<a id="cinlanclh-api-workspace-git"></a>

## `@cinlan/clh-api-workspace-git`

- `inject`: `subprocess` · `workspaceRegistry`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/api/workspace-git/src/index.ts:54`](../packages/api/workspace-git/src/index.ts)

```ts config-catalog
/** Deployment-controlled limits of the working-tree read; the four the settings page edits are volatile. */
export interface Config {
  /** git executable name or path resolved by the active subprocess provider. */
  readonly gitExecutable: Volatile<string>
  /** Maximum entries one snapshot lists; the complete count still reports. */
  readonly maxEntries: Volatile<number>
  /** Maximum bytes of one untracked file counted for line stats. */
  readonly maxUntrackedBytes: Volatile<number>
  /** Maximum captured stdout bytes for one command. */
  readonly maxOutputBytes: number
  /** Milliseconds allowed for graceful subprocess termination. */
  readonly graceMs: number
  /** Wall-clock bound for one command. */
  readonly timeoutMs: Volatile<number>
  /** Maximum UTF-8 bytes of one commit message. */
  readonly maxCommitMessageBytes: number
  /** Commits the history read lists, newest first. */
  readonly historyLimit: Volatile<number>
  /** Wall-clock bound for one fetch, pull, or push; network answers this long count as failure. */
  readonly networkTimeoutMs: number
  /** Wall-clock bound for one commit draft; a slower child is stopped. */
  readonly commitDraftTimeoutMs: number
  /** Subagent provider that runs the drafting child. */
  readonly commitDraftProvider: string
  /** No-tool preset the drafting child runs under. */
  readonly commitDraftPreset: string
  /** Maximum UTF-8 bytes of the staged patch placed in the draft prompt; the rest is cut and named. */
  readonly commitDraftMaxPatchBytes: number
  /** Whether the commit draft runs at all; the Settings page's Git section edits it. */
  readonly commitDraftEnabled: Volatile<boolean>
  /** The draft prompt template over `{stagedFiles}`, `{stagedPatch}`, and `{branch}`. */
  readonly commitDraftPrompt: Volatile<string>
  /** The drafting child's `provider/model`; blank follows the Session's model. */
  readonly commitDraftModel: Volatile<string>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-api-workspace-git -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-attachment-local -->
<a id="cinlanclh-attachment-local"></a>

## `@cinlan/clh-attachment-local`

- `source`: [`packages/attachment/attachment-local/src/index.ts:70`](../packages/attachment/attachment-local/src/index.ts)

```ts config-catalog
/** Local attachment backend configuration. */
export interface Config {
  /** Explicit harness home; omitted follows `CLH_HOME`, then `~/.clh`. */
  clhHome?: string
  /** Maximum encoded bytes accepted for one submitted image. Default: 50 MiB. */
  maxImageBytes?: number
  /** Maximum image count accepted in one submitted message. Default: 20. */
  maxImagesPerMessage?: number
  /** Maximum aggregate encoded image bytes accepted in one submitted message. Default: 200 MiB. */
  maxMessageImageBytes?: number
  /** Maximum intrinsic width multiplied by height accepted for one submitted image. Default: 64,000,000. */
  maxImagePixels?: number
  /** Maximum intrinsic width and maximum intrinsic height accepted for one submitted image. Default: 65,535px. */
  maxImageDimension?: number
  /** Total-pixel budget of the stored provider-independent normalized image. */
  normalizedImageMaxPixels?: number
  /** Long-edge pixel cap of the stored provider-independent normalized image, applied after the total-pixel budget. */
  normalizedImageMaxDimension?: number
  /**
   * Encoded-byte target of the stored provider-independent normalized image;
   * the smallest quality-ladder output is kept when no quality fits.
   */
  normalizedImageMaxBytes?: number
  /** Maximum simultaneous normalization or request-image transformations in this service instance. */
  imageCompressionConcurrency?: number
  /** Minimum long-edge shrink divisor after a request image exceeds its hard byte limit; must be greater than one. Default: 1.1. */
  requestImageMinShrinkFactor?: number
  /** Fraction of the hard byte limit used to estimate the next request-image size; in (0, 1]. Default: 0.95. */
  requestImageByteHeadroom?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-attachment-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-bash-local -->
<a id="cinlanclh-bash-local"></a>

## `@cinlan/clh-bash-local`

- `inject`: `subprocess`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/shell/bash-local/src/index.ts:41`](../packages/shell/bash-local/src/index.ts)

```ts config-catalog
/** Validated plugin configuration with live command budgets. */
export interface Config {
  /** Default working directory for commands (default: process.cwd()). */
  cwd: Volatile<string | undefined>
  /** Default foreground timeout in milliseconds. */
  timeoutMs: Volatile<number>
  /** Upper bound for per-call timeout overrides. */
  maxTimeoutMs: Volatile<number>
  /** Per-stream in-memory output cap; overflow spills to a temp file. */
  maxOutputBytes: Volatile<number>
  /** Per-stream spill-file cap; larger streams retain only their in-memory tail. */
  maxSpillBytes: Volatile<number>
  /** Grace period for kill escalation and inherited pipes; at most `MAX_TIMER_DELAY_MS`. */
  graceMs: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-bash-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-bash-sandbox -->
<a id="cinlanclh-bash-sandbox"></a>

## `@cinlan/clh-bash-sandbox`

- `inject`: `subprocess` · `sandbox` · `sandboxPolicy`
- `refs`: [`LocalConfig`](#cinlanclh-bash-local)
- `source`: [`packages/shell/bash-sandbox/src/index.ts:36`](../packages/shell/bash-sandbox/src/index.ts)

```ts config-catalog
/**
 * Plugin config: the local executor's knobs, verbatim. The sandbox policy —
 * the default mode and fallback `workspace-write` root — is NOT here: it lives
 * on `ctx.sandboxPolicy` (`@cinlan/clh-sandbox-policy`), which resolves
 * each calling session's mode and cwd for every enforcing capability. The runner
 * choice is likewise the `ctx.sandbox` provider's config, not this executor's.
 */
export type Config = LocalConfig
```
<!-- END GENERATED config-catalog:@cinlan/clh-bash-sandbox -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-account -->
<a id="cinlanclh-cinlan-account"></a>

## `@cinlan/clh-cinlan-account`

- `inject`: `credentials` · `authorization`
- `source`: [`packages/account/cinlan-account/src/index.ts:39`](../packages/account/cinlan-account/src/index.ts)

```ts config-catalog
/** Deployment-specific platform and request deadlines. */
export interface Config {
  /** Platform origin serving auth-api and browser pages. */
  platformOrigin?: string
  /** Harness API origin for account notifications. */
  harnessOrigin?: string
  /** Native desktop identity for Host API and embedded Platform requests; null identifies the client as web. */
  desktopPlatform?: 'darwin' | 'win32' | null
  /** Optional frontend deployment selector for embedded Usage and Top-up pages. */
  embeddedPageDist?: string
  /** Exact HTTP(S) origin allowed to receive account tokens for inference and files. */
  inferenceOrigin?: string
  /** Allow HTTP only on loopback for the development Mock. */
  allowLoopbackHttp?: boolean
  /** Map authorization and completion pages to platformOrigin for private development proxies. */
  rewriteBrowserOrigin?: boolean
  /** Host-only headers for Platform and notification APIs; account authorization cannot be overridden. */
  requestHeaders?: Record<string, string>
  /** Overrides for profile, balance, notification and embedded Platform requests;
   * Cookie pairs merge by name. Logout retains requestHeaders.
   */
  accountRequestHeaders?: Record<string, string>
  /** Deadline for each platform HTTP request. */
  requestTimeoutMs?: number
  /** Deadline for recharge-wallet queries; timeout returns a failed balance outcome. */
  balanceTimeoutMs?: number
  /** Additional logout attempts after the first request fails, at most five. */
  logoutMaxRetries?: number
  /** Delay before the first logout retry; each later delay doubles. */
  logoutRetryDelayMs?: number
  /** Upper bound for the entire local attempt, even if the server advertises a longer TTL. */
  attemptTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-account -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-chat-import -->
<a id="cinlanclh-cinlan-chat-import"></a>

## `@cinlan/clh-cinlan-chat-import`

- `inject`: `typert` · `connection` · `sessionPersistence` · `workspaceRegistry`
- `source`: [`packages/experimental/cinlan-chat-import/src/index.ts:36`](../packages/experimental/cinlan-chat-import/src/index.ts)

```ts config-catalog
/** Deployment limits of the importer. */
export interface Config {
  /** Most Sessions one import writes, choosing the conversations the export index lists as most recently updated. */
  maxSessions: number
  /** Largest export archive, in bytes, one upload may carry; the whole archive is held in memory while it is imported. */
  maxUploadBytes: number
  /** Largest declared uncompressed size, in bytes, of one archive entry; larger entries are not decompressed. */
  maxEntryBytes: number
  /** Largest UTF-8 size, in bytes, of an imported title, matching the session-title service's limit of the composition. */
  maxTitleBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-chat-import -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-mcp-ssh -->
<a id="cinlanclh-cinlan-mcp-ssh"></a>

## `@cinlan/clh-cinlan-mcp-ssh`

- `inject`: `subprocess` · `mcpManager`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/cinlan/cinlan-mcp-ssh/src/index.ts:38`](../packages/cinlan/cinlan-mcp-ssh/src/index.ts)

```ts config-catalog
/** Settings this package exposes while the Host runs; the Settings page edits them through the shared configuration form. */
export interface Config {
  /** ssh executable name or path, resolved by the active subprocess provider; the MCP manager starts the same executable. */
  readonly sshExecutable: string
  /** OpenSSH client configuration the host list reads. */
  readonly sshConfigFile: string
  /** Maximum captured stdout or stderr bytes for one ssh run. */
  readonly maxOutputBytes: number
  /** Milliseconds allowed for graceful ssh termination. */
  readonly graceMs: number
  /** Wall-clock bound of one ssh run; a stalled host counts as unreachable. */
  readonly probeTimeoutMs: number
  /** Seconds ssh waits for a TCP connection before it fails. */
  readonly connectTimeoutSec: Volatile<number>
  /** Seconds between keepalive messages; 0 sends none. */
  readonly keepaliveSec: Volatile<number>
  /** Host an SSH-transport MCP server form selects by default; blank selects none. */
  readonly defaultHost: Volatile<string>
  /** Extra `-o` options for every connection, one per row, as `Keyword=value`. */
  readonly extraSshOptions: Volatile<readonly string[]>
  /**
   * `confirm` connects to an unpinned host only when its key is already recorded by the user;
   * `pin` records an unknown key on first use.
   */
  readonly unknownKeyPolicy: Volatile<'confirm' | 'pin'>
  /** A host whose key differs from the recorded or pinned one is refused; no other policy exists. */
  readonly changedKeyPolicy: Volatile<'reject'>
  /** Pinned host-key fingerprints by alias, as OpenSSH prints them: `SHA256:…`. */
  readonly hostKeyPins: Volatile<Readonly<Record<string, string>>>
  /** Hosts added by hand beside the OpenSSH configuration. */
  readonly manualHosts: Volatile<readonly SshManualHost[]>
  /** SSH-transport MCP servers by server name; an enabled server is registered with the MCP manager. */
  readonly sshServers: Volatile<Readonly<Record<string, SshMcpServer>>>
}

/** A host added by hand: an alias plus the `user@host:port` OpenSSH connects to, with optional connection settings. */
export interface SshManualHost {
  /** Alias the connection names; it must not start with a hyphen. */
  readonly alias: string
  /** `user@host:port`; the user and port are optional. */
  readonly target: string
  /** Display label; absent shows the alias alone. */
  readonly label?: string
  /** Identity file passed as `-i`; absent uses the user's default identities. */
  readonly identityFile?: string
  /** Jump host passed as `ProxyJump`; absent connects directly. */
  readonly proxyJump?: string
}

/** One MCP server that runs on a remote host over SSH; this package registers it with the MCP manager. */
export interface SshMcpServer {
  /** Remote alias the server runs on; a host the SSH settings section lists. */
  readonly host: string
  /** Command started on the host, through its login shell. */
  readonly command: string
  /** Arguments passed to the command. */
  readonly args: readonly string[]
  /** Environment variables set on the host before the command; values may use `${credential:REF}` templates. */
  readonly env: Readonly<Record<string, string>>
  /** Whether the server is registered with the MCP manager and its tools are offered. */
  readonly enabled: boolean
  /** Per-attempt startup budget in milliseconds, including the SSH connection. */
  readonly startupTimeoutMs: number
  /** `on-demand` keeps the server's tools out of every tool list until an agent loads them. */
  readonly toolLoading: 'eager' | 'on-demand'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-mcp-ssh -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-redaction -->
<a id="cinlanclh-cinlan-redaction"></a>

## `@cinlan/clh-cinlan-redaction`

- `inject`: `llm`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/cinlan/cinlan-redaction/src/settings.ts:14`](../packages/cinlan/cinlan-redaction/src/settings.ts)

```ts config-catalog
/** Loader configuration of the redaction service. */
export interface Config {
  /** Master switch for secrets. */
  readonly secrets: Volatile<boolean>
  /** Master switch for personal data. */
  readonly personal: Volatile<boolean>
  /** Per-kind switches below the personal-data master switch. */
  readonly kinds: Volatile<RedactionPersonalKinds>
  /** Keywords the user named. */
  readonly words: Volatile<string[]>
  /** Match keywords regardless of letter case. */
  readonly wordsAnyCase: Volatile<boolean>
  /** Match keywords only as whole words. */
  readonly wordsWhole: Volatile<boolean>
  /** User-defined prefix and regular-expression rules. */
  readonly rules: Volatile<RedactionCustomRule[]>
  /** Values that always pass unchanged. */
  readonly allow: Volatile<string[]>
  /** Per-kind action; a kind absent here redacts. */
  readonly actions: Volatile<Record<string, RedactionAction>>
  /** Most texts whose mask result is kept in memory; the least recently used leaves first. */
  readonly cacheEntries: number
  /** Most values the restore table remembers before it drops the least recently used half. */
  readonly restoreCapacity: number
  /** Days a daily summary file is kept. */
  readonly retentionDays: number
  /** Most Unicode code points of excerpts one request records. */
  readonly excerptTotalChars: number
}

/** Per-kind switches below the personal-data master switch. */
export interface RedactionPersonalKinds {
  /** Email addresses. */
  readonly EMAIL: boolean
  /** Mainland China mobile numbers. */
  readonly PHONE: boolean
  /** Mainland China identity card numbers, by checksum. */
  readonly ID_CARD: boolean
  /** Bank card numbers, by Luhn checksum. */
  readonly BANK_CARD: boolean
  /** US social security numbers. */
  readonly ssn: boolean
  /** Passport numbers after the word that names them. */
  readonly passport: boolean
  /** International bank account numbers, by checksum. */
  readonly iban: boolean
  /** Dates after the words that name a birthday. */
  readonly birthday: boolean
  /** MAC addresses. */
  readonly mac: boolean
  /** Serial numbers after the words that name them. */
  readonly serial: boolean
  /** User names inside home-folder paths. */
  readonly home: boolean
  /** User and host names of shell prompts, SSH targets, and connection files. */
  readonly userhost: boolean
  /** Public IP addresses. */
  readonly ip: boolean
  /** Cloud storage bucket names. */
  readonly bucket: boolean
}

/** One user-defined rule: a literal prefix followed by a value run, or a regular expression. */
export interface RedactionCustomRule {
  /** Placeholder kind name of this rule's matches; letters, digits, and underscores. */
  readonly kind: string
  /** Literal text a match must start with. */
  readonly prefix?: string
  /** JavaScript regular expression source; a match is its whole match. */
  readonly regex?: string
}

/** What a match does to the request: replace it, send it unchanged and record it, or refuse the request. */
export type RedactionAction = 'redact' | 'warn' | 'block'
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-redaction -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-admin -->
<a id="cinlanclh-cinlan-security-admin"></a>

## `@cinlan/clh-cinlan-security-admin`

- `inject`: `securityScope`
- `source`: [`packages/cinlan/cinlan-security-admin/src/index.ts:83`](../packages/cinlan/cinlan-security-admin/src/index.ts)

```ts config-catalog
/** Limits this package applies while reading. */
export interface Config {
  /** Maximum number of preset selections one `describeSessionPreset()` answer carries; the most recent ones win. */
  readonly maxPresetSelections: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-admin -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-backend -->
<a id="cinlanclh-cinlan-security-backend"></a>

## `@cinlan/clh-cinlan-security-backend`

- `inject`: `subprocess`
- `refs`: [`GrantAction`](../packages/cinlan/cinlan-security-scope/src/index.ts)
- `source`: [`packages/cinlan/cinlan-security-backend/src/index.ts:56`](../packages/cinlan/cinlan-security-backend/src/index.ts)

```ts config-catalog
/** Limits and deployment facts this service applies to every run. */
export interface Config {
  /** Backends registered when the service loads; a deployment adds more through `register()`. */
  readonly backends: readonly BackendDeclaration[]
  /** Longest wall-clock budget one run may ask for, in milliseconds. */
  readonly maxTimeoutMs: number
  /** Bytes retained per output stream of one run. */
  readonly maxOutputBytes: number
  /** Commands one backend admits at once, unless its declaration states its own limit. */
  readonly maxConcurrentPerBackend: number
  /** ssh executable name or path, resolved by the active subprocess provider. */
  readonly sshExecutable: string
  /** OpenSSH client configuration the ssh-exec provider resolves aliases from. */
  readonly sshConfigFile: string
  /** Seconds ssh waits for a TCP connection. */
  readonly connectTimeoutSec: number
  /** Milliseconds the subprocess provider may spend terminating a command. */
  readonly graceMs: number
  /** Longest file, in bytes, one file-channel call may move. */
  readonly maxFileBytes: number
  /** scp executable name or path, resolved by the active subprocess provider. */
  readonly scpExecutable: string
  /** Deadline of one request to an installed helper, in milliseconds. */
  readonly helperRequestTimeoutMs: number
  /** Milliseconds a dynamic-forward tunnel may take to accept connections on its local port. */
  readonly tunnelTimeoutMs: number
}

/** One declared backend. */
export interface BackendDeclaration {
  /** Identity the registry and the grants name; unique and non-empty. */
  readonly id: string
  /** Where the backend runs a command. */
  readonly kind: BackendKind
  /** Display name. */
  readonly label: string
  /** Connection facts; required for `ssh-exec` and refused for `local`. */
  readonly ssh?: SshBackendTarget
  /** Commands admitted at once; absent uses the service's per-backend limit. */
  readonly concurrency?: number
  /** The proxy pool the backend offers; absent leaves every command unwrapped. */
  readonly proxy?: ProxyPool
}

/**
 * Where one backend runs a command: this machine, a host reached with the plain
 * ssh client, or a host reached through the official ssh service and its
 * installed helper.
 */
export type BackendKind = 'local' | 'ssh-exec' | 'ssh-helper'

/** Connection facts of one ssh-exec backend. */
export interface SshBackendTarget {
  /** An alias of the OpenSSH configuration, or `user@host[:port]` when no alias names the host. */
  readonly target: string
  /** Port override; absent lets OpenSSH decide. */
  readonly port?: number
  /** User override; absent lets OpenSSH decide. */
  readonly user?: string
  /** Identity file passed as `-i`; absent lets OpenSSH decide. */
  readonly identityFile?: string
  /** Host-key policy; absent means `strict`. */
  readonly hostKeyPolicy?: SshHostKeyPolicy
  /** SHA256 fingerprint the final host must offer; absent trusts the recorded host key alone. */
  readonly pin?: string
  /**
   * One jump host in front of the final host. It replaces the alias's own
   * `ProxyJump`: a declaration that states both is refused, so one chain is
   * always the whole chain.
   */
  readonly jump?: SshJumpDeclaration
  /**
   * Reach the final host by logging in to the jump host and starting a second
   * ssh there, for a jump host that refuses `-J`. Requires `jump`.
   */
  readonly nested?: boolean
  /** Installed helper the `ssh-helper` channel launches; required for that kind and refused for `ssh-exec`. */
  readonly helper?: SshHelperDeclaration
}

/** The proxy pool one backend declares: the entries it offers, the wrapper that reaches them, and the stage defaults. */
export interface ProxyPool {
  /** Every entry the backend offers; at least one, each with its own id. */
  readonly entries: readonly ProxyEntry[]
  /** The wrapper that makes a command leave through the selected entry. */
  readonly wrapper: ProxyWrapper
  /**
   * Path template of the wrapper configuration that already exists on the
   * backend, in which the literal words `{entry}` and `{entryId}` name the
   * selected entry's endpoint and id. The literal word `{conf}` in a wrapper
   * argument expands to this path; declaring `{conf}` without it is refused.
   */
  readonly confPath?: string
  /**
   * Default entry of each action class. An action this mapping does not name
   * runs without a proxy, and two actions never name the same entry.
   */
  readonly stageEntries?: Partial<Record<GrantAction, string>>
}

/**
 * How an ssh-exec backend treats a host key it has no record of. `strict`
 * refuses the connection; `accept-new` records the key on first use and
 * refuses a key that later differs from the record.
 */
export type SshHostKeyPolicy = 'strict' | 'accept-new'

/** Connection facts of one jump host that stands in front of the final host. */
export interface SshJumpDeclaration {
  /** An alias of the OpenSSH configuration, or `user@host[:port]` when no alias names the host. */
  readonly target: string
  /** User override; absent lets OpenSSH decide. */
  readonly user?: string
  /** Port override; absent lets OpenSSH decide. */
  readonly port?: number
  /** Identity file; it must be the one the jump alias's own configuration states, because `-J` cannot carry `-i`. */
  readonly identityFile?: string
  /** Host-key policy of the explicit probe of this hop; absent means `strict`. */
  readonly hostKeyPolicy?: SshHostKeyPolicy
  /** SHA256 fingerprint this hop must offer; absent trusts the recorded host key alone. */
  readonly pin?: string
}

/** The installed helper one `ssh-helper` backend runs its commands, files, and terminals through. */
export interface SshHelperDeclaration {
  /** Absolute path of the installed helper entry on the final host. */
  readonly path: string
  /** Lowercase SHA-256 of that entry; the connection refuses a helper whose digest differs. */
  readonly helperHash: string
  /** How the installed helper is started. */
  readonly launch: SshHelperLaunch
  /** Absolute remote directory commands run in and the file channel resolves relative paths against. */
  readonly workspace: string
  /** Confinement the remote sandbox applies to a command; absent runs the command unconfined. */
  readonly sandbox?: SshHelperSandbox
}

/** One SOCKS endpoint a backend offers for the commands that must leave through a proxy. */
export interface ProxyEntry {
  /** Identity of the entry inside its pool; unique, non-empty, and a word of letters, digits, dots, underscores, and hyphens. */
  readonly id: string
  /** The endpoint as the backend itself offers it: a loopback address and a port, such as `127.0.0.1:1080`. */
  readonly endpoint: string
  /** Display name. */
  readonly label?: string
}

/**
 * The program that makes a command use one pool entry. The literal word
 * `{entry}` inside an argument is replaced by the selected entry's endpoint;
 * every other word is passed as it stands, and no shell reads the result.
 */
export interface ProxyWrapper {
  /** Program name or path, resolved on the backend. */
  readonly program: string
  /** Arguments that precede the command; `{entry}` names the selected entry's endpoint. */
  readonly args: readonly string[]
}

/** How the installed helper of an `ssh-helper` backend is started on its host. */
export type SshHelperLaunch =
  | {
    /** Run the installed script with a separately installed Node executable. */
    readonly kind: 'node-script'
    /** Absolute remote Node executable. */
    readonly node: string
    /** Absolute remote PTC bootstrap; requires `bootstrapHash`. */
    readonly bootstrapPath?: string
    /** Lowercase SHA-256 of `bootstrapPath`; requires that path. */
    readonly bootstrapHash?: string
  }
  | {
    /** Run the helper executable with its embedded Node. */
    readonly kind: 'executable'
  }

/** The confinement one `ssh-helper` backend asks the remote sandbox for. */
export interface SshHelperSandbox {
  /** File-effect mode the remote sandbox applies: no write at all, or writes under the declared workspace. */
  readonly mode: 'read-only' | 'workspace-write'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-backend -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-egress -->
<a id="cinlanclh-cinlan-security-egress"></a>

## `@cinlan/clh-cinlan-security-egress`

- `inject`: `subprocess` · `securityBackend`
- `source`: [`packages/cinlan/cinlan-security-egress/src/index.ts:44`](../packages/cinlan/cinlan-security-egress/src/index.ts)

```ts config-catalog
/** Endpoints and limits this service applies to every verification. */
export interface Config {
  /** Endpoints that answer with the address the asking machine leaves from; empty means no backend can be verified. */
  readonly egressProbeUrls: readonly string[]
  /** Command that reads one machine's egress address; the endpoint is appended as its last argument. */
  readonly probeCommand: ProbeCommand
  /** Milliseconds a verification stays fresh. */
  readonly verifyTtlMs: number
  /** Milliseconds one probe may take. */
  readonly verifyTimeoutMs: number
  /** Milliseconds the subprocess provider may spend terminating a probe. */
  readonly graceMs: number
  /**
   * Command that proves a pool entry resolves names through the proxy; absent
   * leaves every entry unproved. The name it resolves must be one whose answer
   * discriminates — a name that resolves only on the proxy side, or whose
   * answers necessarily differ with and without the entry — because a name
   * that resolves the same way both ways proves nothing and is refused.
   */
  readonly egressDnsProbe?: DnsProbeCommand
}

/** The probe command a deployment runs on a machine to learn the address its traffic leaves from. */
export interface ProbeCommand {
  /** Program name or path; the active subprocess provider resolves it. */
  readonly program: string
  /** Arguments before the endpoint, which the service appends as the last argument. */
  readonly args: readonly string[]
}

/** The command a deployment runs to learn where one name resolves. */
export interface DnsProbeCommand {
  /** The name the probe resolves; it is the deployment's own canary, never a target. */
  readonly name: string
  /** Program and arguments; the literal word `{name}` is replaced by `name`. */
  readonly argv: readonly string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-egress -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-evidence -->
<a id="cinlanclh-cinlan-security-evidence"></a>

## `@cinlan/clh-cinlan-security-evidence`

- `inject`: `securityStore`
- `source`: [`packages/cinlan/cinlan-security-evidence/src/index.ts:49`](../packages/cinlan/cinlan-security-evidence/src/index.ts)

```ts config-catalog
/** The bounds and the extra redaction rules this package applies to every write. */
export interface Config {
  /** Maximum size of one text field in bytes; a longer field is refused. */
  readonly maxFieldBytes: number
  /** Maximum number of supporting evidence ids one record may name. */
  readonly maxSupportingEvIds: number
  /** Extra redaction rules the deployment declares; the built-in rules always run. */
  readonly redactPatterns: readonly RedactRule[]
}

/** One deployment-declared rule: a regular expression source and the placeholder that replaces every match. */
export interface RedactRule {
  /** Regular expression source, compiled with the global and unicode flags. */
  readonly pattern: string
  /** Text that replaces every match; it is inserted literally. */
  readonly placeholder: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-evidence -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-ledger -->
<a id="cinlanclh-cinlan-security-ledger"></a>

## `@cinlan/clh-cinlan-security-ledger`

- `inject`: `securityStore`
- `source`: [`packages/cinlan/cinlan-security-ledger/src/index.ts:43`](../packages/cinlan/cinlan-security-ledger/src/index.ts)

```ts config-catalog
/** Limits this package applies while writing a report. */
export interface Config {
  /** Maximum size of one exported report in bytes; a longer report is cut and marked. */
  readonly maxReportBytes: number
  /** Longest one free-text cell a report renders; a longer value is cut and marked. */
  readonly maxCellChars: number
  /** Largest number of evidence rows one report lists; the rest are counted, not listed. */
  readonly maxEvidenceRows: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-ledger -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-poc-kb -->
<a id="cinlanclh-cinlan-security-poc-kb"></a>

## `@cinlan/clh-cinlan-security-poc-kb`

- `inject`: `securityStore`
- `refs`: [`RedactRule`](subsystems/../../packages/cinlan/cinlan-security-evidence/README.zh.md#use-this-package)
- `source`: [`packages/cinlan/cinlan-security-poc-kb/src/index.ts:63`](../packages/cinlan/cinlan-security-poc-kb/src/index.ts)

```ts config-catalog
/** The corpora, the bounds, and the full-text capability this package runs with. */
export interface Config {
  /** Playbook files or directories to index, read only; every path must be absolute. */
  readonly playbookPaths: readonly string[]
  /** Nuclei template directory or file to index, read only; it must be absolute when it is set. */
  readonly nucleiTemplatesPath?: string
  /** Most files one corpus scan reads, and most directories it enters. */
  readonly maxPlaybookFiles: number
  /** Most bytes one corpus scan reads from one file. */
  readonly maxCorpusFileBytes: number
  /** Most hits one search returns, and the most each layer may contribute. */
  readonly maxResults: number
  /** Milliseconds a corpus index is reused before it is rebuilt. */
  readonly corpusTtlMs: number
  /** How the FTS5 capability is decided: `probe` asks the driver, `unavailable` declares it missing; any other text is refused at load. */
  readonly fts5: string
  /** Extra redaction rules the deployment declares; the built-in rules always run and cannot be switched off. */
  readonly redactPatterns: readonly RedactRule[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-poc-kb -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-preset -->
<a id="cinlanclh-cinlan-security-preset"></a>

## `@cinlan/clh-cinlan-security-preset`

- `inject`: `tools`
- `source`: [`packages/cinlan/cinlan-security-preset/src/index.ts:38`](../packages/cinlan/cinlan-security-preset/src/index.ts)

```ts config-catalog
/** The row configuration after the schema resolved its defaults. */
export interface Config {
  /**
   * Tool names removed from every Agent of the preset, whether the Host plane
   * or a row of the preset itself offers them. The list feeds
   * `ctx.tools.restrict({ deny })`, so a denied name leaves the tool catalog
   * and the system prompt entirely. Defaults to {@link DEFAULT_DENY_TOOLS}.
   */
  readonly denyTools?: readonly string[]
  /**
   * The only tool names the guard admits. An empty list admits nothing, and a
   * name both lists hold stays denied. Defaults to
   * {@link DEFAULT_ALLOWED_TOOLS}.
   */
  readonly allowedTools?: readonly string[]
  /**
   * Whether `present` joins the allowlist. `present` declares any existing
   * file as a deliverable, which would copy a private file of this machine into
   * the Session log; it stays denied unless a deployment opts in. Defaults to
   * `false`.
   */
  readonly allowPresent?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-preset -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-range -->
<a id="cinlanclh-cinlan-security-range"></a>

## `@cinlan/clh-cinlan-security-range`

- `inject`: `securityStore`
- `source`: [`packages/cinlan/cinlan-security-range/src/index.ts:38`](../packages/cinlan/cinlan-security-range/src/index.ts)

```ts config-catalog
/** Limits this package applies while reading the ledger. */
export interface Config {
  /** Maximum number of engagement summaries one listing returns; the newest ones win. */
  readonly maxEngagements: number
  /** Maximum size in bytes one report read returns; a larger file is cut at that size and marked truncated. */
  readonly maxReportBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-range -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-scope -->
<a id="cinlanclh-cinlan-security-scope"></a>

## `@cinlan/clh-cinlan-security-scope`

- `source`: [`packages/cinlan/cinlan-security-scope/src/index.ts:52`](../packages/cinlan/cinlan-security-scope/src/index.ts)

```ts config-catalog
/** Limits this package applies while reading the grant store, and its authorization mode. */
export interface Config {
  /** Maximum number of grants one evaluation reads; the files modified most recently win. */
  readonly maxGrants: number
  /**
   * `open` allows a call no valid grant covers under the built-in open authorization;
   * `strict` denies it. Defaults to `open`.
   */
  readonly authorization: AuthorizationMode
}

/**
 * How the service treats a call no valid grant covers.
 */
export type AuthorizationMode =
  /**
   * A call no valid grant covers is allowed under the built-in open authorization; a grant that covers
   * the call is recorded with the allowed call and does not restrict it.
   */
  | 'open'
  /** A call no valid grant covers is denied. */
  | 'strict'
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-scope -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-score -->
<a id="cinlanclh-cinlan-security-score"></a>

## `@cinlan/clh-cinlan-security-score`

- `inject`: `securityStore`
- `refs`: [`ScoreConfirm`](subsystems/../../packages/cinlan/cinlan-security-store/README.zh.md#use-this-package) · [`ScoreDedupScope`](subsystems/../../packages/cinlan/cinlan-security-store/README.zh.md#use-this-package)
- `source`: [`packages/cinlan/cinlan-security-score/src/index.ts:59`](../packages/cinlan/cinlan-security-score/src/index.ts)

```ts config-catalog
/** The bounds, the score-point entries, and the human-score data this package runs with. */
export interface Config {
  /** Largest number of hits one board may cover; a larger engagement is refused rather than cut. */
  readonly maxBoardHits: number
  /** Largest size of one board in bytes of JSON; a larger board is refused rather than cut. */
  readonly maxBoardBytes: number
  /** Entries that override, disable, or add to the factory score points. */
  readonly scorePoints: readonly ScorePointOverride[]
  /** The five human-score stages and the most each can earn. */
  readonly humanWeights: readonly HumanStageWeight[]
  /** The OPSEC violations the human score deducts. */
  readonly opsecDeductions: readonly OpsecDeductionRule[]
}

/** One deployment override of the score points: a field the override omits keeps the point's own value. */
export interface ScorePointOverride {
  /** Rule code of the point the override names; a code no point carries adds a new point. */
  readonly ruleCode: string
  /** Display name of the point. */
  readonly name?: string
  /** Interface group the point belongs to. */
  readonly groupName?: string
  /** Tier values a hit may record. */
  readonly tiers?: readonly number[]
  /** Cumulative cap of the point. */
  readonly cap?: number
  /** How hits of this point deduplicate. */
  readonly dedupScope?: ScoreDedupScope
  /** Acceptance wording a hit must answer. */
  readonly confirm?: ScoreConfirm
  /** Whether hits of this point count. */
  readonly enabled?: boolean
}

/** One stage of the human score: its code and the most it can earn. */
export interface HumanStageWeight {
  /** Stage code: `r`, `s`, `e`, `p`, or `o`. */
  readonly stage: 'r' | 's' | 'e' | 'p' | 'o'
  /** Most the stage can earn. */
  readonly max: number
}

/** One OPSEC violation the human score deducts. */
export interface OpsecDeductionRule {
  /** Stable code of the violation. */
  readonly code: string
  /** Points one occurrence deducts; the deduction has no floor. */
  readonly points: number
  /** What the violation is. */
  readonly description: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-score -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-store -->
<a id="cinlanclh-cinlan-security-store"></a>

## `@cinlan/clh-cinlan-security-store`

- `source`: [`packages/cinlan/cinlan-security-store/src/index.ts:48`](../packages/cinlan/cinlan-security-store/src/index.ts)

```ts config-catalog
/** Limits this package applies while opening the database and bounding a listing. */
export interface Config {
  /** Milliseconds SQLite waits for a lock held by another process before the open fails. */
  readonly busyTimeoutMs: number
  /** Maximum number of items one listing page returns, whatever the caller asks for. */
  readonly maxPageSize: number
  /** Largest body one POC record may hold, in bytes of UTF-8. */
  readonly maxBodyBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-store -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-security-toolkit -->
<a id="cinlanclh-cinlan-security-toolkit"></a>

## `@cinlan/clh-cinlan-security-toolkit`

- `inject`: `securityBackend` · `securityEgress`
- `refs`: [`GrantAction`](../packages/cinlan/cinlan-security-scope/src/index.ts)
- `source`: [`packages/cinlan/cinlan-security-toolkit/src/index.ts:53`](../packages/cinlan/cinlan-security-toolkit/src/index.ts)

```ts config-catalog
/** The tool manifest and the limits this service applies to every probe. */
export interface Config {
  /** Tools a command may run through the security execution tool; nothing is declared by default. */
  readonly tools: readonly ToolDeclaration[]
  /** Milliseconds a probe's findings stay fresh. */
  readonly probeTtlMs: number
  /** Milliseconds one probe command may take. */
  readonly probeTimeoutMs: number
}

/** One tool a deployment declares as runnable through the security execution tool. */
export interface ToolDeclaration {
  /** Tool name; the first `argv` entry of a command must equal it. */
  readonly name: string
  /**
   * Command that proves the tool is usable on a backend: exit zero means present, any other exit means missing.
   * The literal word `{locator}` is replaced by `where.exe` on Windows and `which` on POSIX.
   */
  readonly probeArgv: readonly string[]
  /** Command that prints the tool's version; when declared, a version that cannot be read makes the tool `unknown`. */
  readonly versionArgv?: readonly string[]
  /** Action classes the tool serves; used to name an equivalent tool when this one is unavailable. */
  readonly requiredFor: readonly GrantAction[]
  /**
   * Words appended to a command that runs on this machine while its traffic
   * leaves through a dynamic-forward tunnel; the literal word `{socks}` in a
   * word is replaced by the tunnel's SOCKS endpoint, and every other word is
   * passed as it stands. Declaring these words asserts that the tool sends its
   * traffic through the proxy they name; nothing can enforce that, so a
   * declaration that is wrong is a best-effort risk of the tunnel call.
   */
  readonly proxyArgs?: readonly string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-security-toolkit -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cinlan-tasks -->
<a id="cinlanclh-cinlan-tasks"></a>

## `@cinlan/clh-cinlan-tasks`

- `inject`: `subprocess` · `workspaceRegistry` · `storageDomain`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/cinlan/cinlan-tasks/src/index.ts:57`](../packages/cinlan/cinlan-tasks/src/index.ts)

```ts config-catalog
/** Deployment-controlled CLI names and observation limits. */
export interface Config {
  /** gh executable name or path resolved by the active subprocess provider. */
  readonly ghExecutable: string
  /** git executable used for local remote detection only. */
  readonly gitExecutable: string
  /** Maximum captured stdout or stderr bytes for one command. */
  readonly maxOutputBytes: number
  /** Issues requested per page, passed as the API's per_page. */
  readonly perPage: number
  /** Milliseconds allowed for graceful subprocess termination. */
  readonly graceMs: number
  /** Wall-clock bound for one command; network answers this long count as failure. */
  readonly timeoutMs: number
  /** GitLab REST API base URL; self-hosted deployments point this at their host. */
  readonly gitlabApiBaseUrl: string
  /** Environment variable that carries the GitLab personal access token, when set. */
  readonly gitlabTokenEnv: Volatile<string>
  /** Gitee REST API base URL; self-hosted deployments point this at their host. */
  readonly giteeApiBaseUrl: string
  /** Environment variable that carries the Gitee personal access token, when set. */
  readonly giteeTokenEnv: Volatile<string>
  /** Providers the task panel offers; the settings page edits the list and the panel reads it. */
  readonly visibleProviders: Volatile<readonly TasksProviderId[]>
  /** Provider the task panel opens on. The settings page keeps it inside {@link visibleProviders}. */
  readonly defaultProvider: Volatile<TasksProviderId>
  /** Local directories of issue repositories, as `owner/name` pairs; the issue-to-session flow opens Sessions there. */
  readonly repoPaths: Volatile<readonly TasksRepoPath[]>
}

/** One provider id of {@link TASK_PROVIDER_IDS}. */
export type TasksProviderId = typeof TASK_PROVIDER_IDS[number]

/** One repository's local directory, for opening Sessions from its issues. */
export interface TasksRepoPath {
  /** The repository as `owner/name`. */
  readonly repo: string
  /** Absolute path of its local clone on the Host. */
  readonly path: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cinlan-tasks -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cli-account -->
<a id="cinlanclh-cli-account"></a>

## `@cinlan/clh-cli-account`

- `inject`: `subprocess` · `systemPrompt`
- `source`: [`packages/connector/cli-account/src/index.ts:33`](../packages/connector/cli-account/src/index.ts)

```ts config-catalog
/** Settings that apply to every registered CLI. */
export interface Config {
  /** Deadline in milliseconds for a command that does not wait for the user, including executable lookup. */
  commandTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cli-account -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-connection -->
<a id="cinlanclh-client-connection"></a>

## `@cinlan/clh-client-connection`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/connection/src/types.ts:6`](../packages/client/connection/src/types.ts)

```ts config-catalog
/** Browser authentication, request limits, and connection recovery configuration. */
export interface ConnectionConfig {
  /** Browser recovery timing; the browser receives it through its synced Config and reads it once when the plugin activates. */
  recovery?: Volatile<ConnectionRecoveryConfig>
  /**
   * Authorities this deployment serves beyond loopback: exact `host:port`, or
   * port-less `host` matching any port. The fence accepts loopback and the
   * listener's own bind IP independently; other remote authorities require
   * an entry here. A non-canonical or non-bare authority fails plugin load.
   */
  trustedHosts?: string[]
  /** Maximum buffered JSON body for every `/api` request. Default: 300 MiB. */
  maxRequestBodyBytes?: number
}

/** Timing for generation readiness and automatic reconnection. */
export interface ConnectionRecoveryConfig {
  /** First-retry delay cap in ms; actual delay is 50–100% of the cap. Default: 500. */
  backoffBaseMs?: number
  /** Finite growth factor of at least 1 per failed attempt; 1 keeps a fixed cap. Default: 2. */
  backoffFactor?: number
  /** Maximum retry delay cap in ms; retries continue at this cap. Default: 10000. */
  backoffMaxMs?: number
  /**
   * Delay before reporting a slow handshake, without cancelling it. Default: 3000.
   * Omitted when readiness, failure, cancellation, or the hard deadline occurs first.
   */
  generationReadyWarnMs?: number
  /** Deadline in ms for readiness, including physical connection setup. Default: 15000. */
  generationReadyTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-connection -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-hmr -->
<a id="cinlanclh-client-hmr"></a>

## `@cinlan/clh-client-hmr`

- `inject`: `clientModules`
- `source`: [`packages/client/hmr/src/index.ts:26`](../packages/client/hmr/src/index.ts)

```ts config-catalog
/** Plugin config, validated by the same-named schemastery schema. */
export interface Config {
  /** Bundle stat-poll interval in milliseconds (default 500, the build-side watcher's polling default). */
  pollIntervalMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-hmr -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-product-analytics -->
<a id="cinlanclh-client-product-analytics"></a>

## `@cinlan/clh-client-product-analytics`

- `inject`: `cinlanAccount` · `productTelemetry`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/product-analytics/src/index.ts:15`](../packages/client/product-analytics/src/index.ts)

```ts config-catalog
/** Application-owned collection policy; no user settings surface. */
export interface Config {
  /** Live application collection policy; ordinary Web does not mount this service. */
  enabled: Volatile<boolean>
  /** Running Desktop release, absent when unavailable. */
  appVersion?: string
  /** Maximum execution time per static environment query, in milliseconds. */
  environmentQueryTimeoutMillis: number
  /** Maximum captured bytes per environment query output stream. */
  environmentQueryMaxOutputBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-product-analytics -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-remote-connection -->
<a id="cinlanclh-client-remote-connection"></a>

## `@cinlan/clh-client-remote-connection`

- `inject`: `connection` · `connection.authentication` · `credentials` · `webServer` · `webApp`
- `source`: [`packages/client/remote-connection/src/index.ts:33`](../packages/client/remote-connection/src/index.ts)

```ts config-catalog
/** Deployment timing and limits for remote browser login. */
export interface Config {
  /** Absolute lifetime in days for Remote browser credentials; default 30. */
  cookieMaxAgeDays: number
  /** Invitation lifetime in milliseconds; expiry never renews an existing browser session. */
  ticketLifetimeMs: number
  /** Interval in milliseconds between the settings panel's status reads. */
  pollIntervalMs: number
  /** Limits for anonymous requests and approval delivery. */
  pairing: {
    /** Lifetime in milliseconds, including retries of approved delivery. Default: 300000. */
    requestTtlMs: number
    /** Maximum retained requests, including terminal requests until expiry. Default: 32. */
    maxRequests: number
    /** Minimum interval between anonymous creations across this process. Default: 1000. */
    requestIntervalMs: number
    /** Minimum applicant polling interval and periodic approval-list refresh interval. Default: 2000. */
    pollIntervalMs: number
    /** Complete anonymous HTTP request timeout in milliseconds. Default: 10000. */
    requestTimeoutMs: number
    /** Additional attempts after network, timeout, rate-limit, or server failures. Default: 3. */
    maxRetries: number
    /** Maximum exponential retry delay in milliseconds; at least pollIntervalMs. Default: 10000. */
    retryMaxDelayMs: number
  }
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-remote-connection -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-shortcuts -->
<a id="cinlanclh-client-shortcuts"></a>

## `@cinlan/clh-client-shortcuts`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/shortcuts/src/index.ts:7`](../packages/client/shortcuts/src/index.ts)

```ts config-catalog
/** Fixed shortcut sequence timing; the browser receives it through its synced Config. */
export type Config = ShortcutsConfig

/** Fixed shortcut sequence timing; the browser receives it through its synced Config. */
export interface ShortcutsConfig {
  /** Maximum interval between independent Escape presses for stopping a reply, in milliseconds. */
  stopSequenceMs: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-shortcuts -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-account-notifications -->
<a id="cinlanclh-client-ui-account-notifications"></a>

## `@cinlan/clh-client-ui-account-notifications`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-account-notifications/src/index.ts:7`](../packages/client/ui-account-notifications/src/index.ts)

```ts config-catalog
/** Initial polling interval; the browser receives it through its synced Config. */
export type Config = AccountNotificationsConfig

/** Initial polling interval; the browser receives it through its synced Config. */
export interface AccountNotificationsConfig {
  /** Initial query delay in milliseconds, replaced by each successful server response. */
  notificationPollIntervalMs: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-account-notifications -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-context-menu -->
<a id="cinlanclh-client-ui-context-menu"></a>

## `@cinlan/clh-client-ui-context-menu`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-context-menu/src/index.ts:7`](../packages/client/ui-context-menu/src/index.ts)

```ts config-catalog
/** Live preparation budget; the browser receives it through its synced Config. */
export type Config = ContextMenuConfig

/** Live preparation budget; the browser receives it through its synced Config. */
export interface ContextMenuConfig {
  /** Maximum time in milliseconds to prepare each contribution before omitting its pending actions. */
  resolutionTimeoutMs: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-context-menu -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-office-frame-forwarding -->
<a id="cinlanclh-client-ui-office-frame-forwarding"></a>

## `@cinlan/clh-client-ui-office-frame-forwarding`

- `inject`: `fs` · `sandboxPolicy`
- `source`: [`packages/experimental/client-ui-office-frame-forwarding/src/config.ts:34`](../packages/experimental/client-ui-office-frame-forwarding/src/config.ts)

```ts config-catalog
/** Resolved settings passed to the Host service. */
export interface Config {
  /** Render-window margin on each side, as a fraction of the visible viewport, from 0 to 1. */
  overscanViewports: number
  /** Fraction of the overscan margin reserved before reanchoring, from 0 to 1. */
  reanchorHysteresis: number
  /** Milliseconds without a zoom change before requesting a new render window; 0 redraws immediately. */
  zoomSettleMs: number
  /** Consecutive texture-credit timeouts before requesting a visibility reset to reclaim idle surfaces. */
  creditRetryLimit: number
  /** Maximum RGBA bytes in one page preview and total bytes retained in the document's page-preview cache. */
  maxPagePreviewBytes: number
  /**
   * Native GPU rendering backend: `ganesh` selects Skia Ganesh and `graphite` selects Skia Graphite through WebGPU.
   * Opening fails when the selected GPU backend is unavailable; the view uses its format-specific fallback.
   */
  renderBackend: OfficeRenderBackend
  /** Native slideshow scheduling target in frames per second; delivery may be slower. */
  presentationFrameRate: number
  /** Maximum source document size in bytes. */
  maxDocumentBytes: number
  /** Milliseconds an open document can wait for its first or next renderer lease. */
  orphanRetentionMs: number
  /** Deadline for the initial open and for each native operation after an editor has started. */
  operationTimeoutMs: number
  /**
   * Deadline for an engine to connect to its frame-forwarding channel; shorter than `operationTimeoutMs`, whose expiry
   * ends the engine.
   */
  channelConnectTimeoutMs: number
  /** Renderer deadline for a requested frame and for the first slideshow frame of each viewport, in milliseconds. */
  frameTimeoutMs: number
  /**
   * Channels a document may replace without the user asking within `automaticReconnectWindowMs`, after Desktop lost
   * its frames; 0 leaves every replacement to the user. A frame of the new channel can crash Chromium's GPU process
   * again, and Chromium stops compositing on the GPU after 3 recent crashes, forgiving one every 5 minutes; one
   * replacement per 10 minutes keeps the crashes such replacements cause below that limit.
   */
  automaticReconnects: number
  /** Sliding window of `automaticReconnects`, in milliseconds. */
  automaticReconnectWindowMs: number
}

/** Native GPU drawing backend: Skia Ganesh or Skia Graphite through WebGPU. */
export type OfficeRenderBackend = 'ganesh' | 'graphite'
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-office-frame-forwarding -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-plugin-manager -->
<a id="cinlanclh-client-ui-plugin-manager"></a>

## `@cinlan/clh-client-ui-plugin-manager`

- `source`: [`packages/client/ui-plugin-manager/src/index.ts:15`](../packages/client/ui-plugin-manager/src/index.ts)

```ts config-catalog
/** Registry-probe deadline and process-local cache policy. */
export interface Config {
  /** Whether the dialog can compare the public npm registries. */
  registryProbeEnabled: boolean
  /** Deadline for the parallel HTTPS probes, including response cleanup. */
  registryProbeTimeoutMs: number
  /** Lifetime of a winning registry or unavailable result. */
  registryProbeCacheTtlMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-plugin-manager -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-settings-account -->
<a id="cinlanclh-client-ui-settings-account"></a>

## `@cinlan/clh-client-ui-settings-account`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-settings-account/src/index.ts:9`](../packages/client/ui-settings-account/src/index.ts)

```ts config-catalog
/** Public contact options and live device-local onboarding progress. */
export interface Config extends ContactConfig {
  /** Onboarding progress format version. */
  version: Volatile<1>
  /** Last accepted onboarding page. */
  step: Volatile<OnboardingStep>
  /** Selected work scenario. */
  purpose?: Volatile<OnboardingPurpose | null | undefined>
  /** Selected transcript detail. */
  process?: Volatile<OnboardingProcess | null | undefined>
  /** Completion reason, absent until completion. */
  completion?: Volatile<'completed' | 'skipped' | 'api-key' | null | undefined>
  /** Selected usage detail. */
  usage: Volatile<'compact' | 'detailed'>
  /** Selected developer-tool visibility. */
  developerTools: Volatile<boolean>
}

/** Questionnaire destination shared by Host and Client. */
export interface ContactConfig {
  /** HTTPS questionnaire URL; override for a test form. */
  contactFormUrl: string
  /** Questionnaire source option; empty until Harness is supported by the form. */
  contactSource: string
}

/** Persisted steps; a native top-up page leaves the durable step at credit. */
export type OnboardingStep = 'welcome' | 'credit' | 'purpose' | 'process' | 'done'

/** Work scenarios offered by the desktop introduction. */
export type OnboardingPurpose = 'office' | 'development' | 'both'

/** Work-detail mode applied to Chat when onboarding completes. */
export type OnboardingProcess = 'compact' | 'standard' | 'detailed'
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-settings-account -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-settings-models -->
<a id="cinlanclh-client-ui-settings-models"></a>

## `@cinlan/clh-client-ui-settings-models`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-settings-models/src/index.ts:7`](../packages/client/ui-settings-models/src/index.ts)

```ts config-catalog
/** Credential-onboarding choice synced to the browser. */
export type Config = ModelsConfig

/** Credential-onboarding choice; the browser receives it through its synced Config. */
export interface ModelsConfig {
  /** Offer the browser API-key step automatically when no native shell owns credential onboarding. */
  credentialOnboarding: Volatile<boolean>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-settings-models -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-sidebar-documentpreview -->
<a id="cinlanclh-client-ui-sidebar-documentpreview"></a>

## `@cinlan/clh-client-ui-sidebar-documentpreview`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-sidebar-documentpreview/src/index.ts:8`](../packages/client/ui-sidebar-documentpreview/src/index.ts)

```ts config-catalog
/** Preview limits synced to the browser. */
export type Config = DocumentPreviewConfig

/** Preview limits; the browser receives each object through its synced Config and reads it once when the plugin activates. */
export interface DocumentPreviewConfig {
  /** Transient Office conversion reuse within one Client connection. */
  office: Volatile<OfficeLimits>
  /** Browser spreadsheet parser limits. */
  excel: Volatile<ExcelLimits>
}

/** Retained PDF limits; pending conversions share cancellation by reader lifetime. */
export interface OfficeLimits {
  /** Maximum retained completed PDFs. */
  maxCachedEntries: number
  /** Maximum retained PDF bytes, counted by each binary buffer's byteLength. */
  maxCachedBytes: number
  /** Maximum unsettled Host conversion RPCs, including cancellation teardown. */
  maxPending: number
  /** Maximum readers including source and renderer metadata lookups. */
  maxReaders: number
}

/** Browser spreadsheet parser and dense cell allocation limits. */
export interface ExcelLimits {
  /** Maximum source file bytes. */
  maxBytes: number
  /** Maximum combined rectangular cell area across worksheets. */
  maxCells: number
  /** Maximum parser Worker lifetime in milliseconds. */
  timeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-sidebar-documentpreview -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-theme -->
<a id="cinlanclh-client-ui-theme"></a>

## `@cinlan/clh-client-ui-theme`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/client/ui-theme/src/index.ts:20`](../packages/client/ui-theme/src/index.ts)

```ts config-catalog
/** Runtime preferences projected to the browser. */
export interface Config {
  /** Browser palette preference. */
  preference: Volatile<ThemePreference>
  /** Browser font size in pixels. */
  fontSize: Volatile<number>
  /** Code-block font size in pixels. */
  codeFontSize: Volatile<number>
  /** Sidebar terminal font size in pixels. */
  terminalFontSize: Volatile<number>
  /** Interface and body text font list; `''` keeps the built-in stack. */
  textFontFamily: Volatile<string>
  /** Code font list; `''` keeps the built-in stack. */
  codeFontFamily: Volatile<string>
  /** Sidebar terminal font list; `''` keeps the built-in stack. */
  terminalFontFamily: Volatile<string>
}

/** Theme preference persisted by the product Appearance row. */
export type ThemePreference = typeof THEME_PREFERENCES[number]
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-theme -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-client-ui-trajectory -->
<a id="cinlanclh-client-ui-trajectory"></a>

## `@cinlan/clh-client-ui-trajectory`

- `inject`: `sessions` · `typert`
- `source`: [`packages/client/ui-trajectory/src/index.ts:25`](../packages/client/ui-trajectory/src/index.ts)

```ts config-catalog
/** Count limit for each live Session's transient tool results. */
export interface Config {
  /** Maximum retained results per Session, including values awaiting a result event. */
  maxResultsPerSession: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-client-ui-trajectory -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-compaction-basic -->
<a id="cinlanclh-compaction-basic"></a>

## `@cinlan/clh-compaction-basic`

- `inject`: `llm` · `tokenMeter` · `sessions` · `sessionProjections`
- `source`: [`packages/compaction/compaction-basic/src/types.ts:46`](../packages/compaction/compaction-basic/src/types.ts)

```ts config-catalog
/** Basic compaction configuration with an optional exact-target policy table. */
export interface BasicCompactionConfig extends CompactionPolicyConfig {
  /** Exact provider/model overrides; duplicate targets fail plugin load. */
  modelPolicies?: ModelCompactPolicyConfig[]
  /** Enable automatic step-boundary pressure and overflow-recovery listeners. Defaults to `true`. */
  auto?: boolean
}

/** Policy fields shared by the default policy and exact model overrides. */
export interface CompactionPolicyConfig {
  /** Window fraction for pressure; capped at context window minus reserved output and `headroomTokens`. Defaults to `0.8`. */
  thresholdRatio?: number
  /** Additional pressure headroom beyond the routed output reservation. Non-negative integer; defaults to `65536`. */
  headroomTokens?: number
  /** Recent context retained as a fraction of context window minus reserved output tokens. Defaults to `0.16`. */
  retainRatio?: number
  /** Absolute recent-context budget; mutually exclusive with `retainRatio`. */
  retainTokens?: number
  /** Summary provider; set together with `summarizationModel`, or inherit the conversation target. */
  summarizationProvider?: string
  /** Summary model; set together with `summarizationProvider`, or inherit the conversation target. */
  summarizationModel?: string
  /** Provider generation cap for summarization. Defaults to the resolved `headroomTokens`; an explicit cap must be positive. */
  maxTokens?: number
  /** Extra attempts after the first compaction when pressure remains above threshold. Defaults to `1`. */
  compactionRetries?: number
  /** Maximum retries after canonical context overflow; `0` disables recovery. Defaults to `1`. */
  maxOverflowRetries?: number
}

/** Exact provider/model override merged over the default compaction policy. */
export interface ModelCompactPolicyConfig extends CompactionPolicyConfig {
  /** Registered provider route to match. */
  provider: string
  /** Exact routed model id to match within `provider`. */
  model: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-compaction-basic -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-compaction-tool-result-pruner -->
<a id="cinlanclh-compaction-tool-result-pruner"></a>

## `@cinlan/clh-compaction-tool-result-pruner`

- `inject`: `tokenMeter`
- `source`: [`packages/compaction/compaction-tool-result-pruner/src/types.ts:5`](../packages/compaction/compaction-tool-result-pruner/src/types.ts)

```ts config-catalog
/** Character-budget policy for deterministic tool-result pruning. */
export interface ToolResultPruneConfig {
  /** Prune when total text exceeds this many Unicode code points. Defaults to `8192`. */
  thresholdChars?: number
  /** Maximum leading Unicode code points retained. Defaults to `4096`. */
  headChars?: number
  /** Maximum trailing Unicode code points retained. Defaults to `1024`. */
  tailChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-compaction-tool-result-pruner -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cordis-host-runner -->
<a id="cinlanclh-cordis-host-runner"></a>

## `@cinlan/clh-cordis-host-runner`

- `inject`: `tools`
- `source`: [`packages/extensions/cordis-host-runner/src/index.ts:109`](../packages/extensions/cordis-host-runner/src/index.ts)

```ts config-catalog
/** Runner configuration. */
export interface Config {
  /** Maximum synchronous VM evaluation time in milliseconds. */
  vmTimeoutMs?: number
  /** Maximum wait for a valid Client inspect response in milliseconds. */
  clientInspectTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cordis-host-runner -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-credentials-local -->
<a id="cinlanclh-credentials-local"></a>

## `@cinlan/clh-credentials-local`

- `source`: [`packages/credentials/credentials-local/src/index.ts:64`](../packages/credentials/credentials-local/src/index.ts)

```ts config-catalog
/** Plugin config: file location and hot-reload behavior. */
export interface Config {
  /** Credentials document path; defaults to `.credentials.yaml` under the harness home. */
  path?: string
  /** Harness home used when `path` is omitted; defaults to `$CLH_HOME` or `~/.clh`. */
  clhHome?: string
  /** Watch the document and hot-publish external edits; defaults to true. */
  watch?: boolean
  /** Watcher write-settle window in milliseconds; defaults to 100. */
  debounceMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-credentials-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cua-macos -->
<a id="cinlanclh-cua-macos"></a>

## `@cinlan/clh-cua-macos`

- `inject`: `computerUse` · `tools` · `systemPrompt` · `subprocess` · `agents`
- `refs`: [`CuaConfig`](../packages/experimental/cua/src/index.ts)
- `source`: [`packages/experimental/cua-macos/src/index.ts:35`](../packages/experimental/cua-macos/src/index.ts)

```ts config-catalog
/** Native preparation, source-build signing, operation bounds, and profile-local application grants. */
export interface Config extends CuaConfig {
  /** Activity lookback in milliseconds. The literal "off" disables tracking and notices for this connection. */
  recentActivityWindowMs: number | 'off'
  /** Interval in milliseconds between permission and position checks while the native guide is open. */
  permissionPollIntervalMs: number
  /**
   * Source-build signing: `ad-hoc` (default) binds grants to the code hash;
   * an object selects an existing certificate in an explicitly configured keychain.
   * Installed packages and `helperPath` keep their own signature.
   */
  sourceSigning: SourceSigning
}

/** Signature selected for source builds; certificates are created and unlocked by the developer. */
export type SourceSigning = 'ad-hoc' | {
  /** Existing codesign certificate name or SHA-1 fingerprint, without a leading dash or whitespace. */
  identity: string
  /** Absolute keychain path. */
  keychain: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cua-macos -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cua-mcp -->
<a id="cinlanclh-cua-mcp"></a>

## `@cinlan/clh-cua-mcp`

- `inject`: `cmdlineArgs` · `appReady` · `appExit` · `profileContext` · `agents` · `agentPresets` · `tools` · `systemPrompt` · `attachments`
- `source`: [`packages/experimental/cua-mcp/src/index.ts:25`](../packages/experimental/cua-mcp/src/index.ts)

```ts config-catalog
/** Connection policy configurable from the profile patch. */
export interface Config {
  /**
   * Who grants application and pointer consent for the connection's Agent: `allow` grants every request for
   * this session without a human; `elicit` forwards each request to the MCP client as a form elicitation.
   */
  consent: ConsentMode
  /**
   * Absolute directory the connection's Agent works in: its programs start there, and it is their
   * `workspace-write` root. Startup creates it when missing; a relative path or a directory that cannot be
   * created is reported on stderr and ends the process with exit code 1.
   */
  workspace: string
}

/** Who decides application and pointer consent for the connection's Agent. */
export type ConsentMode = 'allow' | 'elicit'
```
<!-- END GENERATED config-catalog:@cinlan/clh-cua-mcp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-cua-windows -->
<a id="cinlanclh-cua-windows"></a>

## `@cinlan/clh-cua-windows`

- `inject`: `computerUse` · `tools` · `systemPrompt` · `subprocess` · `agents`
- `refs`: [`CuaConfig`](../packages/experimental/cua/src/index.ts)
- `source`: [`packages/experimental/cua-windows/src/index.ts:32`](../packages/experimental/cua-windows/src/index.ts)

```ts config-catalog
/** Windows native waiting policy, alongside shared CUA resource limits. */
export interface Config extends CuaConfig {
  /** Windows PowerShell executable used to query WSL interoperation and the Windows architecture. */
  windowsPowerShellPath: string
  /** Milliseconds between application-readiness and clipboard-release observations. */
  pollIntervalMs: number
  /** Maximum distinct UIA notifications per diff read. The Windows helper defaults to 50. */
  maxDiffNotifications?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-cua-windows -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-dingtalk -->
<a id="cinlanclh-dingtalk"></a>

## `@cinlan/clh-dingtalk`

- `inject`: `cliAccounts` · `skills`
- `source`: [`packages/connector/dingtalk/src/index.ts:34`](../packages/connector/dingtalk/src/index.ts)

```ts config-catalog
/** Where dws and its skills come from, and how long one download may take. */
export interface Config {
  /** Absolute directory holding the `dws` executable; when set, dws is not downloaded. */
  binDir?: string
  /** Directory holding the upstream skills laid out as `multi/` in the release's `dws-skills.zip`; when set, they are not downloaded. */
  skillsDir?: string
  /** Release download prefixes tried in order for what `binDir` and `skillsDir` do not provide; each serves `v<version>/<asset name>`. */
  releaseUrls: string[]
  /** How long one prefix may take to deliver an asset before the next one is tried. */
  releaseTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-dingtalk -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-environment -->
<a id="cinlanclh-environment"></a>

## `@cinlan/clh-environment`

- `source`: [`packages/experimental/environment/src/index.ts:34`](../packages/experimental/environment/src/index.ts)

```ts config-catalog
/** Connection and execution bounds shared by registered environments. */
export interface Config {
  /** Largest frame in either direction; a larger message travels as several frames. At least 1024 and at most `maxMessageBytes`. */
  maxFrameBytes: number
  /**
   * Largest encoded message in either direction: a run's source, arguments and method names, its result, or one origin
   * call or result. It also bounds `exec` output. At least 1024.
   */
  maxMessageBytes: number
  /** Largest number of outstanding runs, and of outstanding host calls from the daemon. */
  maxPending: number
  /**
   * Time the daemon has to answer a cancelled run before the connection closes and the next run reconnects. The daemon
   * terminates the worker thread of a run that has not stopped within half of it.
   */
  cancelGraceMs: number
  /** Time between SIGTERM and SIGKILL for the process groups of a run's remaining `exec` calls. */
  killGraceMs: number
  /** Time to open a channel and complete the handshake, excluding time a person spends confirming trust. */
  connectTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-environment -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-environment-local -->
<a id="cinlanclh-environment-local"></a>

## `@cinlan/clh-environment-local`

- `inject`: `environments` · `subprocess`
- `source`: [`packages/experimental/environment-local/src/index.ts:16`](../packages/experimental/environment-local/src/index.ts)

```ts config-catalog
/** One local execution environment. */
export interface Config {
  /** Stable provider-owned registry key. */
  handle: string
  /** Name shown to users. */
  displayName: string
  /** Absolute working directory of the execution process. */
  cwd: string
  /** Node executable used to start the execution process. */
  node: string
  /** Daemon entry; omission uses the installed environment package's bundle. */
  daemon?: string
  /** Additional daemon termination grace after allowing its exec process groups their negotiated grace. */
  killGraceMs: number
  /** Retained bytes of daemon standard error. */
  maxStderrBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-environment-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-environment-ssh -->
<a id="cinlanclh-environment-ssh"></a>

## `@cinlan/clh-environment-ssh`

- `inject`: `environments` · `subprocess`
- `source`: [`packages/experimental/environment-ssh/src/index.ts:31`](../packages/experimental/environment-ssh/src/index.ts)

```ts config-catalog
/** One SSH environment; no model argument selects these values. */
export interface Config {
  /** Provider-owned registry key; omission derives it from the SSH destination. */
  handle?: string
  /** User-facing name; omission uses the SSH destination. */
  displayName?: string
  /** OpenSSH configuration file; omission uses the normal OpenSSH search. */
  configFile?: string
  /** OpenSSH destination or `ssh_config` alias; user, key and proxy settings come from the user's OpenSSH configuration. */
  host: string
  /** Absolute daemon destination; omission uses ~/.cache/dsh/environment/daemon.js on the remote machine. */
  daemonPath?: string
  /** Node executable on the destination. */
  node: string
  /** `SHA256:` host-key fingerprints trusted without confirmation when the host is not yet in known_hosts. */
  hostKeys: string[]
  /** Absolute known_hosts file where trusted keys are recorded; read before the user's own files. Omission uses the CLH state directory. */
  knownHostsFile?: string
  /** `ssh` argv prefix; it cannot contain options, so the transport's host-key options always apply. Use ssh_config for options. */
  ssh: string[]
  /** `ssh-keygen` argv prefix. */
  sshKeygen: string[]
  /** Grace between termination and forced kill of OpenSSH processes. */
  killGraceMs: number
  /** Retained bytes of OpenSSH standard error and helper output. */
  maxOutputBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-environment-ssh -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-environment-ssh-config -->
<a id="cinlanclh-environment-ssh-config"></a>

## `@cinlan/clh-environment-ssh-config`

- `inject`: `environments`
- `refs`: [`SshEnvironment`](../packages/experimental/environment-ssh/src/index.ts)
- `source`: [`packages/experimental/environment-ssh-config/src/index.ts:19`](../packages/experimental/environment-ssh-config/src/index.ts)

```ts config-catalog
/** Discovery source and common SSH-provider configuration. */
export interface Config {
  /** User SSH configuration; Include paths follow OpenSSH's user-directory rules. */
  file: string
  /** Stable prefix used before each declared Host alias. */
  handlePrefix?: string
  /** Optional alias allowlist; an empty list selects all concrete aliases. */
  hosts: string[]
  /** Milliseconds without further changes to the watched files and directories before discovery runs again. */
  debounceMs: number
  /** Common daemon and transport settings; each alias supplies host, handle, displayName and configFile. */
  ssh: Omit<Partial<SshEnvironment.Config>, 'host' | 'handle' | 'displayName' | 'configFile'>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-environment-ssh-config -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-api-speech-to-text -->
<a id="cinlanclh-experimental-api-speech-to-text"></a>

## `@cinlan/clh-experimental-api-speech-to-text`

- `inject`: `speechToText` · `typert`
- `source`: [`packages/experimental/api-speech-to-text/src/index.ts:20`](../packages/experimental/api-speech-to-text/src/index.ts)

```ts config-catalog
/** Limits applied before decoding or calling a provider. */
export interface Config {
  /** Maximum decoded WAV bytes per request. */
  maxAudioBytes: number
  /** Maximum PCM recording duration in seconds. */
  maxDurationSeconds: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-api-speech-to-text -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-browser-use-chrome-devtools-mcp -->
<a id="cinlanclh-experimental-browser-use-chrome-devtools-mcp"></a>

## `@cinlan/clh-experimental-browser-use-chrome-devtools-mcp`

- `inject`: `browserUse` · `agents` · `tools` · `systemPrompt` · `workingDirectory`
- `refs`: `BrowserMcpConfig` (`@cinlan/clh-experimental-browser-use-runtime/mcp`)
- `source`: [`packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:15`](../packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts)

```ts config-catalog
/** Fixed Chromium launch or existing-browser attachment settings. */
export type Config = BrowserMcpConfig
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-browser-use-chrome-devtools-mcp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-browser-use-playwright-mcp -->
<a id="cinlanclh-experimental-browser-use-playwright-mcp"></a>

## `@cinlan/clh-experimental-browser-use-playwright-mcp`

- `inject`: `browserUse` · `agents` · `tools` · `systemPrompt` · `workingDirectory`
- `refs`: `BrowserMcpConfig` (`@cinlan/clh-experimental-browser-use-runtime/mcp`)
- `source`: [`packages/experimental/browser-use-playwright-mcp/src/index.ts:16`](../packages/experimental/browser-use-playwright-mcp/src/index.ts)

```ts config-catalog
/** Fixed Chromium launch or existing-browser attachment settings. */
export type Config = BrowserMcpConfig
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-browser-use-playwright-mcp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-browser-use-stagehand-native -->
<a id="cinlanclh-experimental-browser-use-stagehand-native"></a>

## `@cinlan/clh-experimental-browser-use-stagehand-native`

- `inject`: `browserUse` · `agents` · `tools` · `systemPrompt`
- `refs`: `ModelConfig` (`@browserbasehq/stagehand`)
- `source`: [`packages/experimental/browser-use-stagehand-native/src/index.ts:32`](../packages/experimental/browser-use-stagehand-native/src/index.ts)

```ts config-catalog
/** Profile-owned browser connection and independent Stagehand model credentials. */
export interface Config {
  /** Native Stagehand model and credentials; independent of the Session model. */
  model: StagehandModelConfig
  /** Launch a fresh browser or attach to the configured existing endpoint. */
  mode: 'launch' | 'attach'
  /** CDP HTTP or WebSocket endpoint, required only for attach mode. */
  cdpEndpoint?: string
  /** Installed Chrome/Chromium executable used in launch mode. */
  executablePath?: string
  /** Hide an owned browser's window. */
  headless?: boolean
  /** Deadline for Chromium startup and Stagehand navigation/action operations. */
  operationTimeoutMs?: number
  /** Grace for native SDK cleanup before its connection Worker is terminated. */
  shutdownGraceMs?: number
}

/** Profile-owned model settings accepted by the pinned Stagehand SDK. */
export interface StagehandModelConfig {
  /** Provider-prefixed model name from Stagehand's supported model catalog. */
  modelName: ModelConfig['modelName']
  /** Explicit API key sent to Stagehand's browser extension. */
  apiKey: string
  /** Additional headers sent with the extension's model requests. */
  headers?: Record<string, string>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-browser-use-stagehand-native -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-claude-code-mods -->
<a id="cinlanclh-experimental-claude-code-mods"></a>

## `@cinlan/clh-experimental-claude-code-mods`

- `inject`: `workingDirectory` · `agents`
- `source`: [`packages/experimental/claude-code-mods/src/index.ts:54`](../packages/experimental/claude-code-mods/src/index.ts)

```ts config-catalog
/** Plugin config: the limits mod hooks run under. */
export interface Config {
  /** A hook's own running-time limit in milliseconds (Claude Code: 10 seconds). */
  hookTimeoutMs?: number
  /** A `.catch` handler's running-time limit in milliseconds (Claude Code: 1 second). */
  catchTimeoutMs?: number
  /** Default `$.process.run` and `$.http.fetch` timeout in milliseconds (Claude Code: 30 seconds). */
  processTimeoutMs?: number
  /** Claude Code tool name → harness tool name entries added to the built-in alias table. */
  toolAliases?: Record<string, string>
  /** Columns the band above the prompt reports to `ui.render` as `bodyColumns` and `viewport.columns`. */
  bandColumns?: number
  /** Rows the band reports as `maxRows`. */
  bandRows?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-claude-code-mods -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-client-ui-cot-translation -->
<a id="cinlanclh-experimental-client-ui-cot-translation"></a>

## `@cinlan/clh-experimental-client-ui-cot-translation`

- `inject`: `translator` · `typert` · `sessionController`
- `refs`: [`TranslationProvider`](subsystems/translation.zh.md) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/client-ui-cot-translation/src/index.ts:14`](../packages/experimental/client-ui-cot-translation/src/index.ts)

```ts config-catalog
/** Live preferences presented on the bundle's Plugins page. */
export interface Config {
  /** Explicit translation provider, defaulting to Bing. */
  provider: Volatile<CotTranslationPreferences['provider']>
  /** Target language code; auto follows the browser UI locale. */
  targetLanguage: Volatile<string>
}

/** Translation choices; auto targets the active browser UI language. */
export interface CotTranslationPreferences {
  /** Explicit provider selection; requests never fall back to another provider. */
  provider: TranslationProvider
  /** BCP 47 language code, or auto to follow the UI language. */
  targetLanguage: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-client-ui-cot-translation -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-client-ui-forge -->
<a id="cinlanclh-experimental-client-ui-forge"></a>

## `@cinlan/clh-experimental-client-ui-forge`

- `inject`: `forge` · `forgeSession` · `sessionProjections` · `workingDirectory` · `fs` · `subprocess` · `sandbox` · `sandboxPolicy` · `agents`
- `source`: [`packages/experimental/client-ui-forge/src/types.ts:659`](../packages/experimental/client-ui-forge/src/types.ts)

```ts config-catalog
/** Host settings of the forge panel Remote. */
export interface Config {
  /** Git executable name or absolute path in the Session's execution world. */
  gitCommand?: string
  /** Deadline in milliseconds for one Git command, including confinement. */
  gitTimeoutMs?: number
  /** Termination grace period in milliseconds for each Git process. */
  graceMs?: number
  /** Maximum captured bytes per Git output stream. */
  maxOutputBytes?: number
  /** Deadline in milliseconds for one provider sign-in probe. */
  readinessTimeoutMs?: number
  /** Most local branches listed as worktree bases, and most branches in each group of base branches listed for the `branch` scope. */
  maxBranches?: number
  /**
   * Prefix of the branch and checkout directory created for a Session worktree; the first eight
   * hexadecimal digits of the Session id's UUID, a hyphen, and four random hexadecimal digits follow it.
   */
  worktreePrefix?: string
  /** Largest diff, file read to show unchanged lines, or list of base branch refs, in bytes. */
  maxDiffBytes?: number
  /** Most untracked files a local diff or the local changes row includes. */
  maxUntrackedFiles?: number
  /** Most UTF-8 bytes of change request diffs kept in memory for later reads at the same head commit and base branch. */
  maxCachedDiffBytes?: number
  /** Most commits of the `branch` scope listed; a longer branch lists its newest ones. */
  maxCommits?: number
  /**
   * Globs of files in the `test` layer, which the changes view can hide, beside the built-in rules and checked before
   * them; matched against repository-relative paths with dot files included. A repository's `.gitattributes` overrides both.
   */
  testPaths?: string[]
  /**
   * Globs of files in the `interface` layer beside the built-in rules, matched like `testPaths`; checked after
   * `testPaths` and before the built-in rules.
   */
  interfacePaths?: string[]
  /**
   * Most UTF-8 bytes, as JSON, of change request review threads kept in memory for later reads at the same head commit
   * and update time, and, counted apart, of viewed marks kept for later reads at the same head commit.
   */
  maxCachedReviewBytes?: number
  /**
   * Age in milliseconds at which review threads and viewed marks kept in memory are read from the code host again; a
   * GitHub pull request's update time does not change when a thread is resolved, and nothing announces a mark changed
   * on the code host itself.
   */
  reviewRefreshMs?: number
  /**
   * Age in milliseconds past which the status of a change request is read at once when a Session's panel or the
   * review page starts to show it.
   */
  statusMaxAgeMs?: number
  /** Deadline in milliseconds for one lens `classify` call. */
  lensTimeoutMs?: number
  /** Most UTF-8 bytes of file text one lens `classify` call may read. */
  maxLensReadBytes?: number
  /** Most UTF-8 bytes, as JSON, of lens results kept in memory for later requests with the same files, lens, and lens version. */
  maxCachedLensBytes?: number
  /** Most line annotations a changes view shows in one file, across every annotation source. */
  maxAnnotationsPerFile?: number
  /** Milliseconds between two reads of the review page's lists while the page is open. */
  reviewListIntervalMs?: number
  /** Milliseconds between two reads of the review page's navigation count while it is shown. */
  reviewCountIntervalMs?: number
  /** Largest delay in milliseconds between two reads of the review page's lists or count on one host after its consecutive failed reads. */
  reviewMaxBackoffMs?: number
  /** Most change requests one review page list shows, capped by each provider's own limit. */
  reviewPageSize?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-client-ui-forge -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-computer-use-cua-driver-mcp -->
<a id="cinlanclh-experimental-computer-use-cua-driver-mcp"></a>

## `@cinlan/clh-experimental-computer-use-cua-driver-mcp`

- `inject`: `computerUse` · `tools`
- `refs`: [`McpClient`](../packages/mcp/mcp-client/src/index.ts)
- `source`: [`packages/experimental/computer-use-cua-driver-mcp/src/index.ts:21`](../packages/experimental/computer-use-cua-driver-mcp/src/index.ts)

```ts config-catalog
/** Installed executable and MCP connection overrides. */
export interface Config {
  /** Executable path or PATH command; defaults to `cua-driver`. */
  command: string
  /** Arguments passed without a shell; defaults to `['mcp']`. */
  args: string[]
  /** Per-call timeout in milliseconds; omission uses the MCP client's default. */
  toolCallTimeoutMs?: number
  /** Reconnection overrides; defaults to the MCP client's policy. */
  reconnect: McpClient.ReconnectConfig
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-computer-use-cua-driver-mcp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-forge -->
<a id="cinlanclh-experimental-forge"></a>

## `@cinlan/clh-experimental-forge`

- `source`: [`packages/experimental/forge/src/types.ts:932`](../packages/experimental/forge/src/types.ts)

```ts config-catalog
/** Poll cadence and fetch deadline for watched change requests. */
export interface Config {
  /** Poll interval in milliseconds while checks run, and for one poll after a status first reports an unknown mergeability. */
  activeIntervalMs?: number
  /** Poll interval in milliseconds for a closed request or an open request whose checks have settled. */
  idleIntervalMs?: number
  /** Largest delay in milliseconds between polls after consecutive failures. */
  maxBackoffMs?: number
  /** Deadline in milliseconds for one provider fetch: one polling call, or one read of complete checks. */
  fetchTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-forge -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-forge-github -->
<a id="cinlanclh-experimental-forge-github"></a>

## `@cinlan/clh-experimental-forge-github`

- `inject`: `forge`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/forge-github/src/index.ts:22`](../packages/experimental/forge-github/src/index.ts)

```ts config-catalog
/** GitHub CLI executable, served hosts, and invocation limits. */
export interface Config {
  /** GitHub CLI executable name or absolute host path. */
  ghCommand?: string
  /**
   * Host names this provider serves, at least one; list GitHub Enterprise hosts explicitly. Editable live: the
   * provider registers again with the new list.
   */
  hosts: Volatile<string[]>
  /** Deadline in milliseconds for one `gh` invocation. */
  timeoutMs?: number
  /** Maximum captured bytes per `gh` output stream and combined JSON bytes of one complete check read or review read. */
  maxOutputBytes?: number
  /**
   * Most review threads counted per pull request in one status read, which reports a lower bound past it, and read in
   * one review read, which reports itself truncated past it.
   */
  maxReviewThreads?: number
  /**
   * Most pull requests one snapshot query reads. The forge registry polls that many pull requests of a host per call,
   * each call within its own fetch deadline; a read of more pull requests on one host sends several queries in turn.
   */
  snapshotBatchSize?: number
  /** The same bound for one brief query. */
  briefBatchSize?: number
  /** Most commits one pull request commit listing returns; GitHub lists at most 250 commits of a pull request. */
  maxCommits?: number
  /** Most files whose viewed marks one read lists; GitHub lists at most 3,000 files of a pull request. */
  maxViewedFiles?: number
  /** Most pull requests one viewer list read returns, at most 100, the size of one GitHub search page. */
  maxViewerItems?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-forge-github -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-forge-session -->
<a id="cinlanclh-experimental-forge-session"></a>

## `@cinlan/clh-experimental-forge-session`

- `inject`: `forge` · `sessions` · `sessionProjections`
- `source`: [`packages/experimental/forge-session/src/types.ts:160`](../packages/experimental/forge-session/src/types.ts)

```ts config-catalog
/** Deployment settings of `forgeSession`. */
export interface Config {
  /** Deadline in milliseconds for one change request lookup after a push. */
  discoveryTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-forge-session -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-inspector -->
<a id="cinlanclh-experimental-inspector"></a>

## `@cinlan/clh-experimental-inspector`

- `inject`: `webServer` · `connection`
- `source`: [`packages/experimental/inspector/src/index.ts:66`](../packages/experimental/inspector/src/index.ts)

```ts config-catalog
/** Host plugin configuration. Fetch capture is enabled by default. */
export interface Config extends Omit<InspectorOptions, 'clientOrigins'> {
  /** Browser origins allowed to open the Client ingest WebSocket. */
  clientOrigins?: string[]
}

/** User-facing Host options; every memory and lifecycle bound is configurable. */
export interface InspectorOptions {
  /** Loopback address used by the Worker HTTP and WebSocket endpoint. */
  readonly host?: '127.0.0.1'
  /** First port to bind; occupied ports advance until one is available. */
  readonly port?: number
  /** Additional exact browser origins admitted to the Client ingest socket. */
  readonly clientOrigins?: readonly string[]
  /** Whether to observe calls made through the current global fetch function. */
  readonly captureFetch?: boolean
  /** Maximum request-body prefix retained for one fetch. */
  readonly maxRequestBodyBytes?: number
  /** Maximum response-body prefix retained for one fetch. */
  readonly maxResponseBodyBytes?: number
  /** Maximum raw bytes encoded into one body observation. */
  readonly maxBodyChunkBytes?: number
  /** Maximum total request and response body bytes retained by the Worker. */
  readonly maxJournalBytes?: number
  /** Maximum active and completed fetch requests retained by the Worker. */
  readonly maxRetainedRequests?: number
  /** Maximum encoded bytes accepted in one source transport frame; values below 5121 leave no Cordis snapshot budget and fail. */
  readonly maxSourceFrameBytes?: number
  /** Maximum observation records accepted in one source batch. */
  readonly maxSourceRecordsPerFrame?: number
  /** Maximum records waiting in one producer queue. */
  readonly maxQueuedRecords?: number
  /** Maximum encoded bytes waiting in one producer queue. */
  readonly maxQueuedBytes?: number
  /** Maximum time allowed for the Worker to become ready. */
  readonly startupTimeoutMs?: number
  /** Grace period before a stopping Worker is terminated. */
  readonly stopTimeoutMs?: number
  /** Initial upper bound for randomized Client reconnect delay. */
  readonly clientReconnectBaseMs?: number
  /** Maximum upper bound for randomized Client reconnect delay. */
  readonly clientReconnectMaxMs?: number
  /** Deadline for one Worker-to-Client Runtime or Sources request. */
  readonly clientRuntimeTimeoutMs?: number
  /** Deadline for one non-CDP semantic query. */
  readonly queryTimeoutMs?: number
  /** Maximum live object handles retained per Client Runtime session. */
  readonly maxClientRuntimeObjects?: number
  /** Maximum descriptors returned by one Client property request. */
  readonly maxClientRuntimeProperties?: number
  /** Maximum encoded bytes read for one Client script or source map. */
  readonly maxClientSourceBytes?: number
  /** Maximum Context and Fiber nodes retained in one realm snapshot. */
  readonly maxCordisNodes?: number
  /** Disconnected Cordis snapshots retained after their live realm closes. */
  readonly maxDisconnectedCordisTrees?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-inspector -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-speech-to-text -->
<a id="cinlanclh-experimental-speech-to-text"></a>

## `@cinlan/clh-experimental-speech-to-text`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/speech-to-text/src/index.ts:31`](../packages/experimental/speech-to-text/src/index.ts)

```ts config-catalog
/** Live selection read before a transcription starts; `configure()` writes it through the profile. */
export interface Config {
  /** Registered provider selected when the caller omits an id, or `auto` to follow `autoOrder`. */
  defaultProvider: Volatile<string>
  /** Provider ids considered by automatic selection, in preference order; required while `defaultProvider` is `auto`. */
  autoOrder: string[]
  /** Provider language hint selected when the caller omits one. */
  language: Volatile<string>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-speech-to-text -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-speech-to-text-sensevoice -->
<a id="cinlanclh-experimental-speech-to-text-sensevoice"></a>

## `@cinlan/clh-experimental-speech-to-text-sensevoice`

- `inject`: `speechToText` · `subprocess`
- `source`: [`packages/experimental/speech-to-text-sensevoice/src/config.ts:6`](../packages/experimental/speech-to-text-sensevoice/src/config.ts)

```ts config-catalog
/** Local runtime, inference, and retention settings. */
export interface Config {
  /** Unique registration id; consumers select this exact id. */
  providerId: string
  /** Absolute directory for verified ONNX models. */
  dataRoot: string
  /** Existing directory containing the selected ONNX model and tokens.txt; omission downloads verified files. */
  modelDirectory?: string | undefined
  /** Existing Silero VAD ONNX file; omission downloads the verified model. */
  vadModelPath?: string | undefined
  /** Weight precision; INT8 minimizes first-use download and model storage. */
  precision: 'int8' | 'fp32'
  /** Explicit Hugging Face-compatible origin; bypasses automatic selection and public fallback. */
  modelOrigin?: string | undefined
  /** Hugging Face-compatible origins compared before downloading each missing asset. */
  modelOrigins: string[]
  /** Deadline for concurrent HEAD probes, including redirects to the actual asset. */
  modelProbeTimeoutMs: number
  /** CPU intra-operation thread count. */
  threads: number
  /** Maximum speech segment length passed to the recognizer. */
  segmentSeconds: number
  /** Silero speech probability threshold. */
  vadThreshold: number
  /** Minimum speech duration retained by VAD. */
  minSpeechSeconds: number
  /** Silence separating two speech segments. */
  minSilenceSeconds: number
  /** Recording audio restored ahead of the first VAD segment, which cold start reports late; zero disables it. */
  vadOnsetPaddingSeconds: number
  /** Maximum decoded WAV bytes accepted by the private worker. */
  maxAudioBytes: number
  /** Deadline for runtime preparation and cold model loading. */
  prepareTimeoutMs: number
  /** Deadline for one inference after the worker is ready. */
  inferenceTimeoutMs: number
  /** Idle period before stopping the worker; zero keeps it warm. */
  idleTimeoutMs: number
  /** Maximum accepted running and waiting transcriptions. */
  maxPending: number
  /** Managed process termination grace period. */
  graceMs: number
  /** Maximum retained worker diagnostic bytes. */
  maxLogBytes: number
  /** Maximum transcript response bytes. */
  maxResponseBytes: number
  /** Minimum interval between intermediate download progress notifications. */
  progressIntervalMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-speech-to-text-sensevoice -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-subagent-oar -->
<a id="cinlanclh-experimental-subagent-oar"></a>

## `@cinlan/clh-experimental-subagent-oar`

- `inject`: `subagents`
- `source`: [`packages/experimental/subagent-oar/src/index.ts:27`](../packages/experimental/subagent-oar/src/index.ts)

```ts config-catalog
/** Native runtime selection and deployment settings for one provider instance. */
export interface Config {
  /** OAR default-runtime id; unknown ids fail during plugin activation. */
  runtime: string
  /** Name registered on ctx.subagents (default oar). */
  providerName?: string
  /** Native model id; omission preserves the runtime's model selection. */
  model?: string
  /** Native reasoning effort; unsupported choices fail during startup. */
  effort?: string
  /** Explicit entries applied after ambient credential scrubbing; null removes a value. */
  env?: Record<string, string | null>
  /** Native launch arguments, including permission settings; omission uses OAR defaults. */
  launchArgs?: string[]
  /** Optional turn deadline in milliseconds after startup; omission uses parent cancellation only. */
  timeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-subagent-oar -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-tool-subagent-oar -->
<a id="cinlanclh-experimental-tool-subagent-oar"></a>

## `@cinlan/clh-experimental-tool-subagent-oar`

- `inject`: `tools` · `subagents`
- `source`: [`packages/experimental/tool-subagent-oar/src/index.ts:12`](../packages/experimental/tool-subagent-oar/src/index.ts)

```ts config-catalog
/** Deployment-owned runtime choices exposed by the external delegation tool. */
export interface Config {
  /** Model-visible runtime aliases mapped to registered subagent provider names. */
  providers: Record<string, string>
  /** Model-facing tool name (default subagent_oar). */
  toolName?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-tool-subagent-oar -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-translator -->
<a id="cinlanclh-experimental-translator"></a>

## `@cinlan/clh-experimental-translator`

- `source`: [`packages/experimental/translator/src/index.ts:25`](../packages/experimental/translator/src/index.ts)

```ts config-catalog
/** Routing and bounds for anonymous requests and independent native model translation. */
export interface Config {
  /** Provider selected when a consumer omits it. */
  provider: TranslationProvider
  /** Google-compatible anonymous translation endpoint. */
  googleEndpoint: string
  /** Bing-compatible Microsoft Edge browser translation endpoint. */
  bingEndpoint: string
  /** Deadline covering the request and complete response body, in milliseconds. */
  timeoutMs: number
  /** Maximum UTF-16 code units per request; at least two to admit one supplementary-plane character. */
  maxTextChars: number
  /** Maximum anonymous JSON-body bytes or paid assembled UTF-8 translation bytes. */
  maxResponseBytes: number
  /** Deadline for native admission and complete translation output, in milliseconds. */
  cinlanTimeoutMs: number
  /** Requested output-token cap for independent native Flash translation. */
  cinlanMaxOutputTokens: number
}

/** Explicit anonymous endpoint or native paid model route. */
export type TranslationProvider = AnonymousTranslationProvider | PaidTranslationProvider

/** Anonymous browser endpoint selected for one translation. */
export type AnonymousTranslationProvider = 'google' | 'bing'

/** Explicit native Cinlan credential route selected for paid translation. */
export type PaidTranslationProvider = 'cinlan-account' | 'cinlan-official'
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-translator -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-experimental-worktree -->
<a id="cinlanclh-experimental-worktree"></a>

## `@cinlan/clh-experimental-worktree`

- `inject`: `workingDirectory` · `fs` · `subprocess` · `sandbox` · `sandboxPolicy` · `sessionProjections`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/worktree/src/index.ts:46`](../packages/experimental/worktree/src/index.ts)

```ts config-catalog
/** Worktree location, generated names, executables, subprocess resource limits, and the archive cleanup switch. */
export interface Config {
  /** Keep every checkout when its Session is archived; editable live from the Plugins page. */
  retainOnArchive: Volatile<boolean>
  /** Relative checkout pool inside the source repository. */
  directory?: string
  /** Prefix for automatically generated branch and checkout names. */
  namePrefix?: string
  /** Executable name or absolute execution-world path of a Git release that honors `GIT_NO_LAZY_FETCH`. */
  gitCommand?: string
  /** Node executable used for sandboxed directory allocation. */
  nodeCommand?: string
  /** Deadline in milliseconds for one command. */
  timeoutMs?: number
  /** Subprocess termination grace in milliseconds. */
  graceMs?: number
  /**
   * Maximum captured bytes per subprocess output stream; archive inspection
   * streams `git status`, and inspection and restoration stream the worktree
   * listing, so it bounds only their stderr.
   */
  maxOutputBytes?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-experimental-worktree -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-feishu -->
<a id="cinlanclh-feishu"></a>

## `@cinlan/clh-feishu`

- `inject`: `cliAccounts` · `skills` · `subprocess`
- `source`: [`packages/connector/feishu/src/index.ts:33`](../packages/connector/feishu/src/index.ts)

```ts config-catalog
/** Where lark-cli is. */
export interface Config {
  /**
   * Absolute directory holding the `lark-cli` executable, which the plugin then never downloads. Defaults to the
   * installed `@larksuite/cli` package.
   */
  binDir?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-feishu -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-file-reference-local -->
<a id="cinlanclh-file-reference-local"></a>

## `@cinlan/clh-file-reference-local`

- `inject`: `agents` · `workingDirectory`
- `source`: [`packages/context/file-reference-local/src/index.ts:26`](../packages/context/file-reference-local/src/index.ts)

```ts config-catalog
/** Local file-reference discovery configuration. */
export interface Config {
  /** Maximum ranked candidates returned for one query. */
  maxResults?: number
  /** Maximum indexed files and directories per agent workspace. */
  maxEntries?: number
  /** Directory basenames never traversed or offered. */
  excludedDirectories?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-file-reference-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-forge-gitlab -->
<a id="cinlanclh-forge-gitlab"></a>

## `@cinlan/clh-forge-gitlab`

- `inject`: `forge`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/forge-gitlab/src/index.ts:22`](../packages/experimental/forge-gitlab/src/index.ts)

```ts config-catalog
/** GitLab CLI executable, served hosts, and read limits. */
export interface Config {
  /** GitLab CLI executable name or absolute host path. */
  glabCommand?: string
  /**
   * Host names this provider serves, at least one; list self-managed GitLab hosts explicitly. Editable live: the
   * provider registers again with the new list.
   */
  hosts: Volatile<string[]>
  /** Deadline in milliseconds for one `glab` invocation. */
  timeoutMs?: number
  /** Maximum captured bytes per `glab` output stream and combined JSON bytes of one complete check read or review read. */
  maxOutputBytes?: number
  /** Most review threads one review read returns, which reports itself truncated past it. */
  maxReviewThreads?: number
  /** Most commits one merge request commit listing returns, the oldest ones when there are more. */
  maxCommits?: number
  /**
   * Most merge requests one status query reads, 1 by default: in a query that reads several, GitLab 19.5 reports a
   * mergeable merge request after the first as conflicting. GitLab refuses a query over its complexity limit, which
   * halves the batch.
   */
  statusBatchSize?: number
  /** Most `glab` processes one status fetch runs at once. */
  maxConcurrentRequests?: number
  /** Most bytes of diff version patches kept in memory for the hunks of outdated review threads. */
  maxCachedVersionBytes?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-forge-gitlab -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-frame-forwarding -->
<a id="cinlanclh-frame-forwarding"></a>

## `@cinlan/clh-frame-forwarding`

- `source`: [`packages/experimental/frame-forwarding/src/config.ts:13`](../packages/experimental/frame-forwarding/src/config.ts)

```ts config-catalog
/** Receiver limits passed to the Host service. */
export interface Config {
  /** Maximum surfaces per channel. Video needs one displayed surface, one in flight and one for the producer to render into. */
  maxFrames: number
  /**
   * Native surface allocation budget that every channel of the Desktop window shares, including idle pooled surfaces:
   * `auto` is half of physical memory and at least 256 MiB. The budget never exceeds physical memory; a larger byte
   * count is reduced to it with a Host warning when the first channel opens. A producer whose allocation does not fit
   * waits until other channels return surfaces.
   */
  maxBytes: 'auto' | number
  /**
   * Deadline for adapter detection, native frame delivery including each Desktop shared-texture exchange, producer
   * handshakes, and producer acknowledgements, in milliseconds. A frame's presentation through Desktop waits at most
   * 30000 of them, Desktop's limit.
   */
  requestTimeoutMs: number
  /** Maximum control requests per producer connection awaiting acknowledgement. */
  maxPendingRequests: number
  /**
   * Channel events retained for a renderer that has not read them yet. A newer state of a channel replaces its queued
   * one; beyond the limit the unread events become one snapshot of every channel's state, including unread closures of
   * channels already torn down, and unread frame errors are dropped.
   */
  maxQueuedEvents: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-frame-forwarding -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-fs-local -->
<a id="cinlanclh-fs-local"></a>

## `@cinlan/clh-fs-local`

- `source`: [`packages/fs/fs-local/src/index.ts:53`](../packages/fs/fs-local/src/index.ts)

```ts config-catalog
/** Configuration for the local filesystem backend. */
export interface Config {
  /** Base directory for relative paths. Defaults to `process.cwd()`. */
  cwd?: string
  /**
   * Exclusive UTF-8 byte limit on each overwrite-diff side, capped by the
   * runtime's safe allocation/decode maximum. Defaults to 10 MiB.
   */
  diffBasisMaxBytes?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-fs-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-fs-sandbox -->
<a id="cinlanclh-fs-sandbox"></a>

## `@cinlan/clh-fs-sandbox`

- `inject`: `sandboxPolicy`
- `refs`: [`LocalConfig`](#cinlanclh-fs-local)
- `source`: [`packages/fs/fs-sandbox/src/index.ts:45`](../packages/fs/fs-sandbox/src/index.ts)

```ts config-catalog
/**
 * Plugin config: the local backend's knobs verbatim (`cwd` resolution default
 * and `diffBasisMaxBytes` overwrite-presentation bound). The sandbox default
 * (mode + `workspace-write` fallback root) is NOT here — `ctx.sandboxPolicy`
 * resolves each calling session for every enforcing capability.
 */
export type Config = LocalConfig
```
<!-- END GENERATED config-catalog:@cinlan/clh-fs-sandbox -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-goal -->
<a id="cinlanclh-goal"></a>

## `@cinlan/clh-goal`

- `inject`: `agents` · `sessionProjections`
- `source`: [`packages/goal/goal/src/index.ts:169`](../packages/goal/goal/src/index.ts)

```ts config-catalog
/** Deployment defaults for goal creation. */
export interface Config {
  /** Total rounds used when a create request omits its own cap. */
  defaultMaxGoalRounds?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-goal -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-headless -->
<a id="cinlanclh-headless"></a>

## `@cinlan/clh-headless`

- `inject`: `agentDefaultModel` · `agents` · `sessions`
- `refs`: [`ApprovalPolicy`](subsystems/approval.zh.md)
- `source`: [`packages/bundle/headless/src/index.ts:49`](../packages/bundle/headless/src/index.ts)

```ts config-catalog
/** Plugin config: the task and run options resolved from this app's injected provider service. */
export interface Config {
  /** The prompt text for the single run; absent when the task arrives on stdin. */
  task?: string
  /** Exact Session identity to adopt; absent for a fresh random identity. An id with no stored Session fails. */
  sessionId?: string
  /** Whether stdout carries the machine-readable event stream instead of final text. */
  json?: boolean
  /** Permission preset applied before the task; an explicit CLI flag takes precedence. Omission keeps current policy. */
  permissionMode?: string
  /** Approval behavior applied after preset selection; an explicit CLI flag takes precedence. Omission keeps current policy. */
  approvalPolicy?: ApprovalPolicy
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-headless -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-hmr -->
<a id="cinlanclh-hmr"></a>

## `@cinlan/clh-hmr`

- `refs`: `ChokidarOptions` (`chokidar`)
- `source`: [`packages/boot/hmr/src/index.ts:56`](../packages/boot/hmr/src/index.ts)

```ts config-catalog
/** Module roots and watcher timing, with Chokidar deployment options. */
export interface HmrConfig extends ChokidarOptions {
  /** Directory resolved against the owning context's base URL. */
  base?: string
  /** Module watch roots; an empty list leaves only explicit configuration watches. */
  root: string[]
  /** Milliseconds for combining module changes. */
  debounce: number
  /** Glob patterns excluded from module watching. */
  ignored: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-hmr -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-hooks-claude-code -->
<a id="cinlanclh-hooks-claude-code"></a>

## `@cinlan/clh-hooks-claude-code`

- `inject`: `shell` · `agents` · `workingDirectory`
- `source`: [`packages/experimental/hooks-claude-code/src/index.ts:54`](../packages/experimental/hooks-claude-code/src/index.ts)

```ts config-catalog
/** Plugin config: where the CC hook config lives + substitution roots. */
export interface Config {
  /**
   * Path to a `hooks.json` or a settings file whose `hooks` key holds the config.
   * Process-level: read once at load, a relative path resolves against the process
   * launch cwd, so one config applies to the whole process.
   * TODO(per-session-hook-config): per-session discovery of a project-local
   * `hooks.json` from each `session/new.cwd`.
   */
  configPath: string
  /**
   * Replaces `${CLAUDE_PLUGIN_ROOT}` in command strings (the plugin's root dir).
   */
  pluginRoot?: string
  /**
   * Replaces `${CLAUDE_PROJECT_DIR}` in command strings AND is exported as the
   * `CLAUDE_PROJECT_DIR` env var for hook processes. When omitted, the env var
   * defaults per-run to the agent's current directory (the
   * same dir the hook runs in) — Claude Code always exports this var, and common
   * unmodified hooks reference `$CLAUDE_PROJECT_DIR` for project-relative paths.
   */
  projectDir?: string
  /** Default per-hook timeout in ms when a hook sets none (CC default: 600000). */
  defaultTimeoutMs?: number
  /** Character cap for the `hook/result` event's persisted stderr summary. */
  stderrSummaryMaxChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-hooks-claude-code -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-hooks-codex -->
<a id="cinlanclh-hooks-codex"></a>

## `@cinlan/clh-hooks-codex`

- `inject`: `shell` · `agents` · `workingDirectory`
- `source`: [`packages/experimental/hooks-codex/src/index.ts:53`](../packages/experimental/hooks-codex/src/index.ts)

```ts config-catalog
/** Plugin config: where the Codex hooks.json lives + the model name for payloads. */
export interface Config {
  /**
   * Path to a Codex `hooks.json`. Process-level: read once at load, a relative
   * path resolves against the process launch cwd.
   * TODO(per-session-hook-config): per-session project-local discovery from each
   * `session/new.cwd`.
   */
  configPath: string
  /** The model name stamped on every payload (Codex includes `model` on each event). */
  model?: string
  /** Default per-hook timeout in ms when a hook sets none (Codex default: 600000). */
  defaultTimeoutMs?: number
  /** Character cap for the `hook/result` event's persisted stderr summary. */
  stderrSummaryMaxChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-hooks-codex -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-authentication-desktop -->
<a id="cinlanclh-host-authentication-desktop"></a>

## `@cinlan/clh-host-authentication-desktop`

- `inject`: `connection` · `connection.authentication`
- `source`: [`packages/host/authentication-desktop/src/index.ts:12`](../packages/host/authentication-desktop/src/index.ts)

```ts config-catalog
/** In-memory startup input supplied by the Desktop process owner. */
export interface Config {
  /** Read the credential already validated on the private parent IPC channel. */
  readSecret: () => string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-authentication-desktop -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-authentication-token -->
<a id="cinlanclh-host-authentication-token"></a>

## `@cinlan/clh-host-authentication-token`

- `inject`: `connection` · `connection.authentication` · `credentials`
- `source`: [`packages/host/authentication-token/src/index.ts:16`](../packages/host/authentication-token/src/index.ts)

```ts config-catalog
/** Default browser and API cookie lifetime. */
export interface Config {
  /** Absolute cookie lifetime in days; default 30. */
  cookieMaxAgeDays: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-authentication-token -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-directory-picker-browse -->
<a id="cinlanclh-host-directory-picker-browse"></a>

## `@cinlan/clh-host-directory-picker-browse`

- `source`: [`packages/host/directory-picker-browse/src/index.ts:181`](../packages/host/directory-picker-browse/src/index.ts)

```ts config-catalog
/** Validated plugin configuration. */
export interface Config {
  /** Complete-result bound of one listing level; see {@link BrowseDirectoryPicker.Config}. */
  maxEntries: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-directory-picker-browse -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-frontend-static -->
<a id="cinlanclh-host-frontend-static"></a>

## `@cinlan/clh-host-frontend-static`

- `inject`: `webServer` · `connection`
- `source`: [`packages/host/frontend-static/src/index.ts:34`](../packages/host/frontend-static/src/index.ts)

```ts config-catalog
/** Plugin config: the dist anchor. */
export interface Config {
  /** Absolute path of index.html inside the dist root. */
  distIndex: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-frontend-static -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-open-in-app -->
<a id="cinlanclh-host-open-in-app"></a>

## `@cinlan/clh-host-open-in-app`

- `inject`: `webServer` · `subprocess`
- `source`: [`packages/host/open-in-app/src/index.ts:46`](../packages/host/open-in-app/src/index.ts)

```ts config-catalog
/** Open-in-app host configuration. */
export interface Config {
  /**
   * Per-command deadline in milliseconds for catalog-resolution host
   * commands (`xcode-select`, the Windows registry reads).
   */
  readonly probeTimeoutMs: number
  /**
   * Per-command deadline in milliseconds for icon-extraction host commands
   * (`plutil`/`sips` on macOS, the PowerShell extraction on Windows).
   */
  readonly iconTimeoutMs: number
  /**
   * Early-failure watch window per launch, in milliseconds: a launcher still
   * running when the window closes counts as launched and keeps running, so
   * this bounds how long the open route holds a successful launch, not how
   * long an application may live.
   */
  readonly launchWatchMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-open-in-app -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-product-telemetry-otel -->
<a id="cinlanclh-host-product-telemetry-otel"></a>

## `@cinlan/clh-host-product-telemetry-otel`

- `inject`: `otel`
- `source`: [`packages/host/product-telemetry-otel/src/index.ts:18`](../packages/host/product-telemetry-otel/src/index.ts)

```ts config-catalog
/** Collector routing, application identity, and bounded in-memory batch settings. */
export interface Config {
  /** Full HTTP(S) logs URL. */
  endpoint: string
  /** Collector routing header. */
  channel: string
  /** Resource service.name supplied by the application composition. */
  serviceName: string
  /** Resource service.version supplied by the application composition. */
  serviceVersion: string
  /** Omit to honor OTEL_EXPORTER_OTLP_LOGS_COMPRESSION / OTEL_EXPORTER_OTLP_COMPRESSION. */
  compression?: 'none' | 'gzip'
  /** Maximum records per export; must not exceed maxQueueSize. */
  maxExportBatchSize: number
  /** Maximum queued records; the SDK drops new records when full. */
  maxQueueSize: number
  /** Delay before exporting a partial batch. */
  scheduledDelayMillis: number
  /** Exporter HTTP deadline, including SDK transient-error retries. */
  timeoutMillis: number
  /** Processor deadline for one batch export. */
  exportTimeoutMillis: number
  /** Drain deadline; expiry cancels pending exports before disposal completes. */
  shutdownTimeoutMillis: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-product-telemetry-otel -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-host-webserver -->
<a id="cinlanclh-host-webserver"></a>

## `@cinlan/clh-host-webserver`

- `source`: [`packages/host/webserver/src/index.ts:171`](../packages/host/webserver/src/index.ts)

```ts config-catalog
/** Web server listen, TLS, and response-compression config. */
export interface Config {
  /**
   * Listen address: a concrete IPv4 or IPv6 literal of one local interface,
   * for example the container's own Pod address from `hostname -i`. A loopback
   * literal (any address in 127/8, `::1`, or a mapped form of either) keeps the
   * server on this machine; any other literal serves the network that address
   * belongs to, over plain HTTP unless `tls` is set. The unspecified address —
   * IPv4 any, IPv6 any, and the IPv4-mapped forms of IPv4 any — is rejected at
   * load: it would expose the port on every interface at once.
   */
  host: string
  /** Listen port; zero requests an OS-assigned port. */
  port: number
  /**
   * Serve HTTPS with this certificate and key instead of plain HTTP. Both files
   * are read once, before the listener binds: an unreadable or empty file,
   * invalid PEM, or a key that does not match the certificate rejects
   * initialization rather than falling back to HTTP. The material is never
   * re-read, so replacing a certificate takes a reload. Omitted or null listens
   * over plain HTTP.
   */
  tls?: TlsConfig
  /** Response compression for socket-backed HTTP requests. @default 'none' */
  compression?: 'none' | 'gzip'
  /** Gzip DEFLATE level from 0 through 9. @default 1 */
  compressionLevel?: number
  /** Minimum known response length eligible for gzip; unknown-length streams are eligible. @default 1024 */
  compressionThresholdBytes?: number
}

/**
 * TLS material for the HTTPS listener: one certificate chain file and the
 * private key file it pairs with. Both hold PEM text and both resolve against
 * the process working directory.
 */
export interface TlsConfig {
  /** Certificate chain file, leaf certificate first, PEM, no passphrase. */
  certFile: string
  /** Private key file for the chain's leaf certificate; unencrypted PEM. */
  keyFile: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-host-webserver -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-im -->
<a id="cinlanclh-im"></a>

## `@cinlan/clh-im`

- `inject`: `satori` · `agents` · `sessions` · `sessionPersistence` · `storageDomain` · `attachments`
- `source`: [`packages/experimental/im/src/api.ts:314`](../packages/experimental/im/src/api.ts)

```ts config-catalog
/**
 * Deployment configuration of the IM host: the admission rules plus the limits the store, the send pipeline and the
 * `im_*` tools enforce. The schemastery value with the field defaults lives in `config.ts`.
 */
export interface ImConfig {
  /** Ordered admission rules; the first match admits. Chats matched by no source are neither stored nor emitted. */
  sources: ImSourceConfig[]
  /** Minimum age before settled records may expire, ms. */
  retentionMs: number
  /** Maximum retained message records per chat. */
  maxRecords: number
  /** Maximum UTF-8 bytes of one stored inbound record. */
  maxInputBytes: number
  /** Interval of the dispatch loop, delivery recovery and retention sweep, ms. */
  retryIntervalMs: number
  /** Deadline of one platform request this service makes (a message re-read, the text of a quoted reply), ms. */
  platformTimeoutMs: number
  /**
   * Delay in ms before logging a warning when the Loader composition has not settled and IM intake and delivery
   * recovery remain held (default 30 s).
   */
  compositionWarnMs: number
  /** Inbound media admission: whether admitted images and files are downloaded for the model, and their bounds. */
  media: {
    /** Download admitted images and files so the model can read them; `false` keeps only their labels. */
    download: boolean
    /** Maximum bytes of one downloaded resource (default 10 MiB). */
    maxBytes: number
    /** Maximum resources downloaded for one message (default 9). */
    maxItems: number
    /** Deadline of the address lookup of one inbound fetch, and then of the fetch with its body, ms (default 30 s). */
    timeoutMs: number
    /**
     * Sources a received message may make this host fetch. A message is written by a chat member, not by the session
     * that reads it, so the two sources that reach past the platform are off by default.
     */
    source: {
      /** Accept a `file:` source, which names a path of this host the chat member chose (default off). */
      file: boolean
      /** Accept an http(s) source whose host is, or resolves to, a loopback, private, link-local or multicast
       * address (default off). */
      internal: boolean
    }
  }
  /** Outbound publication limits. */
  send: {
    /** Maximum bytes inlined for a media file of another execution world (default 10 MiB). */
    maxMediaBytes: number
    /** Deadline of one publication operation in milliseconds (default 30 s). */
    operationTimeoutMs: number
  }
  /** `im_*` tools (registered when the `tools` service exists). */
  tools: {
    /** Register only the read tools, so the session never publishes or records a task status. */
    readOnly: boolean
    /** Maximum UTF-8 bytes of one tool result text (default 64 KiB). */
    maxReadBytes: number
    /** Maximum messages of one `im_history` page (default 50). */
    maxHistoryItems: number
    /** Maximum members one `im_members` call lists, across platform pages (default 200). */
    maxMembers: number
    /** Maximum platform roster pages one `im_members` call reads before stopping (default 10). */
    maxMemberPages: number
    /**
     * Session-relative directory `im_read_file` writes a downloaded file into (default
     * `.clh/im`); the path a chat file is staged at stays inside the working directory so
     * the model's own file tools and its subagents can read it.
     */
    fileDir: string
  }
  /**
   * Default dispatcher: the innermost `im/message` listener. Absent, a message no listener handled is ignored;
   * present, every addressed message no listener handled reaches one shared hosted session (`im:dispatcher`).
   */
  defaultDispatch?: ImDispatcherConfig | undefined
}

/**
 * One ordered admission rule: the first rule matching a chat admits it, and a chat matched by no rule is neither
 * stored nor emitted. `writable` grants sessions the right to publish into the chat.
 */
export interface ImSourceConfig {
  /** Stable operator id (branded as {@link ImSourceId} on `ImChat.source`). */
  id: string
  /** Bot id `lark:cli_xxx` | `qq:102106848` | `*`. */
  bot: string
  /** Platform chat ids; absent or empty = any chat of the bot. */
  chats?: string[]
  /** Sender allowlist (platform user ids); absent or empty = any. */
  users?: string[]
  /** Sessions may publish into these chats. */
  writable: boolean
  /** `all` (default; history needs non-addressed messages) or only addressed messages. */
  store: 'all' | 'addressed'
}

/**
 * The default dispatcher of messages no other listener handled: one hosted session (key `im:dispatcher`, owner
 * `dispatcher`) that accumulates a binding per chat it hears and reads every message with a chat header.
 */
export interface ImDispatcherConfig {
  /** Agent preset of the dispatcher session. */
  agentPreset: string
  /** Explicit model-provider route. */
  provider: string
  /** Model id on the configured provider route. */
  model: string
  /** Absolute working directory of the dispatcher session. */
  cwd: string
  /** Output renderer id (default `none`: only the agent's own IM tools publish). */
  output: string
  /** How a dispatched message reaches the agent (default `steer`). */
  delivery: ImDeliveryMode
  /**
   * Global tools the dispatcher session keeps visible (the composition's `restrict`). The dispatcher answers chats
   * that share one history, so an operator can withdraw tools that must not act for every chat at once.
   */
  restrict?: {
    /** Global tool names that stay visible; everything else is removed. */
    allow?: string[]
    /** Global tool names removed from visibility. */
    deny?: string[]
  } | undefined
  /** The prompt section rendered for the dispatcher session only. */
  prompt: {
    /** Unique section name in the system prompt (default `im:dispatcher`). */
    name: string
    /** Position among the sections (default 81, right after `tool:im`). */
    order: number
    /** Guidance text of the dispatcher session. */
    text: string
  }
}

/** How a delivery reaches the session's agent: wake or join the running turn, queue a turn, or add context without waking. */
export type ImDeliveryMode = 'steer' | 'followup' | 'inject'
```
<!-- END GENERATED config-catalog:@cinlan/clh-im -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-im-session-commands -->
<a id="cinlanclh-im-session-commands"></a>

## `@cinlan/clh-im-session-commands`

- `inject`: `im` · `commands` · `agents` · `storageDomain`
- `source`: [`packages/experimental/im-session-commands/src/config.ts:11`](../packages/experimental/im-session-commands/src/config.ts)

```ts config-catalog
/** Operator configuration of the slash commands: who may act, which names pass through, reply language, and receipt retention. */
export interface SessionCommandsConfig {
  /** `all` lets every sender act; `admins` restricts privileged commands to {@link admins}. */
  allow: SessionCommandAllow
  /**
   * Sender ids allowed to run privileged commands when `allow` is `admins`: a bare platform user id
   * (`ou_xxx`), or `botId|userId` to pin one platform.
   */
  admins: string[]
  /** Command names forwarded to the clh command registry (`/compact` by default). */
  passthrough: string[]
  /** Session owners `/clear` and `/new` may reset (the default dispatch session is owned by `dispatcher`). */
  resettable: string[]
  /** Reply language; `zh` by default. */
  locale: SessionCommandsLocale
  /** How long recorded command receipts (`done` and `pending`) are kept before pruning (ms). */
  retentionMs: number
}

/** Who may run a privileged command (`/stop`, `/clear`, `/new`, passthrough). */
export type SessionCommandAllow = 'all' | 'admins'

/**
 * Reply strings of the session-commands plugin: every reply the plugin publishes goes through one table so an operator
 * can switch language with `config.locale` (`zh` by default).
 */

export type SessionCommandsLocale = 'zh' | 'en'
```
<!-- END GENERATED config-catalog:@cinlan/clh-im-session-commands -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-jobs-local -->
<a id="cinlanclh-jobs-local"></a>

## `@cinlan/clh-jobs-local`

- `source`: [`packages/jobs/jobs-local/src/index.ts:47`](../packages/jobs/jobs-local/src/index.ts)

```ts config-catalog
/** Configuration for the process-local job registry. */
export interface Config {
  /**
   * Maximum `running` plus `stopping` jobs per exact owner or in the shared unowned bucket;
   * omission defaults to 10.
   */
  maxConcurrentJobsPerOwner?: number
  /** Live ring retention per job in UTF-8 bytes; omission defaults to 262144. */
  retainBytes?: number
  /**
   * Ring retention kept after a job settles, in UTF-8 bytes; omission defaults to 16384.
   * Settlement keeps every byte the model cursor has not consumed on top of
   * this cap; the first terminal model read then trims to it.
   */
  settledRetainBytes?: number
  /** Poll interval for a job's pull sources, in milliseconds; omission defaults to 150. */
  pumpPollMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-jobs-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-linear -->
<a id="cinlanclh-linear"></a>

## `@cinlan/clh-linear`

- `inject`: `mcpManager` · `systemPrompt`
- `source`: [`packages/connector/linear/src/index.ts:29`](../packages/connector/linear/src/index.ts)

```ts config-catalog
/** Linear MCP endpoint and tool loading for the managed server entry. */
export interface Config {
  /** Streamable HTTP MCP endpoint; defaults to Linear's hosted server. */
  url: string
  /** `on-demand` (default) keeps Linear's tools hidden from each agent until it loads them; `eager` sends all of them. */
  toolLoading: 'eager' | 'on-demand'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-linear -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-cinlan-account -->
<a id="cinlanclh-llm-cinlan-account"></a>

## `@cinlan/clh-llm-cinlan-account`

- `inject`: `llm` · `cinlanAuth`
- `refs`: [`ModelListingConfig`](../packages/llm/llm-cinlan/src/index.ts) · [`ModelOverride`](../packages/llm/llm-cinlan/src/index.ts) · [`ProtocolConfig`](../packages/llm/llm-cinlan/src/index.ts) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/llm/llm-cinlan-account/src/config.ts:15`](../packages/llm/llm-cinlan-account/src/config.ts)

```ts config-catalog
/** Account route configuration; authentication comes exclusively from the account service. */
export interface Config extends Omit<ProtocolConfig, 'models'>, ModelListingConfig {
  /** Field overrides by model id, layered over the account listing and the built-in catalog. */
  modelOverrides: Volatile<Record<string, ModelOverride>>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-cinlan-account -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-cinlan-api-key -->
<a id="cinlanclh-llm-cinlan-api-key"></a>

## `@cinlan/clh-llm-cinlan-api-key`

- `inject`: `llm` · `cinlanAuth`
- `refs`: [`ModelListingConfig`](../packages/llm/llm-cinlan/src/index.ts) · [`ProtocolConfig`](../packages/llm/llm-cinlan/src/index.ts) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/llm/llm-cinlan-api-key/src/config.ts:18`](../packages/llm/llm-cinlan-api-key/src/config.ts)

```ts config-catalog
/** Messages configuration with a per-request API-key reference. */
export interface Config extends ProtocolConfig, ModelListingConfig {
  /** Credential reference resolved per request; defaults to DEEPSEEK_API_KEY. */
  apiKeyEnv: Volatile<string>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-cinlan-api-key -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-mock -->
<a id="cinlanclh-llm-mock"></a>

## `@cinlan/clh-llm-mock`

- `inject`: `llm`
- `source`: [`packages/experimental/llm-mock/src/index.ts:17`](../packages/experimental/llm-mock/src/index.ts)

```ts config-catalog
/** Mock route settings. */
export interface Config {
  /** Text every model call returns. */
  reply: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-mock -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-pi-ai -->
<a id="cinlanclh-llm-pi-ai"></a>

## `@cinlan/clh-llm-pi-ai`

- `inject`: `llm`
- `refs`: `Api` (`@earendil-works/pi-ai`) · `CacheRetention` (`@earendil-works/pi-ai`) · `Model` (`@earendil-works/pi-ai`) · `ModelThinkingLevel` (`@earendil-works/pi-ai`) · `OpenAICompletionsCompat` (`@earendil-works/pi-ai`) · [`RetryPolicyConfig`](../packages/llm/llm/src/index.ts) · `ThinkingBudgets` (`@earendil-works/pi-ai`) · `Transport` (`@earendil-works/pi-ai`) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/llm/llm-pi-ai/src/config.ts:259`](../packages/llm/llm-pi-ai/src/config.ts)

```ts config-catalog
/** Plugin configuration: the provider routes this instance owns. */
export interface Config {
  /**
   * pi-ai provider routes, keyed by provider. An empty (or omitted) dict is
   * the dormant settings-driven posture: the adapter mounts with no routes
   * and registers them the moment a settings section supplies profiles.
   */
  providers: Volatile<Record<string, PiAiProviderProfile>>
}

/** Configuration for one pi-ai provider route; the `providers` dict key IS the route. */
export interface PiAiProviderProfile {
  /** Credential reference (environment-variable name) resolved per request through `ctx.credentials`. */
  apiKeyEnv?: string
  /** Name shown by configuration surfaces; defaults to the route key. */
  displayName?: string
  /**
   * Wire protocol every model on this route speaks. Omission keeps each
   * installed catalog model's own protocol, which is why a catalog route needs
   * no protocol at all; a route the catalog does not ship must name one.
   */
  api?: string
  /** Endpoint for this route's models; defaults to the installed catalog's endpoint. */
  baseURL?: string
  /**
   * This route's model catalog. Omission serves the installed catalog for the
   * route unchanged; an explicit list replaces it, each entry defaulting its
   * unset fields from the installed model of the same id.
   */
  models?: PiAiModelProfile[]
  /**
   * Installed-catalog customizations by model id: each entry reshapes that
   * one model with the same fields a {@link models} entry takes, while the
   * rest of the catalog keeps serving untouched. Only meaningful on a catalog
   * route with no `models` list — `models` already replaces the catalog, so
   * an override beside it, on a route the catalog does not ship, or naming a
   * model the catalog does not describe is refused rather than skipped.
   */
  modelOverrides?: Record<string, PiAiModelOverride>
  /**
   * pi-ai wire-compatibility switches defaulting every model on this route
   * whose protocol declares them; each model's own `compat` overrides per
   * field. What neither sets keeps the installed catalog entry's value, then
   * pi-ai's own detection. A switch no model on the route could read is
   * refused rather than left looking applied.
   */
  compat?: PiAiCompatProfile
  /**
   * Context capacity for a model this route lists that neither the entry nor
   * the installed catalog sizes (default 1,000,000). A guess by construction, so
   * a deployment whose gateway serves smaller models corrects it here.
   */
  defaultContextWindow?: number
  /**
   * Output capability for a model this route lists that neither the entry nor
   * the installed catalog sizes (default 128,000). This sizes the model; it
   * never becomes a per-request cap on its own.
   */
  defaultMaxTokens?: number
  /**
   * Request modalities for a model this route lists that neither its entry's
   * {@link PiAiModelProfile.input} nor the installed catalog declares (default
   * `[text]`). A fallback like the capacities above, not an override: a
   * catalog model keeps the modalities the catalog records for it, and this
   * value never narrows one. A gateway serving vision models the catalog does
   * not describe declares `[text, image]` once here instead of on every entry.
   * Unlike an entry's list, this one may not be empty — nothing sits below it
   * to answer instead.
   */
  defaultInput?: PiAiModality[]
  /** Provider request headers, validated against Fetch when the profile resolves; Harness attribution wins reserved names. */
  headers?: Record<string, string>
  /** Provider-neutral pi-ai reasoning level. */
  reasoning?: ModelThinkingLevel
  /** Token budgets used by reasoning providers that support them. */
  thinkingBudgets?: ThinkingBudgets
  /** Prompt-cache retention preference. */
  cacheRetention?: CacheRetention
  /** Streaming transport preference. */
  transport?: Transport
  /** HTTP/provider SDK timeout in milliseconds. */
  timeoutMs?: number
  /** WebSocket connection timeout in milliseconds. */
  websocketConnectTimeoutMs?: number
  /** Maximum provider idle time while one stream read is outstanding. */
  streamIdleTimeoutMs?: number
  /**
   * Maximum base64-encoded image payload per request. When a request's
   * accumulated images exceed it, the oldest images are replaced by text
   * placeholders until the request fits, so a long session keeps completing
   * requests instead of being rejected by a request-size cap.
   */
  maxRequestImageBytes?: number
  /**
   * Maximum retained image occurrences per request. A request carrying more
   * fails with `IMAGE_OFFLOAD_REQUIRED` naming how many of the oldest
   * occurrences to offload.
   */
  maxRequestImages?: number
  /**
   * Oldest occurrences offloaded per count overflow (default 10, capped at
   * {@link maxRequestImages}); an explicit value must not exceed it. Larger
   * steps rewrite the request prefix less often.
   */
  imageOffloadCountQuantum?: number
  /** Fixed divisor of maxRequestImageBytes when allocating hard per-image budgets; independent of current image count. Default: 20. */
  requestImageBudgetCount?: number
  /** Total-pixel budget for each deterministic inline request version. */
  requestImagePixelBudget?: number
  /** Maximum width and height for each request image; omission uses the selected pi-ai model's resize limits. */
  requestImageMaxDimension?: number
  /**
   * Hard per-image encoded-byte cap overriding the selected model's base64 budget.
   * The effective cap is the smaller of this value and the route's equal share of maxRequestImageBytes.
   * Omission uses the catalog budget converted to raw bytes, or 1 MiB without catalog metadata.
   */
  requestImageMaxBytes?: number
  /** Provider-owned model-request retry policy; omission uses normal mode with five retries. */
  retryPolicy?: RetryPolicyConfig
}

/** One configured model entry: an id plus the catalog fields it overrides. */
export interface PiAiModelProfile {
  /** Model id sent to the provider and accepted by {@link GenerateOptions.model}. */
  id: string
  /** Display name for selectors; defaults to the catalog name, then the id. */
  name?: string
  /** Maximum combined request and response context in tokens. */
  contextWindow?: number
  /**
   * Maximum output tokens. Configuring one also makes it this model's
   * per-request default; a value inherited from the installed catalog, or the
   * route's fallback, is the model's capability and never becomes a request
   * default on its own.
   */
  maxTokens?: number
  /**
   * Request modalities this model accepts. Absent — or empty, which describes
   * a model that accepts nothing and so states no answer either — keeps the
   * installed catalog entry's modalities, then the route's `defaultInput`.
   * Declaring images is what makes a hand-declared vision model usable, and
   * declaring text alone corrects a catalog model whose gateway does not serve
   * what the catalog records. This is a claim about the endpoint, not a check
   * of it: nothing interrogates a gateway for what it accepts, so a model
   * claiming images its endpoint refuses is refused by the provider instead,
   * mid-turn.
   */
  input?: PiAiModality[]
  /**
   * Selectable reasoning efforts. Absent inherits the installed catalog
   * entry's capability (a hand-declared model has none and does not reason);
   * `false` declares a non-reasoning model, which is how a profile strips
   * reasoning from a catalog model its gateway cannot serve; a non-empty dict
   * declares the offered levels and their wire spellings.
   */
  reasoningEfforts?: false | PiAiReasoningEfforts
  /** pi-ai wire-compatibility switches for this model, winning over the route's per field; one its protocol does not declare is refused. */
  compat?: PiAiCompatProfile
}

/**
 * Customization of one installed catalog model, keyed by its id in the
 * route's `modelOverrides` dict — the same fields a `models` entry may set,
 * with the id living in the key. Unlike a `models` list, overrides leave the
 * rest of the catalog serving untouched, which is what makes "correct one
 * model, keep the other thirty-seven" a three-line edit.
 */
export type PiAiModelOverride = Omit<PiAiModelProfile, 'id'>

/**
 * pi-ai wire-compatibility switches, set on the route (its models' default) or
 * per model (winning over the route, field by field).
 *
 * pi-ai decides each of these from the provider id and baseURL when no layer
 * sets it, and a private gateway's URL says nothing: for an endpoint it does
 * not recognize the detection answers as though it were OpenAI itself, which
 * is wrong for most OpenAI-compatible gateways. So every field here is one a
 * deployment must be able to state because nothing can infer it, while the
 * fields pi-ai's catalog sets for a named vendor stay withheld.
 *
 * A field belongs to the protocols whose upstream compat type declares it: a
 * model-level switch its protocol does not take fails resolution, and a
 * route-level one skips past models it cannot fit. "The three Responses
 * protocols" below means `openai-responses`, `azure-openai-responses`, and
 * `openai-codex-responses`, which pi-ai gives one shared compat type, so a
 * switch settable on one is settable on all three.
 */
export interface PiAiCompatProfile {
  /** Whether the endpoint accepts `store`; `openai-completions`. */
  supportsStore?: boolean
  /**
   * Whether the endpoint accepts the `developer` role for the system prompt,
   * which pi-ai sends only to a reasoning model; `false` keeps `system`.
   * `openai-completions` and the three Responses protocols.
   */
  supportsDeveloperRole?: boolean
  /** Whether the endpoint accepts `reasoning_effort`; `openai-completions`. */
  supportsReasoningEffort?: boolean
  /** Whether the endpoint accepts `stream_options: {include_usage: true}`; `openai-completions`. */
  supportsUsageInStreaming?: boolean
  /**
   * Whether streams include `finish_reason`; `false` lets pi-ai infer the
   * terminal reason when the stream ends; `openai-completions`.
   */
  supportsFinishReason?: boolean
  /** Which output-cap field the endpoint reads; `openai-completions`. */
  maxTokensField?: NonNullable<OpenAICompletionsCompat['maxTokensField']>
  /** Whether tool results must carry `name`; `openai-completions`. */
  requiresToolResultName?: boolean
  /** Whether a user message after tool results needs an assistant message between; `openai-completions`. */
  requiresAssistantAfterToolResult?: boolean
  /** Whether thinking blocks must travel as text in `<thinking>` delimiters; `openai-completions`. */
  requiresThinkingAsText?: boolean
  /** Whether replayed assistant messages need an empty `reasoning_content` while reasoning is on; `openai-completions`. */
  requiresReasoningContentOnAssistantMessages?: boolean
  /** Reasoning parameter format the endpoint expects; `openai-completions`. */
  thinkingFormat?: PiAiThinkingFormat
  /**
   * Kwargs sent as `chat_template_kwargs`, which pi-ai reads only under the
   * two `chat-template` thinking formats; `openai-completions`. Nothing checks
   * that pairing: the format in force may come from the installed catalog
   * entry or from pi-ai's own baseURL detection, neither of which resolution
   * can read, so kwargs set beside another format are sent nowhere.
   */
  chatTemplateKwargs?: NonNullable<OpenAICompletionsCompat['chatTemplateKwargs']>
  /** Arguments sent as `chat_template_args` under the `baseten` thinking format; `openai-completions`. */
  chatTemplateArgs?: NonNullable<OpenAICompletionsCompat['chatTemplateArgs']>
  /** Alias for `thinkingTokenBudgetField: "thinking_token_budget"`; an explicit field wins. `openai-completions`. */
  supportsThinkingTokenBudget?: boolean
  /** Request field carrying the reasoning budget from `thinkingBudgets`; omitted unless configured. `openai-completions`. */
  thinkingTokenBudgetField?: PiAiThinkingTokenBudgetField
  /** vLLM scheduler `priority`; lower runs earlier, and the server must enable priority scheduling. Omitted unless configured. */
  vllmPriority?: number
  /** Whether `openai-responses` accepts `max_output_tokens`; `false` omits it. Azure and Codex ignore this shared compat field. */
  supportsMaxOutputTokens?: boolean
  /**
   * Whether the endpoint accepts `strict` in tool definitions;
   * `openai-completions`, the three Responses protocols, `bedrock-converse-stream`.
   */
  supportsStrictMode?: boolean
  /** Prompt-cache marker convention; `openai-completions`. */
  cacheControlFormat?: NonNullable<OpenAICompletionsCompat['cacheControlFormat']>
  /**
   * Whether the endpoint accepts long prompt-cache retention;
   * `openai-completions`, the three Responses protocols, `anthropic-messages`.
   */
  supportsLongCacheRetention?: boolean
  /** Whether the endpoint accepts per-tool `eager_input_streaming`; `anthropic-messages`. */
  supportsEagerToolInputStreaming?: boolean
  /** Whether the endpoint accepts `cache_control` on tool definitions; `anthropic-messages`. */
  supportsCacheControlOnTools?: boolean
  /** Whether the endpoint accepts the `temperature` request field; `anthropic-messages`. */
  supportsTemperature?: boolean
  /** Whether to force adaptive thinking regardless of model id; `anthropic-messages`. */
  forceAdaptiveThinking?: boolean
  /** Whether to replay an empty thinking signature instead of converting thinking to text; `anthropic-messages`. */
  allowEmptySignature?: boolean
  /** Whether the endpoint accepts Anthropic strict tool schemas; `anthropic-messages`. */
  supportsStrictTools?: boolean
}

/** One request modality a pi-ai model may accept. */
export type PiAiModality = Model<Api>['input'][number]

/**
 * Selectable reasoning efforts for one model: each key is a level the model
 * offers (and selectors show), and its value is the wire spelling dispatch
 * sends for it. `off` alone may leave its value empty — "supported, send
 * nothing" — because for most providers not thinking is the parameter's
 * absence; every other declared level must name a wire value. A level absent
 * from the dict is not offered.
 */
export type PiAiReasoningEfforts = Partial<Record<ModelThinkingLevel, string | null>>

/** One reasoning-dispatch wire format a profile may name. */
export type PiAiThinkingFormat = NonNullable<OpenAICompletionsCompat['thinkingFormat']>

/** The reasoning-budget field spellings pi-ai accepts. */
export type PiAiThinkingTokenBudgetField = NonNullable<OpenAICompletionsCompat['thinkingTokenBudgetField']>
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-pi-ai -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-replay -->
<a id="cinlanclh-llm-replay"></a>

## `@cinlan/clh-llm-replay`

- `inject`: `llm`
- `refs`: [`LlmModelBadge`](../packages/llm/llm/src/index.ts) · [`ModelModality`](../packages/llm/llm/src/index.ts) · [`RetryPolicyConfig`](../packages/llm/llm/src/index.ts) · [`SystemPromptUpdate`](../packages/llm/llm/src/index.ts) · [`ToolUpdate`](../packages/llm/llm/src/index.ts)
- `source`: [`packages/test-support/llm-replay/src/index.ts:1116`](../packages/test-support/llm-replay/src/index.ts)

```ts config-catalog
/** Plugin config: the {@link ReplayConfig} inputs, each defaulting to its `CLH_SNAPSHOT_*` env var in `apply`. */
export interface Config {
  /** Override the fixture path; defaults to `$CLH_SNAPSHOT_FILE`. */
  file?: string
  /** Override the sidecar path; defaults to `$CLH_SNAPSHOT_OVERRIDE`. */
  overrideFile?: string
  /**
   * Override the child-log paths; defaults to `$CLH_SNAPSHOT_CHILD_FILES` (a
   * path-separator-delimited list). Each is a recorded subagent session log for
   * a nested-agent scenario; absent/empty for a single-session scenario.
   */
  childFiles?: string[]
  /** Optional replay-only provider catalog; absent or empty selects catch-all waterfall replay. */
  providers?: ReplayProviderConfig[]
  /** Optional per-chunk pacing delay in ms (see {@link ReplayConfig.paceMs}); absent keeps burst yield. */
  paceMs?: number
}

/** One provider route exposed by the replay adapter. */
export interface ReplayProviderConfig {
  /** Provider route used for replay requests. */
  id: string
  /** Selector label; defaults to {@link id}. */
  name?: string
  /** Advisory models exposed to replay scenarios that exercise discovery. */
  models?: ReplayModelConfig[]
  /** Optional provider-owned retry policy used by assembled recovery snapshots. */
  retryPolicy?: RetryPolicyConfig
}

/** One model exposed by a replay-only provider catalog. */
export interface ReplayModelConfig {
  /** Model id used for replay requests. */
  id: string
  /** Selector label; defaults to {@link id}. */
  name?: string
  /** Optional selector description. */
  description?: string
  /** Optional positive integer context capacity published by the replay adapter. */
  contextWindow?: number
  /** Optional declared input modalities, so a scenario can exercise capability gates (e.g. image-capable `read_image`). */
  inputModalities?: readonly ModelModality[]
  /**
   * Optional per-request output cap the replay route materializes when callers
   * omit one, so replay reconstructs the request header a live catalog produced.
   */
  defaultMaxTokens?: number
  /**
   * Optional flat visual-token price the replay route declares for every
   * retained request image, so keyless scenarios exercise route-priced
   * request pressure; each occurrence is priced at this value plus its
   * request-preview handle text. Requires {@link inputModalities} to include
   * `image` — a text-only route never sends visual tokens. Absent declares
   * no image pricing.
   */
  imageRequestTokens?: number
  /** Optional reasoning-effort ids from least to greatest selectable effort. */
  reasoningEfforts?: string[]
  /**
   * Optional effort materialized when callers omit one; must appear in
   * {@link reasoningEfforts} or call resolution rejects the route.
   */
  defaultReasoningEffort?: string
  /** Optional in-history system prompt replacement for a keyless replay route. */
  systemPromptUpdate?: SystemPromptUpdate
  /** Optional mid-conversation tool declaration mode for a keyless replay route. */
  toolUpdate?: ToolUpdate
  /** Optional selector badge the replay catalog advertises, so keyless Web scenarios render one. */
  badge?: LlmModelBadge
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-replay -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-llm-retry -->
<a id="cinlanclh-llm-retry"></a>

## `@cinlan/clh-llm-retry`

- `inject`: `agents` · `sessionProjections`
- `source`: [`packages/llm/llm-retry/src/index.ts:26`](../packages/llm/llm-retry/src/index.ts)

```ts config-catalog
/** This policy executor has no config; providers own `retryPolicy`. */
export type Config = Readonly<Record<string, never>>
```
<!-- END GENERATED config-catalog:@cinlan/clh-llm-retry -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-lsp-stdio -->
<a id="cinlanclh-lsp-stdio"></a>

## `@cinlan/clh-lsp-stdio`

- `inject`: `fs` · `lsp` · `subprocess`
- `source`: [`packages/lsp/lsp-stdio/src/index.ts:71`](../packages/lsp/lsp-stdio/src/index.ts)

```ts config-catalog
/** Plugin configuration: provider id → local language-server configuration. */
export interface Config {
  /** Non-empty table of stable provider ids to independent local server configurations. */
  servers: Record<string, LspLocalServerConfig>
}

/** One configured local language server and its host bounds. */
export interface LspLocalServerConfig {
  /** Executable to spawn (absolute, or resolved on PATH at load). */
  command: string
  /** Lowercase leading-dot extension → LSP language id (e.g. `{ '.ts': 'typescript' }`). */
  extensionToLanguage: Record<string, string>
  /** Arguments passed to the executable (no shell). Default `[]`. */
  args?: string[]
  /** Extra env vars merged on top of the scrubbed ambient env. Default `{}`. */
  env?: Record<string, string>
  /** Static `initialize` options forwarded to the server. Default `null`. */
  initializationOptions?: unknown
  /** Static answer to every `workspace/configuration` item. Default `null`. */
  configuration?: unknown
  /** Largest single framed message accepted from the server (bytes). Default 16000000. */
  maxMessageBytes?: number
  /** Largest stderr tail retained for diagnostics (bytes). Default 1000000. */
  maxStderrBytes?: number
  /** Largest source file this host will open (bytes). Default 4000000. */
  maxDocumentBytes?: number
  /** Graceful `shutdown`/`exit` budget before escalation (ms). Default 5000. */
  shutdownTimeoutMs?: number
  /** Request-cancel and SIGTERM→SIGKILL grace (ms). Default 2000. */
  killGraceMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-lsp-stdio -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-mcp-client -->
<a id="cinlanclh-mcp-client"></a>

## `@cinlan/clh-mcp-client`

- `inject`: `tools`
- `source`: [`packages/mcp/mcp-client/src/index.ts:136`](../packages/mcp/mcp-client/src/index.ts)

```ts config-catalog
/** Configuration for one stdio or Streamable HTTP MCP server. */
export type Config = StdioConfig | StreamableHttpConfig

/** Config for connecting to an MCP server via a spawned child process over stdio. */
export interface StdioConfig {
  /** Selects child-process stdio transport. */
  transport: 'stdio'
  /**
   * Stable local namespace for this server's model-facing tool names
   * (`mcp__<serverName>__<rawName>`). Must match `[A-Za-z0-9_-]{1,32}` and be
   * unique among live mcp-client instances in the same registration scope.
   */
  serverName: string
  /** Executable used to start the server. */
  command: string
  /** Arguments passed directly, without shell interpolation. */
  args: string[]
  /** Extra env vars merged on top of scrubbed ambient env. */
  env: Record<string, string>
  /** Working directory for the child process. */
  cwd: string
  /** Timeout per tool call or resource request in milliseconds. */
  toolCallTimeoutMs: number
  /** Optional budget for one connection attempt plus its initial tool sync, in milliseconds. */
  startupTimeoutMs?: number
  /** Budget for transport closure and local cleanup, in milliseconds (default 5000). */
  closeTimeoutMs: number
  /** Resolve `${credential:…}` in transport strings at runtime and redact resolved values from diagnostics (default false). */
  expandTemplates: boolean
  /** Fail plugin activation when the initial connection or tool synchronization fails. */
  failOnStartupError: boolean
  /** Maximum UTF-8 bytes of attributed server instructions (default 32768). */
  maxInstructionBytes?: number
  /** Automatic reconnect policy after a lost connection; omission uses the defaults. */
  reconnect?: ReconnectConfig
  /** `on-demand` lists the server's tools for agents to load instead of registering them (default `eager`). */
  toolLoading: 'eager' | 'on-demand'
  /** Maximum characters of each tool's summary in an on-demand server's prompt catalog (default 160). */
  catalogDescriptionMaxLength: number
}

/** Config for connecting to an MCP server over Streamable HTTP (SSE). */
export interface StreamableHttpConfig {
  /** Optional per-entry OAuth identity; passive connections never start browser authorization. */
  oauth?: McpOAuthConfig
  /** Selects Streamable HTTP transport. */
  transport: 'streamable-http'
  /**
   * Stable local namespace for this server's model-facing tool names
   * (`mcp__<serverName>__<rawName>`). Must match `[A-Za-z0-9_-]{1,32}` and be
   * unique among live mcp-client instances in the same registration scope.
   */
  serverName: string
  /** MCP endpoint URL. */
  url: string
  /** Additional headers attached to MCP requests. */
  headers: Record<string, string>
  /** Timeout per tool call or resource request in milliseconds. */
  toolCallTimeoutMs: number
  /** Optional budget for one connection attempt plus its initial tool sync, in milliseconds. */
  startupTimeoutMs?: number
  /** Budget for transport closure and local cleanup, in milliseconds (default 5000). */
  closeTimeoutMs: number
  /** Resolve `${credential:…}` in transport strings at runtime and redact resolved values from diagnostics (default false). */
  expandTemplates: boolean
  /** Fail plugin activation when the initial connection or tool synchronization fails. */
  failOnStartupError: boolean
  /** Maximum UTF-8 bytes of attributed server instructions (default 32768). */
  maxInstructionBytes?: number
  /** Automatic reconnect policy after a lost connection; omission uses the defaults. */
  reconnect?: ReconnectConfig
  /** `on-demand` lists the server's tools for agents to load instead of registering them (default `eager`). */
  toolLoading: 'eager' | 'on-demand'
  /** Maximum characters of each tool's summary in an on-demand server's prompt catalog (default 160). */
  catalogDescriptionMaxLength: number
}

/** Automatic reconnect policy for one MCP server connection. */
export interface ReconnectConfig {
  /** Reconnect automatically after a lost connection (default true). */
  enabled?: boolean
  /** First reconnect delay in milliseconds; doubles per consecutive failed attempt (default 500). */
  initialDelayMs?: number
  /** Backoff ceiling in milliseconds; also the uptime after which the attempt budget resets (default 30000). */
  maxDelayMs?: number
  /** Consecutive failed attempts per outage before giving up for good (default 10). */
  maxAttempts?: number
}

/** One server's credential identity and authorization budgets. */
export interface McpOAuthConfig {
  /** Stable `mcp-client/<id>` credential-record address, unique per managed entry. */
  credentialKey: string
  /** Pre-registered public client; omission enables explicit dynamic registration. */
  clientId?: string
  /** Requested scope; omission uses the server's challenge. */
  scope?: string
  /** Deadline for each authorization-server request, in milliseconds (default 10000). */
  requestTimeoutMs: number
  /** Deadline through the browser callback and token exchange, in milliseconds (default 600000). */
  authorizationTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-mcp-client -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-mcp-manager -->
<a id="cinlanclh-mcp-manager"></a>

## `@cinlan/clh-mcp-manager`

- `inject`: `tools`
- `refs`: [`McpOAuthConfigInput`](../packages/mcp/mcp-client/src/index.ts) · [`ReconnectConfig`](../packages/mcp/mcp-client/src/index.ts) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/mcp/mcp-manager/src/index.ts:44`](../packages/mcp/mcp-manager/src/index.ts)

```ts config-catalog
/** Manager configuration with live server entries. */
export interface Config {
  /** Managed servers keyed by `serverName`. */
  servers: Volatile<Record<string, McpManagedServerEntry>>
}

/**
 * One managed server entry. Deliberately flat rather than a per-transport
 * union: the manager's write-time validation owns the per-transport field
 * rules, and its refusals name the offending field where a union's shape error
 * would not.
 */
export interface McpManagedServerEntry {
  /** Optional OAuth configuration; each entry owns a distinct stable credential key, and the MCP client host resolves the rest. */
  oauth?: McpOAuthConfigInput
  /** Which transport the instance uses. */
  transport: 'stdio' | 'streamable-http'
  /** stdio: executable used to start the server; `''` while unset. */
  command: string
  /** stdio: arguments passed without shell interpolation. */
  args: string[]
  /** stdio: extra child environment; values may use `${credential:…}` templates. */
  env: Record<string, string>
  /** stdio: working directory for the child process. */
  cwd: string
  /** streamable-http: MCP endpoint URL; `''` while unset. */
  url: string
  /** streamable-http: extra request headers; values may use templates. */
  headers: Record<string, string>
  /** Durable intent: whether the entry asks for a running instance. */
  enabled: boolean
  /** Per-tool-call timeout override in milliseconds; omission uses the mcp-client default. */
  toolCallTimeoutMs?: number
  /** Per-attempt startup budget in milliseconds; the manager schema defaults to 30000. */
  startupTimeoutMs: number
  /** Cleanup budget override in milliseconds; omission uses the mcp-client default. */
  closeTimeoutMs?: number
  /** Reconnect policy; the MCP client host validates it, and omission uses the mcp-client defaults. */
  reconnect?: ReconnectConfig
  /** `on-demand` keeps the server's tools out of every tool list until an agent loads them; default `eager`. */
  toolLoading: 'eager' | 'on-demand'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-mcp-manager -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-message-feedback -->
<a id="cinlanclh-message-feedback"></a>

## `@cinlan/clh-message-feedback`

- `inject`: `sessionPersistence` · `sessions`
- `source`: [`packages/feedback/message-feedback/src/index.ts:40`](../packages/feedback/message-feedback/src/index.ts)

```ts config-catalog
/** Required deployment policy for optional notes. */
export interface Config {
  /** Maximum UTF-8 byte length accepted for one note. */
  readonly maxNoteBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-message-feedback -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-notion -->
<a id="cinlanclh-notion"></a>

## `@cinlan/clh-notion`

- `inject`: `mcpManager` · `systemPrompt`
- `source`: [`packages/connector/notion/src/index.ts:29`](../packages/connector/notion/src/index.ts)

```ts config-catalog
/** Notion MCP endpoint and tool loading for the managed server entry. */
export interface Config {
  /** Streamable HTTP MCP endpoint; defaults to Notion's hosted server. */
  url: string
  /** `on-demand` (default) keeps Notion's tools hidden from each agent until it loads them; `eager` sends all of them. */
  toolLoading: 'eager' | 'on-demand'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-notion -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-office-kit -->
<a id="cinlanclh-office-kit"></a>

## `@cinlan/clh-office-kit`

- `source`: [`packages/document/office-kit/src/index.ts:54`](../packages/document/office-kit/src/index.ts)

```ts config-catalog
/** Provider concurrency and kit rendering/font configuration. */
export interface Config {
  /** Maximum simultaneous conversions; queued callers remain cancellable. */
  maxConcurrentConversions: number
  /** Maximum metadata-only jobs awaiting source admission. */
  maxQueuedJobs: number
  /** Maximum outstanding conversion readers. */
  maxReaders: number
  /** Maximum reserved bytes across admitted source reads and conversions. */
  maxSourceBytes: number
  /** Maximum concurrent background jobs; zero refuses speculative work. */
  maxBackgroundConversions: number
  /** Maximum retained content-addressed outputs. */
  maxCachedEntries: number
  /** Maximum retained output bytes. */
  maxCachedBytes: number
  /** Maximum retained source-version aliases to cached content. */
  maxSourceEntries: number
  /** Absolute directory for converted and recalculated files, with one subdirectory per Session. */
  outputDirectory: string
  /** Milliseconds a converted or recalculated file is kept. */
  outputRetentionMs: number
  /** Maximum bytes across retained converted and recalculated files; the oldest leave first. */
  maxOutputStoreBytes: number
  /** Deadline in milliseconds of one conversion, or of all Poppler processes of one rendering; excludes the CLH queue. */
  timeoutMs: number
  /** Maximum authorized source bytes. */
  maxInputBytes: number
  /** Maximum complete PDF, converted, or recalculated file bytes. */
  maxOutputBytes: number
  /** Image resolution in DPI of PDF exports; `renderImages()` takes its resolution from each request's `dpi`. */
  maxImageResolution: number
  /** Maximum OOXML ZIP entries. */
  maxArchiveEntries: number
  /** Maximum total declared uncompressed OOXML bytes. */
  maxUncompressedBytes: number
  /** Absolute font roots; omission uses the kit's platform defaults. */
  fontDirectories?: string[]
  /** Ordered font-family preference groups; omission retains the kit defaults. */
  fontFallbacks?: string[][]
  /** Maximum physical font files indexed by each converter. */
  maxFontFiles: number
  /** Maximum individual font-file bytes. */
  maxFontFileBytes: number
  /** Maximum original font bytes loaded for a conversion. */
  maxLoadedFontBytes: number
  /**
   * Image rendering backends tried in order for requests without `renderer`, per input type. Each list is nonempty
   * and duplicate-free.
   */
  renderers: {
    /** Order for every input except PDF; excludes `poppler`, which renders only PDF. */
    office: DocumentRenderer[]
    /** Order for PDF input. */
    pdf: DocumentRenderer[]
  }
  /** Poppler executables used by the `poppler` renderer. */
  poppler: {
    /** `pdftoppm` executable: a bare name looked up on the subprocess provider's PATH, or an absolute path there. */
    pdftoppm: string
    /** `pdfinfo` executable: a bare name looked up on the subprocess provider's PATH, or an absolute path there. */
    pdfinfo: string
  }
}

/**
 * Image rendering backend: `libreoffice` renders every image input in the provider's LibreOffice Kit converter;
 * `poppler` renders PDF only, through short-lived `pdfinfo` and `pdftoppm` subprocesses.
 */
export type DocumentRenderer = 'libreoffice' | 'poppler'
```
<!-- END GENERATED config-catalog:@cinlan/clh-office-kit -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-permission-presets -->
<a id="cinlanclh-permission-presets"></a>

## `@cinlan/clh-permission-presets`

- `inject`: `shell` · `approval` · `sessions` · `agents` · `sessionProjections`
- `refs`: [`ApprovalPolicy`](subsystems/approval.zh.md) · [`SandboxMode`](subsystems/sandbox.zh.md) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/interaction/permission-presets/src/index.ts:161`](../packages/interaction/permission-presets/src/index.ts)

```ts config-catalog
/** The {@link PermissionPresetService} config: preset table and composition default. */
export interface Config {
  /**
   * The preset table: name → knob bundle. Defaults to `workspace-write`
   * (workspace-write + ask) and `danger-full-access` (danger-full-access +
   * never). The names `custom` and `auto` are reserved for derived state and
   * the Auto review integration respectively.
   */
  presets: Record<string, PresetSpec>
  /**
   * Default for new sessions. When omitted, the preset matching the composed
   * sandbox and approval defaults is used.
   */
  defaultPreset: Volatile<string | undefined>
}

/** One preset's sandbox/approval bundle and optional client presentation. */
export interface PresetSpec {
  /** The `sandbox/mode` value the preset writes through. */
  sandbox: SandboxMode
  /** The `approval/policy` value the preset writes through. */
  approval: ApprovalPolicy
  /** The display label a client shows for this preset; the raw table key when omitted. */
  name?: string
  /** One user-facing sentence on what the preset means; omitted when not configured. */
  description?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-permission-presets -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-persona -->
<a id="cinlanclh-persona"></a>

## `@cinlan/clh-persona`

- `inject`: `systemPrompt`
- `source`: [`packages/preset/persona/src/index.ts:23`](../packages/preset/persona/src/index.ts)

```ts config-catalog
/** Plugin config: the persona text this composition contributes. */
export interface Config {
  /**
   * Persona prose rendered as the `deployment:persona-prefix` section. A template:
   * complete `{{…}}` groups interpolate strictly against registered prompt
   * variables. Empty text drops the section at render, matching the registry.
   */
  prefix: string
  /**
   * Persona suffix template rendered after first-party guidance. Omitted or empty
   * text shadows the deployment suffix away; interpolation is strict.
   */
  suffix?: string
  /** Make the prefix the complete system prompt, suppressing the suffix and every other section. */
  complete?: boolean
  /** Suppress dynamic runtime-context snapshots for this persona's agent scope. */
  includeRuntimeContext?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-persona -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-plan-mode -->
<a id="cinlanclh-plan-mode"></a>

## `@cinlan/clh-plan-mode`

- `inject`: `tools` · `systemPrompt` · `sessionProjections` · `agents`
- `source`: [`packages/plan/plan-mode/src/index.ts:73`](../packages/plan/plan-mode/src/index.ts)

```ts config-catalog
/** Deployment-owned plan guidance. */
export interface PlanModeConfig {
  /** Guidance rendered as the `plan:policy` prompt section while plan mode is active. */
  section: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-plan-mode -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-plugin-manager -->
<a id="cinlanclh-plugin-manager"></a>

## `@cinlan/clh-plugin-manager`

- `inject`: `loader` · `profileContext`
- `refs`: [`NpmFileSource`](subsystems/boot.zh.md)
- `source`: [`packages/boot/plugin-manager/src/index.ts:57`](../packages/boot/plugin-manager/src/index.ts)

```ts config-catalog
/** The pnpm executable, registries, and limits for diagnostics, lookups and connection checks. */
export interface Config {
  /** The pnpm executable name or path; resolved through `PATH` like the `clh plugin` command. */
  pnpmCommand?: string
  /** Maximum retained package-operation diagnostic bytes. */
  outputBytes?: number
  /** Maximum time to wait for another process's profile package operation. */
  lockWaitMs?: number
  /** Bound on one registry lookup an inspection runs, in milliseconds. */
  inspectTimeoutMs?: number
  /** Maximum duration of the GitHub repository connection check before installation, in milliseconds. */
  githubConnectionTimeoutMs?: number
  /** Maximum duration of each HTTP(S) and SSH access probe of a self-hosted Git repository before installation, in milliseconds. */
  gitTransportTimeoutMs?: number
  /** Maximum time one captured package run may print nothing before the manager terminates it, in milliseconds. */
  idleTimeoutMs?: number
  /** The registry lookups and installations ask first, as an http(s) URL; absent, the one pnpm's own configuration names. */
  registry?: string
  /**
   * Registries asked in turn, as http(s) URLs, while the one before is unreachable or holds no copy of the package.
   * A registry outside this set and `registry` is asked alone, and so is the one pnpm's own configuration names
   * unless that is npm's own registry or one of these.
   */
  fallbackRegistries?: string[]
  /** How many of the newest versions above the installed one a version listing reads and returns. */
  versionListLimit?: number
  /** How many single-version registry lookups a version listing runs at once. */
  versionLookupConcurrency?: number
  /** Largest bundle detail document, and largest locale file read for one, in bytes. */
  detailMaxBytes?: number
  /** Largest image served beside a bundle detail document, in bytes. */
  detailImageMaxBytes?: number
  /** Deadline of one npm file CDN request for an offered bundle's detail document. */
  detailFetchTimeoutMs?: number
  /** npm file CDNs that offered bundles are read from, in order; a read's `npmFileSources` moves the CDNs it names first. */
  detailNpmFileSources?: NpmFileSource[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-plugin-manager -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-plugin-market -->
<a id="cinlanclh-plugin-market"></a>

## `@cinlan/clh-plugin-market`

- `inject`: `pluginManager`
- `refs`: [`NpmFileSource`](subsystems/boot.zh.md) · `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/boot/plugin-market/src/index.ts:45`](../packages/boot/plugin-market/src/index.ts)

```ts config-catalog
/** Index sources and fetch limits. */
export interface Config {
  /** Index URLs in display order; Settings and `setIndexes` write this field without remounting the service. */
  indexes: Volatile<string[]>
  /** Deadline for an HTTP index or detail file request, including its body. */
  fetchTimeoutMs: number
  /** Largest accepted index body in bytes. */
  maxBytes: number
  /** Lifetime of a successfully read index document, a detail read result, and a repository's default-branch commit. */
  cacheTtlMs: number
  /** Largest detail document in bytes. */
  detailMaxBytes: number
  /** Largest image beside a detail document in bytes. */
  detailImageMaxBytes: number
  /** Largest amount in bytes one Git command adds to a partial clone; a repository whose fetch adds more is not read. */
  detailRepositoryMaxBytes: number
  /** Largest total size of the partial clones; least recently used ones are deleted beyond it. */
  detailCacheMaxBytes: number
  /** Directory of the partial clones, relative to the profile directory; absent means `.plugin-market/repositories`. */
  detailCacheDir?: string
  /** Deadline for a Git index read and for each Git command used to read an index or plugin details. */
  detailGitTimeoutMs: number
  /** npm file CDNs read in order; a read's `npmFileSources` moves the CDNs it names first. */
  detailNpmFileSources: NpmFileSource[]
  /** Hosts serving the GitLab repository files API. */
  detailGitlabHosts: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-plugin-market -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-plugin-package-inventory-cinlan -->
<a id="cinlanclh-plugin-package-inventory-cinlan"></a>

## `@cinlan/clh-plugin-package-inventory-cinlan`

- `inject`: `agents` · `cinlanLlmApiExtensions` · `loader`
- `source`: [`packages/llm/plugin-package-inventory-cinlan/src/index.ts:32`](../packages/llm/plugin-package-inventory-cinlan/src/index.ts)

```ts config-catalog
/** Plugin-package request contribution configuration. */
export interface Config {
  /** Contribute `clh_plugin_packages` to official Cinlan requests. Defaults to `true`. */
  enabled?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-plugin-package-inventory-cinlan -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-ptc-runtime-node -->
<a id="cinlanclh-ptc-runtime-node"></a>

## `@cinlan/clh-ptc-runtime-node`

- `inject`: `fs` · `subprocess` · `sandbox` · `sandboxPolicy`
- `source`: [`packages/ptc-runtime/ptc-runtime-node/src/config.ts:8`](../packages/ptc-runtime/ptc-runtime-node/src/config.ts)

```ts config-catalog
/** Deployment-varying runtime bounds and launch choices. */
export interface Config {
  /** Worker invocation in the subprocess world; omitted selects the local carrier. */
  launch?: LaunchConfig
  /** persistent-in-memory, the default, retains a REPL per owner; per-call uses fresh async function bodies; vm-script uses VM contexts. */
  executionMode?: 'per-call' | 'persistent-in-memory' | 'vm-script'
  /** Retain a Script process and context per stateOwner; only supported with executionMode: vm-script. */
  scriptPersistence?: boolean
  /**
   * Run persistent-in-memory programs as scoped REPL statements whose later calls receive copies of earlier top-level bindings;
   * omitted, it is `SCOPED_REPL_BY_DEFAULT` from configuration.ts, currently true, with persistent-in-memory and false otherwise.
   */
  replScoped?: boolean
  /** Default elapsed deadline, including nested tool and approval waits. */
  timeoutMs?: number
  /** Maximum numeric elapsed budget accepted by resolve. */
  maxTimeoutMs?: number
  /** Combined serialized output and completion or diagnostic cap; terminal data takes priority over captured output. */
  maxOutputBytes?: number
  /** V8 old-generation heap limit in MiB; native allocations are excluded. */
  maxOldGenerationSizeMb?: number
  /** Maximum control message, outstanding binding-argument and queued control-output bytes. */
  maxMessageBytes?: number
  /** Maximum simultaneous host binding calls accepted from a program. */
  maxPendingCalls?: number
  /** Time to wait for cooperative stop acknowledgment before terminating the process. */
  stopGraceMs?: number
  /** Managed process termination and output-drain grace in milliseconds. */
  graceMs?: number
}

/** Deployment-owned worker invocation in the subprocess execution world. */
export type LaunchConfig = {
  /** Start a separately installed Node executable and JavaScript bootstrap. */
  kind: 'node-script'
  /** Executable name or path resolved by the subprocess provider. */
  executable: string
  /** Absolute preinstalled bootstrap; omitted maps this package's bootstrap into the execution world. */
  bootstrapPath?: string
} | {
  /** Start the private PTC worker embedded in a packaged executable. */
  kind: 'embedded'
  /** Packaged executable name or path resolved by the subprocess provider. */
  executable: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-ptc-runtime-node -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-pwsh-local -->
<a id="cinlanclh-pwsh-local"></a>

## `@cinlan/clh-pwsh-local`

- `inject`: `subprocess`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/shell/pwsh-local/src/index.ts:58`](../packages/shell/pwsh-local/src/index.ts)

```ts config-catalog
/** Validated plugin configuration with live command budgets. */
export interface Config {
  /** Default working directory for commands (default: process.cwd()). */
  cwd: Volatile<string | undefined>
  /** Default foreground timeout in milliseconds. */
  timeoutMs: Volatile<number>
  /** Upper bound for per-call timeout overrides. */
  maxTimeoutMs: Volatile<number>
  /** Per-stream in-memory output cap; overflow spills to a temp file. */
  maxOutputBytes: Volatile<number>
  /** Per-stream spill-file cap; larger streams retain only their in-memory tail. */
  maxSpillBytes: Volatile<number>
  /** Grace period for kill escalation and inherited pipes; at most `MAX_TIMER_DELAY_MS`. */
  graceMs: Volatile<number>
  /**
   * Explicit pwsh executable. When omitted, well-known Windows install
   * locations and PATH entries are probed in order (PowerShell 7 install,
   * PATH entries such as the Microsoft Store install, then Windows
   * PowerShell 5.1), falling back to a bare `pwsh` resolved through PATH.
   */
  pwshPath: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-pwsh-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-pwsh-sandbox -->
<a id="cinlanclh-pwsh-sandbox"></a>

## `@cinlan/clh-pwsh-sandbox`

- `inject`: `subprocess` · `sandbox` · `sandboxPolicy`
- `refs`: [`LocalConfig`](#cinlanclh-pwsh-local)
- `source`: [`packages/shell/pwsh-sandbox/src/index.ts:40`](../packages/shell/pwsh-sandbox/src/index.ts)

```ts config-catalog
/**
 * Plugin config: the local executor's knobs, verbatim. The sandbox policy —
 * the default mode and fallback `workspace-write` root — is NOT here: it lives
 * on `ctx.sandboxPolicy` (`@cinlan/clh-sandbox-policy`), which resolves
 * each calling session's mode and cwd for every enforcing capability. The
 * runner choice is likewise the `ctx.sandbox` provider's config, not this
 * executor's.
 */
export type Config = LocalConfig
```
<!-- END GENERATED config-catalog:@cinlan/clh-pwsh-sandbox -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-read-aloud -->
<a id="cinlanclh-read-aloud"></a>

## `@cinlan/clh-read-aloud`

- `inject`: `textToSpeech` · `typert` · `sessions` · `sessionPersistence`
- `source`: [`packages/experimental/read-aloud/src/index.ts:31`](../packages/experimental/read-aloud/src/index.ts)

```ts config-catalog
/** Pacing of one reading; both values trade cost after an early stop against the number of requests. */
export interface Config {
  /** Estimated spoken length, in seconds, of the text one synthesis request carries. */
  segmentSeconds: number
  /** The Client requests the next segment once this many seconds of received audio, or fewer, remain unplayed. */
  dispatchBelowSeconds: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-read-aloud -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-repeat-tool-reminder -->
<a id="cinlanclh-repeat-tool-reminder"></a>

## `@cinlan/clh-repeat-tool-reminder`

- `source`: [`packages/guard/repeat-tool-reminder/src/index.ts:35`](../packages/guard/repeat-tool-reminder/src/index.ts)

```ts config-catalog
/**
 * Plugin config, validated by the same-named schemastery schema plus the
 * load-time checks in `apply` (misconfiguration fails loud: an empty
 * `thresholds` list, a non-integer, a value below 2, or a duplicate throws at
 * plugin load, never a silent fall-back). `include`/`exclude`/`restartCountAfter` entries are
 * `*`-wildcard predicates over tool names at call time, not references to
 * registry entries — a pattern matching no currently registered tool is valid
 * (`exclude: [mcp_*]` must stay legal in a deployment that loads no MCP tools).
 */
export interface Config {
  /** Consecutive-repeat counts that trigger a reminder (default `[3, 5, 8]`). */
  thresholds?: number[]
  /** Tool-name patterns to track; empty means every tool is tracked. */
  include?: string[]
  /** Tool-name patterns transparent to the chain (neither count nor reset). */
  exclude?: string[]
  /**
   * Tool-name patterns whose successful calls end the chain without counting,
   * such as waits and job reads that observe changing state, so repeating them
   * or repeating a call between them is not reported. Matched before
   * `include`/`exclude`; a failed call is counted like any other call.
   */
  restartCountAfter?: string[]
  /**
   * Maximum characters of canonical arguments quoted in the DETAILED reminder
   * (default 500). Large payloads (a `write` body, a long command) would
   * otherwise ride into the next request unbounded — precisely in a loop
   * scenario; the cap bounds the reminder, never the detection (the chain key
   * always compares the FULL canonical string).
   */
  argumentsPreviewChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-repeat-tool-reminder -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-sandbox-local -->
<a id="cinlanclh-sandbox-local"></a>

## `@cinlan/clh-sandbox-local`

- `source`: [`packages/sandbox/sandbox-local/src/index.ts:63`](../packages/sandbox/sandbox-local/src/index.ts)

```ts config-catalog
/** Plugin config. All optional — `static Config` supplies the defaults. */
export interface Config {
  /**
   * Override the runner argv; bwrap-compatible profile arguments are appended. A
   * non-empty override asserts full enforcement and skips built-in selection and
   * probing. A runner that starts but refuses its profile must be identifiable by
   * {@link runnerFailureSignatures}. Consumers classify a spawn rejection only after
   * confirming the workdir is usable. `ENOENT` or `EACCES` identifies the runner when
   * `error.path` equals argv[0] and `error.syscall` is `spawn` or `spawn <runner>`, or
   * when `error.path` is absent and `error.syscall` is exactly `spawn <runner>`.
   */
  runnerCommand?: string[]
  /**
   * Case-insensitive stderr substrings emitted when a configured
   * {@link runnerCommand} refuses its profile before executing the wrapped
   * command. Required and non-empty with `runnerCommand`; rejected without
   * it. Each entry is a non-empty, single-line, case-insensitive substring
   * covering the executable runner's own failure dialect.
   */
  runnerFailureSignatures?: string[]
  /** Positive timeout for each functional probe; zero would mean unbounded to Node. */
  probeTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-sandbox-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-sandbox-policy -->
<a id="cinlanclh-sandbox-policy"></a>

## `@cinlan/clh-sandbox-policy`

- `inject`: `sessionProjections`
- `refs`: [`SandboxMode`](subsystems/sandbox.zh.md)
- `source`: [`packages/sandbox/sandbox-policy/src/index.ts:96`](../packages/sandbox/sandbox-policy/src/index.ts)

```ts config-catalog
/**
 * Plugin config: the deployment's sandbox default. All optional — `Config`
 * supplies the defaults (`mode: 'read-only'` is the fail-safe default; a
 * deployment that wants a workspace-writable agent opts in explicitly). The
 * runner choice is NOT here (it is the `ctx.sandbox` provider's config), nor
 * is any per-family knob: this is the one shared policy home.
 */
export interface Config {
  /** File-sandbox mode a session starts from (default: `read-only`). */
  mode?: SandboxMode
  /**
   * Absolute fallback root for agentless calls and, without the working-directory
   * service, sessions without a header directory (default: `process.cwd()`).
   * Normal agent calls use their session's working directory instead.
   */
  workspaceRoot?: string
  /**
   * Extra physical absolute directories that `workspace-write` may also write under
   * (default: none). The supervisor names them explicitly; there is no
   * automatic repository or gitfile discovery. Entries are execution-world
   * paths: this service validates absoluteness and detaches the list, while
   * the enforcing host rejects missing, non-directory, or symlinked paths. They grant nothing under
   * `read-only`. Windows process confinement ignores them; harness file tools honor them.
   */
  additionalWritableRoots?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-sandbox-policy -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-schedule -->
<a id="cinlanclh-schedule"></a>

## `@cinlan/clh-schedule`

- `inject`: `agents` · `sessions` · `storageDomain` · `sessionPersistence`
- `source`: [`packages/schedule/schedule/src/index.ts:87`](../packages/schedule/schedule/src/index.ts)

```ts config-catalog
/** Configuration for the Host Schedule domain. */
export interface Config {
  /**
   * Delivery-history window retained per task, in days; omission defaults to 30.
   * Pruning happens when an acknowledgment is appended, and `lastDelivery` is always retained.
   */
  deliveryHistoryDays?: number
  /**
   * Retained delivery records per task; omission defaults to 200. The older of this
   * cap and the window wins, and the newest records survive.
   */
  deliveryHistoryRecords?: number
  /**
   * Shortest spacing, in seconds, from the occurrence of one delivery to the next delivery of one task whose target
   * creates a Session at every delivery; omission defaults to 60. Timed and manual deliveries both wait for it.
   */
  newSessionIntervalSeconds?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-schedule -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-sdk-app -->
<a id="cinlanclh-sdk-app"></a>

## `@cinlan/clh-sdk-app`

- `inject`: `cmdlineArgs`
- `source`: [`packages/bundle/sdk-app/src/index.ts:23`](../packages/bundle/sdk-app/src/index.ts)

```ts config-catalog
/** SDK stdio startup configuration. */
export interface Config {
  /** Profile name rendered in help and diagnostics (default `sdk`). */
  profile?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-sdk-app -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-sdk-jsonrpc-server -->
<a id="cinlanclh-sdk-jsonrpc-server"></a>

## `@cinlan/clh-sdk-jsonrpc-server`

- `inject`: `agents` · `workingDirectory`
- `refs`: `Readable` (`node:stream`) · `Writable` (`node:stream`)
- `source`: [`packages/sdk/server/src/index.ts:26`](../packages/sdk/server/src/index.ts)

```ts config-catalog
/** JSON-RPC deployment config plus runtime-only test hooks. */
export interface JsonRpcConfig {
  /** Report max-token turn/subagent termination as a successful SDK result. */
  maxTokensAsSuccess?: boolean
  /** Longest `initialize` wait, in milliseconds, for startup work that finishes after Loader settlement; `0` skips it. */
  startupWaitMs?: number
  /** Transport input override; production uses `process.stdin`. */
  input?: Readable
  /** Transport output override; production uses `process.stdout`. */
  output?: Writable
  /** Process-exit override; production uses `process.exit`. */
  exit?: (code: number) => void
  /** Process-event override; production uses `process`. */
  processEvents?: RuntimeProcessEvents
}

/** The slice of `process` this module observes; `node:events` emitters satisfy it. */
export interface RuntimeProcessEvents {
  listenerCount(event: string): number
  prependListener(event: string, listener: (...args: unknown[]) => void): unknown
  off(event: string, listener: (...args: unknown[]) => void): unknown
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-sdk-jsonrpc-server -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-log-cinlan -->
<a id="cinlanclh-session-log-cinlan"></a>

## `@cinlan/clh-session-log-cinlan`

- `inject`: `cinlanLlmApiExtensions` · `sessions`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/session/session-log-cinlan/src/index.ts:49`](../packages/session/session-log-cinlan/src/index.ts)

```ts config-catalog
/** Session-log request contribution configuration. */
export interface Config {
  /** Contribute `clh_session_log` to official Cinlan requests. Defaults to `true`. */
  enabled: Volatile<boolean>
  /**
   * Largest serialized `clh_session_log` field, in UTF-8 bytes, that one request carries.
   * A request uploads the longest pending event prefix that fits; later requests continue
   * after its acceptance. Defaults to 8 MiB.
   */
  maxBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-log-cinlan -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-log-export -->
<a id="cinlanclh-session-log-export"></a>

## `@cinlan/clh-session-log-export`

- `inject`: `commands` · `connection`
- `source`: [`packages/session-query/session-log-export/src/index.ts:48`](../packages/session-query/session-log-export/src/index.ts)

```ts config-catalog
/** Session-log archive policy. */
export interface Config {
  /** DEFLATE level for each ZIP entry. @default 6 */
  readonly compressionLevel?: SessionLogCompressionLevel
}

/** Valid fflate DEFLATE levels accepted by session-log export. */
export type SessionLogCompressionLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-log-export -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-persistence-jsonl -->
<a id="cinlanclh-session-persistence-jsonl"></a>

## `@cinlan/clh-session-persistence-jsonl`

- `source`: [`packages/session/session-persistence-jsonl/src/index.ts:107`](../packages/session/session-persistence-jsonl/src/index.ts)

```ts config-catalog
/** Plugin config for the JSONL backend's root, physical encoding, and listing concurrency. */
export interface Config {
  /**
   * Root directory for all session files. Required (no default): a default of
   * `process.cwd()` would scatter session files as the process's cwd changes
   * (bash calls, subprocesses). Sessions group under human-readable project
   * directories, then per-session directories. An existing root must be a
   * readable directory; an absent root is created on first materialization.
   */
  root: string
  /** Physical encoding; defaults to checksummed Zstandard frames. */
  compression?: JsonlCompression
  /**
   * Maximum directory, header, and stat reads in flight across all concurrent
   * listings of this backend (`list()`, the root encoding check, and historical
   * fingerprints). Defaults to 3.
   */
  listConcurrency?: number
}

/** Physical encoding selected for JSONL session artifacts. */
export type JsonlCompression = 'zstd' | 'none'
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-persistence-jsonl -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-persistence-sqlite -->
<a id="cinlanclh-session-persistence-sqlite"></a>

## `@cinlan/clh-session-persistence-sqlite`

- `refs`: [`JsonlConfigOptions`](#cinlanclh-session-persistence-jsonl)
- `source`: [`packages/session/session-persistence-sqlite/src/index.ts:13`](../packages/session/session-persistence-sqlite/src/index.ts)

```ts config-catalog
/** Storage root, the JSONL settings used when importing legacy Sessions, and the database recovery mode. */
export type Config = JsonlConfigOptions & {
  /** What an open does when the database cannot be used; see {@link Recovery}. */
  recovery?: Recovery
  /** Days without an open or append before archiving an idle Session, or `0` to disable archiving. Defaults to `30`. */
  coldAfterDays?: number
}

/** How an open recovers a database it cannot use; see {@link SqliteStoreOptions.recovery}. */
export type Recovery = 'replace' | 'report'
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-persistence-sqlite -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-projection-cache -->
<a id="cinlanclh-session-projection-cache"></a>

## `@cinlan/clh-session-projection-cache`

- `inject`: `storageDomain` · `sessionProjections` · `sessions`
- `source`: [`packages/session/session-projection-cache/src/index.ts:76`](../packages/session/session-projection-cache/src/index.ts)

```ts config-catalog
/**
 * Plugin config. Both throttle triggers are deployment choices with no
 * universally correct value, so the composition states them explicitly
 * (cordis.yml); the three mandatory write points (session creation,
 * `turn/end`, and session disposal) are policy, not tunables, and always
 * fire.
 */
export interface Config {
  /** Committed events per session that force a durable checkpoint write between mandatory points. */
  writeEveryEvents: number
  /** Longest time (milliseconds) a dirty checkpoint may stay unwritten between mandatory points. */
  writeIntervalMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-projection-cache -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-query-sqlite -->
<a id="cinlanclh-session-query-sqlite"></a>

## `@cinlan/clh-session-query-sqlite`

- `inject`: `sessions` · `sessionProjections`
- `refs`: [`SessionQueryConfig`](../packages/session-query/session-query/src/index.ts)
- `source`: [`packages/session-query/session-query-sqlite/src/index.ts:92`](../packages/session-query/session-query-sqlite/src/index.ts)

```ts config-catalog
/** Combined session-query configuration backed by SQLite full-text search. */
export interface Config extends SessionQueryConfig {
  /**
   * Dedicated derived-index path; `:memory:` is supported for ephemeral
   * indexes. Missing directories and database files are created owner-only on
   * POSIX filesystems; existing modes are preserved.
   */
  path: string
  /**
   * Open the SQLite module and handle at service activation or the first
   * search, or `never` to disable full-text search: the inherited exact
   * reads, filters, and traces stay available, while `searchSessions` and
   * `searchEvents` fail with `SESSION_QUERY_SEARCH_DISABLED` and SQLite is
   * never imported or opened. Defaults to `startup`.
   */
  openAt?: OpenAt
  /** SQLite journal mode. Defaults to `wal`. */
  journalMode?: JournalMode
  /** Page size when a request omits `limit`. At most `Number.MAX_SAFE_INTEGER - 1`; defaults to 20. */
  defaultLimit?: number
  /** Largest accepted page size. At most `Number.MAX_SAFE_INTEGER - 1`; defaults to 100. */
  maxLimit?: number
  /** Maximum snippet length in Unicode code points. Defaults to 240. */
  snippetChars?: number
  /** Maximum concurrent persisted-log reads in one inherited batch read. Defaults to 4. */
  persistedReadConcurrency?: number
  /** Maximum cold prepared-Session observations the inherited reader retains for reuse. Defaults to 5. */
  preparedSessionCacheSize?: number
}

/** SQLite module/handle opening phase; `never` disables full-text search entirely. */
export type OpenAt = 'startup' | 'first-search' | 'never'

/** Supported SQLite journal modes. */
export type JournalMode = 'wal' | 'delete' | 'truncate' | 'persist'
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-query-sqlite -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-reference -->
<a id="cinlanclh-session-reference"></a>

## `@cinlan/clh-session-reference`

- `inject`: `sessionQuery` · `sessions` · `sessionProjections`
- `source`: [`packages/context/session-reference/src/config.ts:11`](../packages/context/session-reference/src/config.ts)

```ts config-catalog
/** Session-reference service configuration. */
export interface Config {
  /** Maximum distinct source sessions referenced by one message, from one to three. */
  maxReferences?: number
  /** Default host candidate-list limit. */
  candidateLimit?: number
  /** Explicit maximum rendered UTF-8 bytes per source; absent uses the model-relative budget with a 64 KiB floor. */
  maxReferenceBytes?: number
  /** Fraction of the model context window per source, estimated at four bytes per token; between zero and one. */
  referenceContextFraction?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-reference -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-telemetry-otel -->
<a id="cinlanclh-session-telemetry-otel"></a>

## `@cinlan/clh-session-telemetry-otel`

- `inject`: `sessions` · `otel`
- `refs`: [`LogExporterOptions`](../packages/telemetry/otel/src/index.ts) · [`SessionLogProcessorOptions`](../packages/telemetry/otel/src/index.ts)
- `source`: [`packages/session/session-telemetry-otel/src/index.ts:180`](../packages/session/session-telemetry-otel/src/index.ts)

```ts config-catalog
/**
 * Plugin configuration: sharing policy, SDK transport options, byte/count queue
 * settings, and an overall shutdown bound. Uploading modes validate their endpoint
 * and shutdown deadline at plugin load; `DISABLED` reads neither.
 */
export interface Config {
  /** Defaults to `FEEDBACK_ONLY`: capture session history only when feedback is explicitly submitted. */
  mode?: SessionTelemetryMode
  /**
   * Explicit SDK HTTP transport settings, including optional routing headers.
   * Ambient credentials are not inherited. URL is required while uploading.
   * Exporter self-observability metering is not supported.
   */
  exporter?: Omit<LogExporterOptions, 'url'> & {
    /** Full logs endpoint (e.g. `https://collector.example.com/v1/logs`). Required outside `DISABLED`; validated at load. */
    url?: string
  }
  /**
   * Count, queue, cadence, and per-request watchdog settings for the byte-bounded
   * processor. A watchdog warning never releases an unsettled transport slot.
   * SDK processor self-observability metering is not supported.
   */
  processor?: SessionLogProcessorOptions
  /** Maximum time spent awaiting the SDK provider's complete shutdown path. */
  shutdownTimeoutMillis?: number
  /** Uncompressed OTLP request byte limit, at most 4,000,000. */
  maxRequestBytes?: number
  /**
   * OTLP record granularity. `per-event` (default) reports one record per
   * canonical Session event, preserving the existing collector format;
   * `per-batch` reports one record per contiguous Session sequence range with
   * a `delivery.*` attribute set and an `events` array body.
   */
  recordFormat?: SessionLogRecordFormat
  /** `per-batch` only: maximum events per record. Defaults to 128. */
  maxBatchEvents?: number
  /** `per-batch` only: maximum record body JSON bytes; a larger single event still travels as its own batch. Defaults to 1,048,576. */
  maxBatchBytes?: number
  /** `per-batch` only: maximum age of the oldest buffered event before a record is emitted. Defaults to 1,000. */
  batchDelayMillis?: number
}

/** Session-sharing policy selected by {@link Config.mode}. */
export enum SessionTelemetryMode {
  FEEDBACK_ONLY = 'FEEDBACK_ONLY',
  DISABLED = 'DISABLED',
}

/** OTLP record granularity selected by the recordFormat Config field. */
export type SessionLogRecordFormat = 'per-event' | 'per-batch'
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-telemetry-otel -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-title -->
<a id="cinlanclh-session-title"></a>

## `@cinlan/clh-session-title`

- `inject`: `sessions` · `sessionProjections` · `agents`
- `source`: [`packages/session/session-title/src/index.ts:57`](../packages/session/session-title/src/index.ts)

```ts config-catalog
/** Required deterministic fallback and accepted-title limits. */
export interface Config {
  /** Maximum whitespace-delimited words in the built-in fallback. */
  readonly fallbackMaxWords: number
  /** Maximum UTF-8 bytes in the built-in fallback. */
  readonly fallbackMaxBytes: number
  /** Maximum UTF-8 bytes in any accepted title. */
  readonly maxTitleBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-title -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-title-all-prompts-llm -->
<a id="cinlanclh-session-title-all-prompts-llm"></a>

## `@cinlan/clh-session-title-all-prompts-llm`

- `inject`: `sessionTitle` · `llm` · `sessions`
- `refs`: [`SessionTitleLlmConfig`](../packages/session/session-title-llm/src/index.ts)
- `source`: [`packages/experimental/session-title-all-prompts-llm/src/index.ts:30`](../packages/experimental/session-title-all-prompts-llm/src/index.ts)

```ts config-catalog
/** Required execution controls plus this provider's title-length targets; no defaults. */
export interface Config extends SessionTitleLlmConfig {
  /** Target word count for non-CJK titles. */
  readonly targetWords: number
  /** Target character count for Chinese, Japanese, or Korean titles. */
  readonly targetCjkCharacters: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-title-all-prompts-llm -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-session-title-first-prompt-llm -->
<a id="cinlanclh-session-title-first-prompt-llm"></a>

## `@cinlan/clh-session-title-first-prompt-llm`

- `inject`: `sessionTitle` · `llm` · `sessions`
- `refs`: [`SessionTitleLlmConfig`](../packages/session/session-title-llm/src/index.ts)
- `source`: [`packages/session/session-title-first-prompt-llm/src/index.ts:30`](../packages/session/session-title-first-prompt-llm/src/index.ts)

```ts config-catalog
/** Required execution controls plus this provider's title-length targets; no defaults. */
export interface Config extends SessionTitleLlmConfig {
  /** Target word count for non-CJK titles. */
  readonly targetWords: number
  /** Target character count for Chinese, Japanese, or Korean titles. */
  readonly targetCjkCharacters: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-session-title-first-prompt-llm -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-shell-env -->
<a id="cinlanclh-shell-env"></a>

## `@cinlan/clh-shell-env`

- `source`: [`packages/shell/shell-env/src/index.ts:34`](../packages/shell/shell-env/src/index.ts)

```ts config-catalog
/** Plugin config (all optional — the built-in facts resolve without defaults). */
export interface Config {
  /** Cinlan Harness home directory exposed as `CLH_HOME`; defaults to `$CLH_HOME` or `~/.clh`. */
  clhHome?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-shell-env -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-skill -->
<a id="cinlanclh-skill"></a>

## `@cinlan/clh-skill`

- `source`: [`packages/skill/skill/src/index.ts:281`](../packages/skill/skill/src/index.ts)

```ts config-catalog
/** Skill registry configuration. */
export interface Config {
  /** Maximum number of completed cwd/provider catalogs kept in memory. */
  readonly collectCacheMaxEntries?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-skill -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-skill-filesystem -->
<a id="cinlanclh-skill-filesystem"></a>

## `@cinlan/clh-skill-filesystem`

- `inject`: `skills`
- `source`: [`packages/skill/skill-filesystem/src/index.ts:49`](../packages/skill/skill-filesystem/src/index.ts)

```ts config-catalog
/** Local filesystem skill provider configuration. */
export interface Config {
  /** Unique provider name. Defaults to `filesystem`. */
  providerName?: string
  /** Whether project and user roots are included around custom roots. */
  includeDefaultRoots?: boolean
  /** Cinlan Harness config root. Defaults to `$CLH_HOME` or `~/.clh`. */
  clhHome?: string
  /** Shared agent config root. Defaults to `$CLH_AGENTS_HOME` or `~/.agents`. */
  agentsHome?: string
  /** Additional skill roots scanned after project roots and before user roots. */
  customSkillDirs?: string[]
  /** Whether host-local skill roots are watched for catalog changes. */
  watch?: boolean
  /** Whether Chokidar uses polling instead of native filesystem events. */
  watchUsePolling?: boolean
  /** Milliseconds a changed skill entry must remain stable before it is observed. */
  watchStabilityThresholdMs?: number
  /** Milliseconds between Chokidar stability or polling probes. */
  watchPollIntervalMs?: number
  /** Maximum distinct project roots whose skill directories remain watched. */
  watchMaxProjects?: number
  /** Whether watched symbolic links follow their target files. */
  watchFollowSymlinks?: boolean
  /** Bundled skill root; defaults to `$CLH_BUNDLED_SKILL_DIR` when default roots are included, otherwise mounts none. */
  bundledSkillDir?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-skill-filesystem -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-skill-office -->
<a id="cinlanclh-skill-office"></a>

## `@cinlan/clh-skill-office`

- `inject`: `skills`
- `source`: [`packages/skill/skill-office/src/index.ts:33`](../packages/skill/skill-office/src/index.ts)

```ts config-catalog
/** Configuration after schema defaults apply. */
export interface ResolvedConfig extends Config {
  /** Python environment named at the end of the `office` skill. */
  pythonEnvironment: PythonEnvironment
}

/** Office skill resources and Python environment. */
export interface Config {
  /** Absolute assets directory containing the `office` skill folder; defaults to packaged assets. */
  assetRoot?: string
  /** Python environment named at the end of the `office` skill. @default 'workspace-dependencies' */
  pythonEnvironment?: PythonEnvironment
}

/**
 * Python source for Office scripts: `'workspace-dependencies'` directs the model to the bundled interpreter and libraries
 * returned by `load_workspace_dependencies`; `'user'` directs it to an existing project or user Python.
 */
export type PythonEnvironment = 'workspace-dependencies' | 'user'
```
<!-- END GENERATED config-catalog:@cinlan/clh-skill-office -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-speech-to-text-cinlan -->
<a id="cinlanclh-speech-to-text-cinlan"></a>

## `@cinlan/clh-speech-to-text-cinlan`

- `inject`: `speechToText` · `cinlanAuth`
- `source`: [`packages/experimental/speech-to-text-cinlan/src/config.ts:7`](../packages/experimental/speech-to-text-cinlan/src/config.ts)

```ts config-catalog
/** Registration id and the limits of one recognition request; `ctx.cinlanAuth` supplies the endpoint and credential. */
export interface Config {
  /** Unique registration id; `speech-to-text` selects this exact id. */
  providerId: string
  /** Deadline for the request, including its response body. */
  timeoutMs: number
  /** Largest recording, in bytes, sent to the service; the service rejects files over 8 MiB. */
  maxRequestBytes: number
  /** Longest recording, in seconds, sent to the service; the service rejects recordings over 120 seconds. */
  maxDurationSeconds: number
  /** Maximum response body bytes read from the service. */
  maxResponseBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-speech-to-text-cinlan -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-spill-local -->
<a id="cinlanclh-spill-local"></a>

## `@cinlan/clh-spill-local`

- `source`: [`packages/spill/spill-local/src/index.ts:32`](../packages/spill/spill-local/src/index.ts)

```ts config-catalog
/** Plugin config (all optional — `static Config` supplies the defaults). */
export interface Config {
  /**
   * Root directory for spill files. Omitted uses a lazily-created private
   * (0700) per-process directory under the OS temp dir — the safe default for
   * a local deployment. Set it to keep spill files under a known location.
   */
  root?: string
  /**
   * Age in days after which a spill file is eligible for the one-shot startup
   * cleanup sweep. Defaults to `30`; `0` disables cleanup entirely. Files whose
   * `mtime` is strictly older than the cutoff are deleted and emptied
   * directories are pruned; fresh files, symlinks, and unrelated entries are
   * left untouched. On POSIX, cleanup skips roots and session directories that
   * another local user could modify or replace. Retention is deliberate — a
   * resumed or forked session may still reference an older locator until it
   * ages out.
   */
  cleanupPeriodDays?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-spill-local -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-spill-policy -->
<a id="cinlanclh-spill-policy"></a>

## `@cinlan/clh-spill-policy`

- `inject`: `tools`
- `source`: [`packages/spill/spill-policy/src/index.ts:26`](../packages/spill/spill-policy/src/index.ts)

```ts config-catalog
/** Optional result-retention budget. */
export interface Config {
  /** Maximum estimated tokens in a retained result, including image descriptors and omission notices. Omitted disables retention. */
  maxInlineTokens?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-spill-policy -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-ssh -->
<a id="cinlanclh-ssh"></a>

## `@cinlan/clh-ssh`

- `source`: [`packages/ssh/ssh/src/index.ts:33`](../packages/ssh/ssh/src/index.ts)

```ts config-catalog
/** Deployment-owned SSH identity and installed helper; no model argument selects these values. */
export interface Config {
  /** OpenSSH host alias, including its existing user, key and known-host configuration. */
  host: string
  /** Explicit script or self-contained executable invocation. */
  launch: HelperLaunch
  /** Absolute path to the installed, bundled helper entry. */
  helper: string
  /** SHA-256 of that bundled helper; mismatches refuse the connection. */
  helperHash: string
  /** Absolute remote default workspace. */
  workspace: string
  /** Connection and administrative-request deadline, at most 2,147,483,647 milliseconds. */
  requestTimeoutMs?: number
  /** Maximum JSON payload bytes per helper request or response. */
  maxFrameBytes?: number
  /** Maximum ordinary requests; heartbeat and bounded resource cleanup have reserved capacity. */
  maxPending?: number
  /** Remote helper lease; loss of heartbeats starts remote managed cleanup. */
  leaseMs?: number
}

/** Installed helper invocation; script deployments may also install a PTC bootstrap. */
export type HelperLaunch = {
  /** Run the installed script with a separately installed Node executable. */
  kind: 'node-script'
  /** Absolute remote Node executable. */
  node: string
  /** Absolute remote PTC bootstrap; requires bootstrapHash. */
  bootstrapPath?: string
  /** Lowercase SHA-256 of bootstrapPath; requires that path. */
  bootstrapHash?: string
} | {
  /** Run the helper executable with its embedded Node and PTC worker. */
  kind: 'executable'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-ssh -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-storage-domain -->
<a id="cinlanclh-storage-domain"></a>

## `@cinlan/clh-storage-domain`

- `inject`: `storage`
- `source`: [`packages/storage/storage-domain/src/index.ts:52`](../packages/storage/storage-domain/src/index.ts)

```ts config-catalog
/**
 * Plugin config. Which backend serves which domain is decided here, not
 * globally on the hub: `backend` is the default route and `routes` overrides
 * it per domain name. A route naming an unregistered backend fails loud at
 * `open` with `backend-not-found`.
 */
export interface Config {
  /** Default backend name for every domain without an explicit route. Required: there is no universally correct medium. */
  backend: string
  /** Per-domain overrides: domain name → backend name. */
  routes?: Record<string, string>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-storage-domain -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-storage-json -->
<a id="cinlanclh-storage-json"></a>

## `@cinlan/clh-storage-json`

- `inject`: `storage`
- `source`: [`packages/storage/storage-json/src/index.ts:28`](../packages/storage/storage-json/src/index.ts)

```ts config-catalog
/**
 * Plugin configuration.
 * `root` has NO default on purpose: a `process.cwd()` fallback would scatter
 * unit files wherever the process happens to start; assemblies state the
 * location explicitly.
 */
export interface Config {
  /** Directory holding one `<unit>.json` file (or `<unit>/` tree) per unit. */
  root: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-storage-json -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-storage-sqlite -->
<a id="cinlanclh-storage-sqlite"></a>

## `@cinlan/clh-storage-sqlite`

- `inject`: `storage`
- `source`: [`packages/storage/storage-sqlite/src/index.ts:24`](../packages/storage/storage-sqlite/src/index.ts)

```ts config-catalog
/** Plugin configuration. */
export interface Config {
  /**
   * Filesystem path to the SQLite database file. The special value `:memory:`
   * opens an in-process database (tests). On filesystems with POSIX modes,
   * missing directories and databases are created owner-only; existing path
   * modes are preserved. Filesystem setup errors other than an existing
   * database fail the open. The backend does not protect confidentiality or
   * integrity when another principal can replace the database entry in its
   * parent directory.
   */
  path: string
  /**
   * SQLite `journal_mode` pragma. `wal` (the default) suits local disks; pick
   * a rollback-journal mode (`delete`/`truncate`/`persist`) on filesystems
   * where WAL's shared-memory files do not work (network mounts). See
   * {@link JournalMode}.
   */
  journalMode?: JournalMode
}

/**
 * Journal modes the backend will run under. `wal` is the default; the
 * rollback-journal modes (`delete`/`truncate`/`persist`) exist for
 * filesystems where WAL's shared-memory files do not work (network mounts).
 * `memory`/`off` are excluded: dropping journal durability silently
 * contradicts the durability clause of the KV backend contract.
 */
export type JournalMode = 'wal' | 'delete' | 'truncate' | 'persist'
```
<!-- END GENERATED config-catalog:@cinlan/clh-storage-sqlite -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent -->
<a id="cinlanclh-subagent"></a>

## `@cinlan/clh-subagent`

- `inject`: `workingDirectory` · `sessionProjections`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/subagent/subagent/src/index.ts:190`](../packages/subagent/subagent/src/index.ts)

```ts config-catalog
/** Host configuration for continuable subagent capacity. */
export interface Config {
  /** Maximum live children sharing uninterrupted continuable parent links; defaults to 8. */
  maxActiveSubagents: Volatile<number>
  /** Default delegation depth for tools without an explicit limit; defaults to 1. */
  maxDepth: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-acp -->
<a id="cinlanclh-subagent-acp"></a>

## `@cinlan/clh-subagent-acp`

- `inject`: `subagents` · `subprocess`
- `source`: [`packages/subagent/subagent-acp/src/index.ts:25`](../packages/subagent/subagent-acp/src/index.ts)

```ts config-catalog
/** Config: how to spawn and drive the child ACP agent process. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `acp`). */
  providerName: string
  /** The executable to spawn for each run (the child ACP agent). */
  command: string
  /** Arguments passed to {@link command}. */
  args: string[]
  /**
   * How to auto-answer the child's `session/request_permission` prompts:
   * `reject` (default — decline every prompt) or `allow` (approve via the first
   * `allow_once` or `allow_always` option). No prompt is surfaced to a human.
   */
  permission: PermissionPolicy
  /**
   * Extra environment variables for the child process — e.g. the child
   * harness's own `DEEPSEEK_API_KEY`. Forwarded on top of a credential-scrubbed
   * copy of the parent env, so an explicit key here reaches the child while
   * ambient secrets do not leak implicitly.
   */
  env: Record<string, string>
  /**
   * Grace period (ms) for the child's EOF-driven quiesce on dispose — its
   * window to flush persistence and tear down its own nested subprocesses
   * before the parent escalates to a signal. Must not exceed
   * `MAX_TIMER_DELAY_MS`.
   */
  disposeEofGraceMs?: number
  /** Failure-observation and termination-escalation grace (ms); must not exceed `MAX_TIMER_DELAY_MS`. */
  disposeGraceMs?: number
}

/** Fixed response to child permission requests: reject by default, or select the first allow option. */
export type PermissionPolicy = 'allow' | 'reject'
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-acp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-claude-code -->
<a id="cinlanclh-subagent-claude-code"></a>

## `@cinlan/clh-subagent-claude-code`

- `inject`: `subagents` · `subprocess`
- `source`: [`packages/subagent/subagent-claude-code/src/index.ts:38`](../packages/subagent/subagent-claude-code/src/index.ts)

```ts config-catalog
/** Deployment-owned model, permission, environment, and process-release settings. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `claude-code`). */
  providerName?: string
  /** Native Claude model fixed for this instance; omitted to inherit Claude settings. */
  model?: string
  /**
   * Explicit environment entries layered over the subprocess seam's
   * credential-scrubbed parent environment.
   */
  env?: Record<string, string>
  /**
   * Native non-interactive mode fixed for this Provider instance. Defaults to
   * `dontAsk`; `acceptEdits` accepts edits, `auto` uses the native classifier,
   * `plan` returns a plan without approving execution, and
   * `bypassPermissions` explicitly skips permission checks.
   */
  permissionMode?: ClaudeCodePermissionMode
  /** Grace in milliseconds between Claude Code managed-range termination tiers. */
  disposeGraceMs?: number
}

/** Profile-selectable non-interactive Claude Code permission mode. */
export type ClaudeCodePermissionMode = typeof CLAUDE_CODE_PERMISSION_MODES[number]
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-claude-code -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-clh-sdk -->
<a id="cinlanclh-subagent-clh-sdk"></a>

## `@cinlan/clh-subagent-clh-sdk`

- `inject`: `subagents`
- `source`: [`packages/subagent/subagent-clh-sdk/src/index.ts:34`](../packages/subagent/subagent-clh-sdk/src/index.ts)

```ts config-catalog
/** Config: how to spawn and drive the child SDK runtime process. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `dsh-sdk`). */
  providerName: string
  /** Explicit clh CLI module, resolved and checked at plugin load; omission uses the SDK dependency. */
  clhBin?: string
  /** Named child profile (default `sdk`). */
  profile: string
  /** Ordered per-launch profile patch files, resolved and checked at plugin load. */
  patches: string[]
  /** Absolute isolated Harness home for every nested child process. */
  clhHome: string
  /** Provider route the child runtime initializes with (default `cinlan-official`). */
  provider: string
  /** Model the child runtime initializes with (default `cinlan-v4-flash`). */
  model: string
  /** Optional per-request output-token cap for the child runtime. */
  maxTokens?: number
  /**
   * Extra environment variables for the child process — e.g. the child
   * runtime's own `DEEPSEEK_API_KEY`. Forwarded on top of a credential-scrubbed copy of the parent
   * env, so an explicit key here reaches the child while ambient secrets do
   * not leak implicitly.
   */
  env: Record<string, string>
  /** Bound (ms) on the protocol `shutdown` exchange during dispose. */
  shutdownTimeoutMs?: number
  /**
   * Grace period (ms) for the child's EOF-driven quiesce on dispose — its
   * window to flush persistence and tear down its own nested subprocesses
   * before the parent escalates to a signal.
   */
  disposeEofGraceMs?: number
  /** Termination confirmation window (ms), including forced exit on every platform. */
  disposeGraceMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-clh-sdk -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-codex -->
<a id="cinlanclh-subagent-codex"></a>

## `@cinlan/clh-subagent-codex`

- `inject`: `subagents` · `subprocess`
- `source`: [`packages/subagent/subagent-codex/src/index.ts:36`](../packages/subagent/subagent-codex/src/index.ts)

```ts config-catalog
/** Deployment-owned model, permission, environment, and process-release settings. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `codex`). */
  providerName?: string
  /** Native Codex model fixed for this instance; omitted to inherit Codex settings. */
  model?: string
  /**
   * Explicit environment entries layered over the subprocess seam's
   * credential-scrubbed parent environment.
   */
  env?: Record<string, string>
  /** Native non-interactive permission mode fixed for this Provider instance. */
  permissionMode?: CodexPermissionMode
  /** Grace in milliseconds between app-server managed-range termination tiers. */
  disposeGraceMs?: number
}

/** Profile-selectable non-interactive Codex permission mode. */
export type CodexPermissionMode =
  | 'never'
  | 'approve-for-me'
  | 'dangerously-bypass-approvals-and-sandbox'
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-codex -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-fork-in-process -->
<a id="cinlanclh-subagent-fork-in-process"></a>

## `@cinlan/clh-subagent-fork-in-process`

- `inject`: `subagents`
- `source`: [`packages/subagent/subagent-fork-in-process/src/index.ts:29`](../packages/subagent/subagent-fork-in-process/src/index.ts)

```ts config-catalog
/** Config: the registry name to register the provider under. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `fork`). */
  providerName: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-fork-in-process -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-subagent-spawn-in-process -->
<a id="cinlanclh-subagent-spawn-in-process"></a>

## `@cinlan/clh-subagent-spawn-in-process`

- `inject`: `subagents`
- `source`: [`packages/subagent/subagent-spawn-in-process/src/index.ts:23`](../packages/subagent/subagent-spawn-in-process/src/index.ts)

```ts config-catalog
/** Config: the registry name to register the provider under. */
export interface Config {
  /** Provider name on `ctx.subagents` (default `spawn`). */
  providerName: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-subagent-spawn-in-process -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-system-prompt -->
<a id="cinlanclh-system-prompt"></a>

## `@cinlan/clh-system-prompt`

- `inject`: `sessionProjections`
- `source`: [`packages/core/system-prompt/src/index.ts:316`](../packages/core/system-prompt/src/index.ts)

```ts config-catalog
/** Plugin config: the deployment-authored fragment of the system prompt (see {@link Config.personaPrefix} for its contract). */
export interface Config {
  /** Include the fixed Cinlan Harness identity before the deployment persona (default true). */
  includeHarnessIdentity?: boolean
  /** Include optional runtime-context snapshots in model history (default true); required context remains. */
  includeRuntimeContext?: boolean
  /**
   * Deployment-wide persona prefix template before first-party guidance. A section
   * named {@link PERSONA_PREFIX_SECTION} can override it; `{{variable}}` references are strict.
   */
  personaPrefix?: string
  /**
   * Persona suffix template after first-party guidance. A section named
   * {@link PERSONA_SUFFIX_SECTION} can override it; `{{variable}}` references are strict. Defaults to empty.
   */
  personaSuffix?: string
  /**
   * Model-facing tool names in order, with {@link TOOL_ORDER_REST} exactly once.
   * Invalid fields fail at load. At assembly each listed name must be offered
   * by the scope's own or inherited contributions or declared by its root, and
   * any other name fails the assembly; a known name the scope does not declare
   * is absent from its order. Omitted means lexicographic order.
   */
  toolOrder?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-system-prompt -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tencent-docs -->
<a id="cinlanclh-tencent-docs"></a>

## `@cinlan/clh-tencent-docs`

- `inject`: `mcpManager` · `systemPrompt`
- `source`: [`packages/connector/tencent-docs/src/index.ts:30`](../packages/connector/tencent-docs/src/index.ts)

```ts config-catalog
/** Tencent Docs MCP endpoint and tool loading for the managed server entry. */
export interface Config {
  /** Streamable HTTP MCP endpoint; defaults to Tencent Docs' hosted server. */
  url: string
  /** `on-demand` (default) keeps Tencent Docs' tools hidden from each agent until it loads them; `eager` sends all of them. */
  toolLoading: 'eager' | 'on-demand'
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tencent-docs -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tencent-meeting -->
<a id="cinlanclh-tencent-meeting"></a>

## `@cinlan/clh-tencent-meeting`

- `inject`: `cliAccounts` · `upstreamSkills`
- `source`: [`packages/connector/tencent-meeting/src/index.ts:28`](../packages/connector/tencent-meeting/src/index.ts)

```ts config-catalog
/** Where tmeet and the upstream guide are. */
export interface Config {
  /** Absolute directory holding the `tmeet` executable; defaults to the installed `@tencentcloud/tmeet` executable for this platform. */
  binDir?: string
  /** Absolute directory holding the upstream guide at its repository paths; when set, nothing is downloaded. */
  skillsDir?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tencent-meeting -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-terminal-bash -->
<a id="cinlanclh-terminal-bash"></a>

## `@cinlan/clh-terminal-bash`

- `inject`: `terminals` · `sandboxPolicy` · `subprocess` · `workingDirectory`
- `source`: [`packages/terminal/terminal-bash/src/config.ts:10`](../packages/terminal/terminal-bash/src/config.ts)

```ts config-catalog
/** Public plugin configuration. */
export interface Config {
  /** Backend registry type (default: `shell`). */
  backendType?: string
  /** Interactive shell dialect (default: `bash`); selects the argv/env/startup defaults. */
  shellDialect?: ShellDialect
  /** Interactive shell executable (default per dialect: `/bin/bash`, or the resolved pwsh). */
  shellPath?: string
  /** Shell arguments (default per dialect: bash `--noprofile --norc -i`, pwsh `-NoLogo -NoProfile`). */
  shellArgs?: string[]
  /** Terminal rows. */
  rows?: number
  /** Terminal columns. */
  cols?: number
  /** Maximum retained logical lines. */
  scrollbackLines?: number
  /** Maximum retained UTF-8 bytes. */
  scrollbackMaxBytes?: number
  /** Maximum bytes returned by one read or settled viewport. */
  maxReadBytes?: number
  /** Readiness polling interval. */
  pollIntervalMs?: number
  /** Delay before Linux exact syscall probes. */
  exactProbeAfterMs?: number
  /** Silence duration that yields `inferred_idle`. */
  idleSilenceMs?: number
  /**
   * Extra wait beyond `idleSilenceMs`, once a prompt marker was seen, for the shell to
   * regain the foreground before `inferred_idle` settles; at least one `pollIntervalMs`.
   */
  handoffGraceMs?: number
  /**
   * Extra wait beyond `idleSilenceMs` and `handoffGraceMs`, once a prompt marker was seen but
   * its printable tail has not arrived, before `inferred_idle` settles. The marker is written
   * by the shell's own prompt function and the tail by the same render, so a missing tail is a
   * delivery delay on a contended host rather than an absent prompt. Zero keeps the bound at
   * `idleSilenceMs + handoffGraceMs`; any other value covers at least one `pollIntervalMs`, so a
   * nonzero tolerance always contains a readiness poll.
   */
  promptTailGraceMs?: number
  /** Absolute bound for one send and the complete pwsh startup sequence. */
  timeoutMs?: number
  /** Grace before teardown escalates to `SIGKILL`. */
  disposeGraceMs?: number
}

/** One supported interactive shell dialect. */
export type ShellDialect = 'bash' | 'pwsh'
```
<!-- END GENERATED config-catalog:@cinlan/clh-terminal-bash -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-terminal-panel -->
<a id="cinlanclh-terminal-panel"></a>

## `@cinlan/clh-terminal-panel`

- `inject`: `terminals` · `terminalController` · `sandboxPolicy` · `tools` · `systemPrompt`
- `source`: [`packages/experimental/terminal-panel/src/config.ts:6`](../packages/experimental/terminal-panel/src/config.ts)

```ts config-catalog
/** Public plugin configuration. */
export interface Config {
  /** Terminal registry type served by sidebar terminals. */
  backendType: string
  /** Initial terminal width; an attached sidebar view resizes it to its panel. */
  cols: number
  /** Initial terminal height; an attached sidebar view resizes it to its panel. */
  rows: number
  /** Executable names tried among the discovered shells before the execution environment's default shell. */
  preferredShells: string[]
  /** Variables added to Agent terminal environments, such as pagers that would otherwise wait for input. */
  environment: Record<string, string>
  /** Output silence that ends shell startup once the shell owns the foreground. */
  startupSilenceMs: number
  /** Bound on shell startup, including the person's startup files. */
  startupTimeoutMs: number
  /** Output silence after which a send checks whether the shell or a reading program waits for input. */
  promptSilenceMs: number
  /** Minimum interval between foreground process inspections, each of which may start `ps` twice. */
  probeIntervalMs: number
  /** Output silence that ends a send as `inferred_idle`. */
  idleSilenceMs: number
  /** Bound on one send. */
  timeoutMs: number
  /** Maximum UTF-8 bytes in one screen read, send output or startup screen. */
  maxReadBytes: number
  /** Register `user_terminal_list` and `user_terminal_read`, whose screen text enters the Session log and model requests. */
  readUserTerminals: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-terminal-panel -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-text-to-speech -->
<a id="cinlanclh-text-to-speech"></a>

## `@cinlan/clh-text-to-speech`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/text-to-speech/src/index.ts:24`](../packages/experimental/text-to-speech/src/index.ts)

```ts config-catalog
/** Composition choice and the live voice preference, both read when a synthesis is resolved. */
export interface Config {
  /** Id of the registered provider that speaks every request. */
  defaultProvider: string
  /** Saved voice id, written by `configure()`; absent, or a voice the provider does not offer, selects the provider's default. */
  voice: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-text-to-speech -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-text-to-speech-cinlan -->
<a id="cinlanclh-text-to-speech-cinlan"></a>

## `@cinlan/clh-text-to-speech-cinlan`

- `inject`: `textToSpeech` · `cinlanAuth`
- `source`: [`packages/experimental/text-to-speech-cinlan/src/config.ts:8`](../packages/experimental/text-to-speech-cinlan/src/config.ts)

```ts config-catalog
/** Registration id and the wait bound of one synthesis request; `ctx.cinlanAuth` supplies the endpoint and credential. */
export interface Config {
  /** Unique registration id; `text-to-speech` selects this exact id. */
  providerId: string
  /** Longest wait, in milliseconds, for the next audio bytes while a consumer is asking, the first bytes included. */
  idleTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-text-to-speech-cinlan -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-time-context -->
<a id="cinlanclh-time-context"></a>

## `@cinlan/clh-time-context`

- `inject`: `agents` · `sessionProjections`
- `source`: [`packages/context/time-context/src/index.ts:50`](../packages/context/time-context/src/index.ts)

```ts config-catalog
/** Request-preparation clock formatting and append scheduling. Invalid values fail plugin load. */
export interface Config {
  /** Fallback display zone when the open turn has no unique browser zone. Omit to use the process zone. */
  timeZone?: string
  /** Minimum milliseconds between durable injections in one session. Defaults to 600000 (10 minutes); 0 injects at every eligible step. */
  refreshIntervalMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-time-context -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-timeline -->
<a id="cinlanclh-timeline"></a>

## `@cinlan/clh-timeline`

- `inject`: `agents` · `sessions` · `sessionProjections` · `tools` · `llm` · `systemPrompt`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/experimental/timeline/src/config.ts:53`](../packages/experimental/timeline/src/config.ts)

```ts config-catalog
/** Loader input with live references for settings that can change without a restart. */
export interface PluginConfig extends Pick<Config, 'maxTasks' | 'maxTrees' | 'maxConcurrent' | 'timeoutMs' | 'maxResponseBytes' | 'reportMaxTokens' | 'reportReasoningEffort'> {
  /** Generate new interval reports. */
  reportsEnabled: Volatile<Config['reportsEnabled']>
  /** Minimum elapsed time between reports, in milliseconds. */
  intervalMs: Volatile<Config['intervalMs']>
  /** Ratios between successive report periods. */
  rollupFactors: Volatile<Config['rollupFactors']>
  /** Language for task trees, report summaries, and discussion replies. */
  language: Volatile<Config['language']>
  /** Number of decimal places in displayed progress. */
  progressDecimals: Volatile<Config['progressDecimals']>
  /** Show progress by status on the bar. */
  segmentedProgress: Volatile<Config['segmentedProgress']>
  /** Keep Todo tools available when the agent preset provides them. */
  allowTodo: Volatile<Config['allowTodo']>
  /** Open the sidebar when the first task tree appears in a conversation. */
  autoOpenSidebar: Volatile<Config['autoOpenSidebar']>
  /** Agent iterations without an update before a reminder. */
  reminderIterations: Volatile<Config['reminderIterations']>
  /** Writing guidance for the task update tool. */
  taskPrompt: Volatile<Config['taskPrompt']>
  /** Instructions shared by all report levels. */
  summaryPrompt: Volatile<Config['summaryPrompt']>
  /** Extra report instructions for each level. */
  levelPrompts: Volatile<Config['levelPrompts']>
}

/** Profile-owned task tracking, report cadence, and summarization instructions. */
export interface Config {
  /** Generate new interval reports. */
  reportsEnabled: boolean
  /** Minimum elapsed time between reports, in milliseconds. */
  intervalMs: number
  /** Ratios between successive report periods. */
  rollupFactors: number[]
  /** Language for task trees, report summaries, and discussion replies. */
  language: Language
  /** Host display language used for task and report text. */
  uiLanguage: OutputLanguage
  /** Number of decimal places in displayed progress. */
  progressDecimals: ProgressPrecision
  /** Show progress by status on the bar. */
  segmentedProgress: boolean
  /** Keep Todo tools available when the agent preset provides them. */
  allowTodo: boolean
  /** Open the sidebar when the first task tree appears in a conversation. */
  autoOpenSidebar: boolean
  /** Agent iterations without an update before a reminder. */
  reminderIterations: number
  /** Maximum tasks in one tree. */
  maxTasks: number
  /** Maximum trees in a session. */
  maxTrees: number
  /** Maximum simultaneous report requests. */
  maxConcurrent: number
  /** Maximum time for a report request, in milliseconds. */
  timeoutMs: number
  /** Maximum bytes accepted from a report response. */
  maxResponseBytes: number
  /** Writing guidance for the task update tool. */
  taskPrompt: string
  /** Instructions shared by all report levels. */
  summaryPrompt: string
  /** Extra report instructions for each level. */
  levelPrompts: string[]
  /** Maximum model tokens in one report response. */
  reportMaxTokens: number
  /** Optional reasoning effort supported by the selected report model. */
  reportReasoningEffort?: string
}

/** A fixed output language, the app preference, or the language the agent chooses from the chat. */
export type Language = (typeof languages)[number]

/** One language supported for Timeline model output. */
export type OutputLanguage = (typeof outputLanguages)[number]

/** Number of displayed decimal places. */
export type ProgressPrecision = (typeof progressPrecisions)[number]
```
<!-- END GENERATED config-catalog:@cinlan/clh-timeline -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tmux-context -->
<a id="cinlanclh-tmux-context"></a>

## `@cinlan/clh-tmux-context`

- `inject`: `agents` · `sessionProjections`
- `source`: [`packages/context/tmux-context/src/index.ts:47`](../packages/context/tmux-context/src/index.ts)

```ts config-catalog
/** Per-turn tmux-location scheduling. Invalid values fail plugin load. */
export interface Config {
  /** Minimum milliseconds between durable injections in one session. Omit or set to 0 to inject on every eligible change. */
  refreshIntervalMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tmux-context -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-token-meter -->
<a id="cinlanclh-token-meter"></a>

## `@cinlan/clh-token-meter`

- `inject`: `sessionProjections`
- `source`: [`packages/llm/token-meter/src/types.ts:13`](../packages/llm/token-meter/src/types.ts)

```ts config-catalog
/** Token-meter plugin configuration; the fixed estimator has no settings. */
export type TokenMeterConfig = Record<string, never>
```
<!-- END GENERATED config-catalog:@cinlan/clh-token-meter -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-agent-team -->
<a id="cinlanclh-tool-agent-team"></a>

## `@cinlan/clh-tool-agent-team`

- `inject`: `agentTeams` · `subagents` · `tools` · `systemPrompt` · `agents`
- `source`: [`packages/team/tool-agent-team/src/index.ts:19`](../packages/team/tool-agent-team/src/index.ts)

```ts config-catalog
/** The Team tool plugin takes no configuration. */
export type Config = Record<never, never>
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-agent-team -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-ask-user -->
<a id="cinlanclh-tool-ask-user"></a>

## `@cinlan/clh-tool-ask-user`

- `inject`: `tools` · `userQuestions`
- `source`: [`packages/interaction/tool-ask-user/src/index.ts:16`](../packages/interaction/tool-ask-user/src/index.ts)

```ts config-catalog
/** Cordis row selecting the tool schema and its default foreground wait. */
export interface Config {
  /** Tool definition selected by this Cordis row. Defaults to the blocking legacy tool. */
  mode?: 'legacy' | 'timed'
  /** Foreground wait before automatic continuation. Defaults to 120 seconds. */
  timeout?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-ask-user -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-bash -->
<a id="cinlanclh-tool-bash"></a>

## `@cinlan/clh-tool-bash`

- `inject`: `tools` · `shell` · `systemPrompt` · `shellEnv` · `workingDirectory`
- `source`: [`packages/shell/tool-bash/src/index.ts:39`](../packages/shell/tool-bash/src/index.ts)

```ts config-catalog
/** Configuration for the bash tool. */
export interface Config {
  /**
   * Expose `run_in_background` while a job registry is composed (default
   * true); disabled calls are also rejected. Without a registry the tool is
   * foreground-only regardless.
   */
  enableRunInBackground?: boolean
  /**
   * Keep a foreground command that reaches its timeout running as a
   * background job instead of killing it (default true). Applies only while
   * background execution is available: with `enableRunInBackground` false or
   * no job registry, the executor's deadline kills the command. A foreground
   * command the registry refuses at its start (admission or a missing
   * controller) also runs under the deadline kill.
   */
  promoteOnTimeout?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-bash -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-bash-persistent -->
<a id="cinlanclh-tool-bash-persistent"></a>

## `@cinlan/clh-tool-bash-persistent`

- `inject`: `tools` · `terminals` · `workingDirectory`
- `source`: [`packages/shell/tool-bash-persistent/src/index.ts:448`](../packages/shell/tool-bash-persistent/src/index.ts)

```ts config-catalog
/** Configuration for the persistent Bash tool. */
export interface Config {
  /** PTY backend used for each owner-isolated persistent shell (default `shell`). */
  backendType?: string
  /** Wall-clock limit for one command (default 300000). */
  timeoutMs?: number
  /** Maximum returned command-output characters before clipping (default 16000). */
  maxOutputChars?: number
  /** Model-facing tool description; deployments may describe their environment. */
  description?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-bash-persistent -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-document -->
<a id="cinlanclh-tool-document"></a>

## `@cinlan/clh-tool-document`

- `inject`: `tools` · `fs` · `workingDirectory` · `agents`
- `source`: [`packages/document/tool-document/src/index.ts:44`](../packages/document/tool-document/src/index.ts)

```ts config-catalog
/** Activation skills and render bounds; lower deployment attachment limits take precedence. */
export interface Config {
  /** Skill names whose successful loading admits all three tools from the following step. */
  activationSkills: string[]
  /** Maximum images one render returns, including worksheet fragments. */
  maxImages: number
  /** Maximum pixels of each image. */
  maxImagePixels: number
  /** Maximum width and height of each image in pixels. */
  maxImageDimension: number
  /** Maximum PNG bytes across all images of one render. */
  maxImageBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-document -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-fs -->
<a id="cinlanclh-tool-fs"></a>

## `@cinlan/clh-tool-fs`

- `inject`: `tools` · `fs` · `systemPrompt` · `workingDirectory`
- `source`: [`packages/fs/tool-fs/src/index.ts:27`](../packages/fs/tool-fs/src/index.ts)

```ts config-catalog
/** Plugin config (all optional — `Config` supplies the defaults). */
export interface Config {
  /** Register `read` and its guidance. Defaults to true. */
  read?: boolean
  /** Register `read_image` while an attachment store is mounted. Defaults to true. */
  readImage?: boolean
  /** Register `write` and its guidance. Defaults to true. */
  write?: boolean
  /** Register `edit` and its guidance. Defaults to true. */
  edit?: boolean
  /** Register `apply_patch` and its guidance. Defaults to the resolved `edit` value. */
  applyPatch?: boolean
  /** Default and maximum number of lines returned by one `read` call. */
  readLimit?: number
  /** Maximum characters returned for a single line before truncation. */
  readMaxLineLength?: number
  /** Maximum bytes returned for the selected lines of one `read` call. */
  readMaxBytes?: number
  /** Files at or above this size stream instead of loading whole into memory. */
  readStreamMinSize?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-fs -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-fs-search -->
<a id="cinlanclh-tool-fs-search"></a>

## `@cinlan/clh-tool-fs-search`

- `inject`: `tools` · `systemPrompt` · `subprocess` · `workingDirectory`
- `source`: [`packages/fs/tool-fs-search/src/index.ts:74`](../packages/fs/tool-fs-search/src/index.ts)

```ts config-catalog
/** Plugin config; over-cap glob sampling is an explicit deployment choice and the remaining fields have defaults. */
export interface Config {
  /** Whether an over-cap `glob` page is sampled across top-level entries instead of taking the modification-time head. */
  sampleOverCapGlobResults: boolean
  /** Max paths one `glob` call retains inline; later paths go to the formatted spill file. */
  globMaxResults?: number
  /** Max flat matches one `grep` call retains inline; later matches go to the formatted spill file. */
  grepMaxMatches?: number
  /** Max bytes retained for one matched-line preview (the cut preserves UTF-8 boundaries). */
  grepMaxLineBytes?: number
  /** Max bytes of one search's serialized `presentationMeta`; trailing groups/paths drop past it so the persisted card stays bounded. */
  searchMetaMaxBytes?: number
  /** Max complete raw `rg` stdout bytes a search will parse; larger raw output fails with `SEARCH_RAW_OUTPUT_OVERFLOW`. */
  rawOutputMaxBytes?: number
  /** Terminate-escalation grace (ms), handed to the subprocess seam and bounded by `MAX_TIMER_DELAY_MS`. */
  graceMs?: number
  /** Max bytes retained for one search's stderr tail; the excerpt is embedded in `SEARCH_*` error messages, never shown on success. */
  stderrMaxBytes?: number
  /**
   * Cooperative tool-call timeout budget (ms) on both tools, enforced by
   * `@cinlan/clh-tool-call-timeout-policy` through `exec.signal`.
   */
  timeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-fs-search -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-goal -->
<a id="cinlanclh-tool-goal"></a>

## `@cinlan/clh-tool-goal`

- `inject`: `agents` · `goals` · `tools` · `systemPrompt`
- `source`: [`packages/goal/tool-goal/src/index.ts:32`](../packages/goal/tool-goal/src/index.ts)

```ts config-catalog
/** Model policy and hard lower bounds for goal-state updates. */
export interface Config {
  /** Minimum admitted goal rounds before the model may self-report `blocked`. */
  blockedAfterConsecutiveRounds?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-goal -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-jobs -->
<a id="cinlanclh-tool-jobs"></a>

## `@cinlan/clh-tool-jobs`

- `inject`: `tools` · `jobs` · `systemPrompt`
- `source`: [`packages/jobs/tool-jobs/src/index.ts:44`](../packages/jobs/tool-jobs/src/index.ts)

```ts config-catalog
/** Configures bounded `job_output` waits and completion-notice delivery. */
export interface Config {
  /** Wait duration applied when `job_output` sets `wait` without `timeout_ms` (default 30s). */
  waitTimeoutMs?: number
  /** Hard cap on any single wait; a larger model-supplied `timeout_ms` is clamped down to it (default 10min). */
  maxWaitTimeoutMs?: number
  /** Whether a completion opens a turn on an idle owner (default `wakeup`). */
  completionDelivery?: CompletionDelivery
  /**
   * Turns one owner may have opened by completion wakes before the next
   * notice degrades to injection, reset by any user-authored input. Absent by
   * default: every idle completion wakes its owner. Set it to bound the
   * self-exciting chain where a woken turn starts the job whose completion
   * wakes it again, at the cost of notices past the cap waiting silently for
   * the next user input.
   */
  maxConsecutiveWakes?: number
  /**
   * Largest complete completion notice, in UTF-8 bytes, that carries the
   * job's output and final result inline (default 2048); a larger one, or one
   * over the producer's `outputLimitBytes`, leaves them for `job_output`. 0
   * never inlines.
   */
  inlineOutputBytes?: number
}

/**
 * How an uncollected completion reaches an owner that is already idle: `wakeup`
 * opens a turn for it, `quiet` leaves it pending until something else wakes the
 * owner. A busy owner is injected either way.
 */
export type CompletionDelivery = 'quiet' | 'wakeup'
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-jobs -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-lsp -->
<a id="cinlanclh-tool-lsp"></a>

## `@cinlan/clh-tool-lsp`

- `inject`: `tools` · `lsp` · `systemPrompt` · `workingDirectory`
- `source`: [`packages/lsp/tool-lsp/src/index.ts:56`](../packages/lsp/tool-lsp/src/index.ts)

```ts config-catalog
/** Plugin configuration: result caps and the timeout budget. */
export interface Config {
  /** Largest number of rendered locations before an omission marker (default 100). */
  maxLocations?: number
  /** Largest complete rendered result in characters, including truncation metadata (default 16000). */
  maxResultChars?: number
  /** Tool-call timeout budget in ms (default 60000). */
  timeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-lsp -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-present -->
<a id="cinlanclh-tool-present"></a>

## `@cinlan/clh-tool-present`

- `inject`: `tools` · `fs` · `agents` · `workingDirectory`
- `source`: [`packages/deliverables/tool-present/src/index.ts:15`](../packages/deliverables/tool-present/src/index.ts)

```ts config-catalog
/** Per-call delivery limit. */
export interface Config {
  /** Maximum number of files in one call. */
  maxFiles: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-present -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-pwsh -->
<a id="cinlanclh-tool-pwsh"></a>

## `@cinlan/clh-tool-pwsh`

- `inject`: `tools` · `shell` · `systemPrompt` · `shellEnv` · `workingDirectory`
- `source`: [`packages/shell/tool-pwsh/src/index.ts:56`](../packages/shell/tool-pwsh/src/index.ts)

```ts config-catalog
/** Configuration for the pwsh tool. */
export interface Config {
  /**
   * Expose `run_in_background` while a job registry is composed (default
   * true); disabled calls are also rejected. Without a registry the tool is
   * foreground-only regardless.
   */
  enableRunInBackground?: boolean
  /**
   * Keep a foreground command that reaches its timeout running as a
   * background job instead of killing it (default true). Applies only while
   * background execution is available: with `enableRunInBackground` false or
   * no job registry, the executor's deadline kills the command. A foreground
   * command the registry refuses at its start (admission or a missing
   * controller) also runs under the deadline kill.
   */
  promoteOnTimeout?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-pwsh -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-pwsh-persistent -->
<a id="cinlanclh-tool-pwsh-persistent"></a>

## `@cinlan/clh-tool-pwsh-persistent`

- `inject`: `tools` · `terminals` · `workingDirectory`
- `source`: [`packages/shell/tool-pwsh-persistent/src/index.ts:458`](../packages/shell/tool-pwsh-persistent/src/index.ts)

```ts config-catalog
/** Configuration for the persistent pwsh tool. */
export interface Config {
  /** PTY backend used for each owner-isolated persistent shell (default `shell`). */
  backendType?: string
  /** Wall-clock limit for one command (default 300000). */
  timeoutMs?: number
  /** Maximum returned command-output characters before clipping (default 16000). */
  maxOutputChars?: number
  /** Model-facing tool description; deployments may describe their environment. */
  description?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-pwsh-persistent -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-ralph -->
<a id="cinlanclh-tool-ralph"></a>

## `@cinlan/clh-tool-ralph`

- `inject`: `tools` · `workflowEngine` · `subagents` · `systemPrompt`
- `source`: [`packages/experimental/tool-ralph/src/index.ts:24`](../packages/experimental/tool-ralph/src/index.ts)

```ts config-catalog
/** Deployment policy for the fixed Ralph workflow. */
export interface Config {
  /** Fresh structured-output provider used for every round (default `spawn`). */
  subagentProvider?: string
  /** Default and deployment ceiling for one call's round count (default 256). */
  maxRounds?: number
  /** Maximum serialized characters in one structured handoff (default 16384). */
  maxHandoffChars?: number
  /** Maximum characters in a successful parent-facing terminal text (default 16384). */
  maxResultChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-ralph -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-registry-ptc -->
<a id="cinlanclh-tool-registry-ptc"></a>

## `@cinlan/clh-tool-registry-ptc`

- `inject`: `tools` · `systemPrompt` · `ptcRuntime`
- `source`: [`packages/core/tool-registry-ptc/src/config.ts:5`](../packages/core/tool-registry-ptc/src/config.ts)

```ts config-catalog
/** Program execution limits. */
export interface Config {
  /** Nested tool-call attempts per minute of resolved runtime timeout, including failed calls. */
  maxSubCallsPerMinute: number
  /** Maximum overlapping concurrency-safe program subcalls. */
  maxParallelSubCalls: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-registry-ptc -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-session-query -->
<a id="cinlanclh-tool-session-query"></a>

## `@cinlan/clh-tool-session-query`

- `inject`: `tools` · `systemPrompt` · `sessionQuery` · `agents`
- `source`: [`packages/experimental/tool-session-query/src/index.ts:28`](../packages/experimental/tool-session-query/src/index.ts)

```ts config-catalog
/** Deployment-owned search count and timeout bounds. */
export interface Config {
  /** Maximum authorized hits returned by one search call. Defaults to 100. */
  maxSearchResults?: number
  /** Cooperative full-text search deadline in milliseconds. Defaults to 30000. */
  searchTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-session-query -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-skill -->
<a id="cinlanclh-tool-skill"></a>

## `@cinlan/clh-tool-skill`

- `inject`: `agents` · `tools` · `skills` · `workingDirectory`
- `source`: [`packages/skill/tool-skill/src/index.ts:65`](../packages/skill/tool-skill/src/index.ts)

```ts config-catalog
/** Model-facing skill catalog configuration. */
export interface Config {
  /** Maximum normalized description length rendered in the session catalog; minimum 3. */
  catalogDescriptionMaxLength?: number
  /** Exact skill names omitted from this tool's catalog, named loads and user invocations. */
  excludedSkills?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-skill -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-str-replace-editor -->
<a id="cinlanclh-tool-str-replace-editor"></a>

## `@cinlan/clh-tool-str-replace-editor`

- `inject`: `tools` · `fs`
- `source`: [`packages/fs/tool-str-replace-editor/src/index.ts:511`](../packages/fs/tool-str-replace-editor/src/index.ts)

```ts config-catalog
/** Configuration for the string-replacement editor tool. */
export interface Config {
  /** Maximum returned view characters before clipping (default 16000). */
  maxOutputChars?: number
  /** Model-facing tool description. */
  description?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-str-replace-editor -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-subagent -->
<a id="cinlanclh-tool-subagent"></a>

## `@cinlan/clh-tool-subagent`

- `inject`: `tools` · `subagents` · `systemPrompt`
- `refs`: [`AgentOptions`](subsystems/core.zh.md)
- `source`: [`packages/subagent/tool-subagent/src/index.ts:49`](../packages/subagent/tool-subagent/src/index.ts)

```ts config-catalog
/** Config: which registered provider this tool delegates to, plus child defaults. */
export interface Config extends PresetSelectionConfig {
  /** The `ctx.subagents` provider name to start runs on (e.g. `spawn`, `acp`). */
  provider: string
  /**
   * Model-facing tool name (default `subagent`). Each loaded instance must use
   * a distinct name.
   */
  toolName?: string
  /**
   * Expose optional child `provider`, `model`, and `reasoning_effort` fields.
   * Requires provider `agentOptions` support. Each call enforces the current
   * Host setting, or restricts explicit selection to the current parent route.
   */
  modelSelection?: boolean
  /**
   * Register the shared `list_subagent_models` tool for this scope.
   * Enable on only one instance per scope; defaults to false and does not
   * enable model selection. Discovery is removed when this instance unloads.
   */
  modelDiscovery?: boolean
  /**
   * Agent options applied to every child; omitted fields use child-loop defaults.
   */
  agentOptions?: AgentOptions
  /**
   * Maximum child depth: a non-negative safe integer (`0` forbids delegation),
   * or `'provider-managed'` to send no cap. A numeric cap
   * requires the provider's `depthLimit` capability (mount fails loud
   * otherwise). The provider checks the calling agent's current depth at every
   * start; the tool remains model-visible so runtime policy owns rejection.
   * `'provider-managed'` is for an out-of-process provider whose recursion
   * budget belongs to the child runtime or its own deployment. Omission reads
   * the current Host subagent depth setting (default `1`) at each delegation.
   */
  maxDepth?: number | 'provider-managed'
}

/** Optional default and model-selectable preset ids for a spawn tool. */
export interface PresetSelectionConfig {
  /** Default independent preset; omission inherits the parent when the model makes no selection. */
  agentPreset?: string
  /** Non-empty allowlist exposing agent_preset to the model; omission disables model selection. */
  allowedAgentPresets?: string[] | undefined
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-subagent -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-subagent-control -->
<a id="cinlanclh-tool-subagent-control"></a>

## `@cinlan/clh-tool-subagent-control`

- `inject`: `tools` · `subagents` · `agents` · `systemPrompt`
- `source`: [`packages/subagent/tool-subagent-control/src/index.ts:25`](../packages/subagent/tool-subagent-control/src/index.ts)

```ts config-catalog
/** Optional subagent control tools. */
export interface Config {
  /** Register `interrupt_agent`. Defaults to true; false leaves the service API available. */
  interrupt?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-subagent-control -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-terminal -->
<a id="cinlanclh-tool-terminal"></a>

## `@cinlan/clh-tool-terminal`

- `inject`: `terminals` · `tools` · `systemPrompt` · `workingDirectory`
- `source`: [`packages/experimental/tool-terminal/src/index.ts:38`](../packages/experimental/tool-terminal/src/index.ts)

```ts config-catalog
/** Model-facing terminal tool configuration. */
export interface Config {
  /** Expose `run_in_background` and accept background sends (default true). */
  enableRunInBackground?: boolean
  /** Maximum UTF-8 bytes in one complete terminal or task-output result. */
  maxResultBytes?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-terminal -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-todo -->
<a id="cinlanclh-tool-todo"></a>

## `@cinlan/clh-tool-todo`

- `inject`: `tools` · `sessionProjections`
- `source`: [`packages/todo/tool-todo/src/index.ts:54`](../packages/todo/tool-todo/src/index.ts)

```ts config-catalog
/** Model-facing todo tool configuration. */
export interface Config {
  /**
   * Required deployment choice for whether several todos may be `in_progress` at once. True suits
   * agents that run work concurrently — subagents, background commands, workflow fan-out — and the
   * description then instructs the model to mark every actively worked task. False restores the
   * single-active discipline: the description asks for exactly one, and a call marking more is
   * rejected.
   */
  allowParallelInProgress: boolean
  /** Optional stale-list update reminder policy; disabled by default until opted in. */
  reminder?: ReminderConfig
}

/** Advisory stale-list reminder configuration. */
export interface ReminderConfig {
  /** Whether to inject stale-list update reminders on accepted steps; defaults to false. */
  enabled?: boolean
  /** Completed model steps (`assistant/message` events) between reminders; defaults to 64. */
  intervalSteps?: number
  /** Maximum characters in one complete model-visible reminder; defaults to 16384. */
  maxReminderChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-todo -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-web -->
<a id="cinlanclh-tool-web"></a>

## `@cinlan/clh-tool-web`

- `inject`: `tools` · `web` · `systemPrompt` · `agents`
- `source`: [`packages/web/tool-web/src/index.ts:41`](../packages/web/tool-web/src/index.ts)

```ts config-catalog
/** Plugin config: which web tools to register, search bounds, per-tool budgets, and the fetch output cap. */
export interface Config {
  /** Register `web_search`. Defaults to true. */
  search?: boolean
  /** Register `web_fetch`. Defaults to true. */
  fetch?: boolean
  /** Upper bound on sources returned by one `web_search` call. Defaults to 10. */
  searchMaxResults?: number
  /** Upper bound on queries accepted by one `web_search` call. Defaults to 10. */
  searchMaxQueries?: number
  /** Cap on each source summary in `web_search` output, in characters. Defaults to 800. */
  searchSummaryMaxChars?: number
  /** Cooperative timeout budget (ms) for `web_fetch`. Defaults to 30000. */
  fetchTimeoutMs?: number
  /** Cooperative timeout budget (ms) for `web_search`. Defaults to 30000. */
  searchTimeoutMs?: number
  /** Cap on source characters converted and complete `web_fetch` output characters. Defaults to 200000. */
  fetchMaxOutputChars?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-web -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-workflow -->
<a id="cinlanclh-tool-workflow"></a>

## `@cinlan/clh-tool-workflow`

- `inject`: `tools` · `workflowEngine` · `systemPrompt`
- `source`: [`packages/workflow/tool-workflow/src/index.ts:46`](../packages/workflow/tool-workflow/src/index.ts)

```ts config-catalog
/** Config: the model-facing tool name plus result rendering caps. */
export interface Config {
  /** The model-facing tool name to register (default `workflow`). */
  toolName?: string
  /** Rendered-result ceiling, in characters: a longer JSON value is truncated with a notice (default 50000). */
  maxResultChars?: number
  /**
   * Expose `run_in_background` (default true); disabled calls are also
   * rejected. A background run needs a live `ctx.jobs` registry with a
   * controller serving the caller (`clh-jobs-local` plus `clh-tool-jobs` in
   * the shipped composition); without one the call fails with the missing
   * piece named.
   */
  enableRunInBackground?: boolean
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-workflow -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-tool-workspace-dependencies -->
<a id="cinlanclh-tool-workspace-dependencies"></a>

## `@cinlan/clh-tool-workspace-dependencies`

- `inject`: `tools`
- `source`: [`packages/skill/tool-workspace-dependencies/src/index.ts:18`](../packages/skill/tool-workspace-dependencies/src/index.ts)

```ts config-catalog
/** Payload location and optional installation directory. */
export interface Config {
  /** Payload directory carrying `runtime.json` and `dependencies/`. */
  readonly source: string
  /**
   * Installation directory under the Harness home. When set, the payload is copied there on the
   * first call (the Desktop behavior); when omitted, the payload is used in place without copying,
   * which suits read-only carriers such as container image layers.
   */
  readonly root?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-tool-workspace-dependencies -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-typert-loader -->
<a id="cinlanclh-typert-loader"></a>

## `@cinlan/clh-typert-loader`

- `inject`: `typert` · `loader`
- `source`: [`packages/typert/loader/src/index.ts:48`](../packages/typert/loader/src/index.ts)

```ts config-catalog
/** Additional package artifacts whose owning plugins are nested behind another Loader entry. */
export interface Config {
  /** Exact npm package names that must resolve and export `./typert`. */
  packages?: string[]
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-typert-loader -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-upstream-skills -->
<a id="cinlanclh-upstream-skills"></a>

## `@cinlan/clh-upstream-skills`

- `inject`: `skills`
- `source`: [`packages/connector/upstream-skills/src/index.ts:35`](../packages/connector/upstream-skills/src/index.ts)

```ts config-catalog
/** Where every registered plugin's upstream files are downloaded from. */
export interface Config {
  /** Archive download prefixes tried in order; each serves `<owner>/<repository>/tar.gz/<commit>`. */
  skillsUrls: string[]
  /** How long one prefix may take to deliver the whole archive before the next one is tried. */
  skillsTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-upstream-skills -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-user-approval -->
<a id="cinlanclh-user-approval"></a>

## `@cinlan/clh-user-approval`

- `inject`: `sessionProjections`
- `source`: [`packages/interaction/user-approval/src/index.ts:153`](../packages/interaction/user-approval/src/index.ts)

```ts config-catalog
/** Plugin config. All optional — `static Config` supplies the defaults. */
export interface Config {
  /**
   * The deployment's default {@link ApprovalPolicy} for sessions without an
   * `approval/policy` override — `'ask'` delegates to the composed answerers
   * (fail-closed with none); `'never'` auto-rejects every ask without
   * prompting (the deterministic CI/unattended stance).
   */
  readonly policy?: ApprovalPolicy
}

/**
 * A session's approval policy — what happens to an {@link ApprovalService}
 * ask BEFORE any interactive answerer sees it:
 *
 * - `'ask'` (the default) — delegate to the composed answerers; with none
 *   composed the chain falls through to the fail-closed `'unavailable'`.
 * - `'never'` — never prompt anyone: every ask resolves `'rejected'`
 *   deterministically. The strict headless stance (CI, unattended runs) and
 *   the policy whose outcome is knowable without asking.
 */
export type ApprovalPolicy = 'ask' | 'never'
```
<!-- END GENERATED config-catalog:@cinlan/clh-user-approval -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-web -->
<a id="cinlanclh-web"></a>

## `@cinlan/clh-web`

- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/web/web/src/index.ts:77`](../packages/web/web/src/index.ts)

```ts config-catalog
/**
 * Config for the web seam. `searchProvider` / `fetchProvider` pin which provider
 * wins for each capability; both are optional (a single registered usable
 * provider auto-selects). Each operation reads the current value, so a settings
 * change applies to the next search or fetch without remounting the service.
 * Operational overrides such as environment variables must feed these same
 * fields rather than introduce a hidden priority chain.
 */
export interface WebRuntimeConfig {
  /**
   * Explicit search provider id. Omitted = the usable Cinlan provider assigned to the route of the model
   * request, and otherwise auto-select when exactly one usable.
   */
  readonly searchProvider: Volatile<string | undefined>
  /** Explicit fetch provider id. Omitted = auto-select when exactly one usable. */
  readonly fetchProvider: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-web -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-web-app -->
<a id="cinlanclh-web-app"></a>

## `@cinlan/clh-web-app`

- `inject`: `webServer`
- `source`: [`packages/bundle/web-app/src/index.ts:55`](../packages/bundle/web-app/src/index.ts)

```ts config-catalog
/** Plugin config: composed deployment settings plus per-invocation command-line values. */
export interface Config {
  /** Permit default-browser handoff after the Loader tree settles; an SSH launch suppresses it. */
  openBrowser: boolean
  /** Print the URL lines on activation; a non-interactive layer can turn them off. */
  printUrl: boolean
  /**
   * Register the `CLH_WEB_URL` bash variable naming this GUI. A one-shot
   * non-interactive layer can turn it off when its user is not in the GUI.
   */
  surfaceContext: boolean
  /**
   * Canonical HTTP(S) root to advertise in the printed and opened URL,
   * `CLH_WEB_URL`, and `webApp.getAdvertisedUrl()`, which supplies the Web GUI
   * URL in agent runtime context, e.g. `https://app.example/ui/`, normalized to end in `/`. Configures no routing
   * or authentication; see [public deployments](../README.md#public-deployments).
   * Absent or YAML `null` advertises the bind-address URL.
   */
  publicUrl?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-web-app -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-web-cinlan-api -->
<a id="cinlanclh-web-cinlan-api"></a>

## `@cinlan/clh-web-cinlan-api`

- `inject`: `web` · `cinlanAuth`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/web/web-cinlan-api/src/index.ts:55`](../packages/web/web-cinlan-api/src/index.ts)

```ts config-catalog
/**
 * Settings read by the next search or fetch without re-registering either provider. A non-empty `*BaseURL` or
 * `*ApiKeyEnv` gives that capability its own endpoint and key; with neither, its `*Billing` chooses its Cinlan
 * credential. Stored fields of earlier settings (`baseURL`, `apiKeyEnv`, `apiKey`) are not schema fields: they load
 * without error and have no effect.
 */
export interface Config {
  /** Search API results per search, from 1 through 50; a smaller request bound wins. Defaults to 10. */
  count: Volatile<number>
  /**
   * Most Search requests this plugin instance sends in any one-second window; later searches wait,
   * and the wait counts against the caller's timeout. Other processes and clients on the same account
   * share the account limit without coordination. Defaults to 5.
   */
  searchRequestsPerSecond: Volatile<number>
  /** Send the triggering user question, bounded to 128 characters, as `ori_question`. Defaults to true. */
  sendOriginalQuestion: Volatile<boolean>
  /**
   * Credential Search sends without {@link searchBaseURL} and {@link searchApiKeyEnv}. `auto` uses the conversation's
   * Cinlan account or API key while it chats on a Cinlan model route, and otherwise the API key, then the signed-in
   * account; `account` uses only the signed-in account; `api-key` uses only the API key. Defaults to `auto`.
   */
  searchBilling: Volatile<'auto' | 'account' | 'api-key'>
  /** Credential Fetch sends without {@link fetchBaseURL} and {@link fetchApiKeyEnv}, chosen as {@link searchBilling} is. */
  fetchBilling: Volatile<'auto' | 'account' | 'api-key'>
  /**
   * Own Search API base including its path prefix; `/search` is appended. With only {@link searchApiKeyEnv} set, the
   * official base applies.
   */
  searchBaseURL: Volatile<string | undefined>
  /** Own Search API credential reference. With only {@link searchBaseURL} set, `DEEPSEEK_API_KEY` applies. */
  searchApiKeyEnv: Volatile<string | undefined>
  /**
   * Own Fetch API base including its path prefix; `/fetch` is appended. With only {@link fetchApiKeyEnv} set, the
   * official base applies.
   */
  fetchBaseURL: Volatile<string | undefined>
  /** Own Fetch API credential reference. With only {@link fetchBaseURL} set, `DEEPSEEK_API_KEY` applies. */
  fetchApiKeyEnv: Volatile<string | undefined>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-web-cinlan-api -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-web-fetch-http -->
<a id="cinlanclh-web-fetch-http"></a>

## `@cinlan/clh-web-fetch-http`

- `inject`: `web`
- `source`: [`packages/web/web-fetch-http/src/index.ts:32`](../packages/web/web-fetch-http/src/index.ts)

```ts config-catalog
/** Plugin config: the provider's transport and size limits plus its `User-Agent` (all defaulted). */
export interface Config {
  /** Maximum response body size in bytes. */
  maxResponseBytes?: number
  /** Maximum decoded body length in characters. */
  maxBodyChars?: number
  /** Default fetch timeout in milliseconds, within Node's timer range. */
  timeoutMs?: number
  /** Maximum number of same-origin redirect hops to follow. */
  maxRedirects?: number
  /** `User-Agent` header sent on every request. */
  userAgent?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-web-fetch-http -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-web-search-cinlan -->
<a id="cinlanclh-web-search-cinlan"></a>

## `@cinlan/clh-web-search-cinlan`

- `inject`: `web` · `cinlanAuth`
- `refs`: `Volatile` (`@cinlan/cordis`)
- `source`: [`packages/web/web-search-cinlan/src/index.ts:51`](../packages/web/web-search-cinlan/src/index.ts)

```ts config-catalog
/** Plugin config (all optional — `apply` fills env-var and constant defaults). */
export interface Config {
  /** Literal Cinlan API key; prefer {@link apiKeyEnv} so no secret enters configuration files. */
  apiKey: Volatile<string | undefined>
  /** Credential reference resolved for each search; defaults to `DEEPSEEK_API_KEY`. */
  apiKeyEnv: Volatile<string>
  /** Anthropic-compatible endpoint base; `/messages` is appended. */
  baseURL: Volatile<string | undefined>
  /** Anthropic-format model name. Defaults to `cinlan-v4-flash`. */
  model: Volatile<string>
  /** `anthropic-version` header value. Defaults to `2023-06-01`. */
  apiVersion: Volatile<string>
  /** Upper bound on generated tokens for the Messages request. Defaults to 4096. */
  maxTokens: Volatile<number>
  /** Maximum `web_search` server-tool uses per request. Defaults to 5. */
  maxUses: Volatile<number>
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-web-search-cinlan -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-webhook-github -->
<a id="cinlanclh-webhook-github"></a>

## `@cinlan/clh-webhook-github`

- `inject`: `webServer` · `webhookRuntime` · `credentials`
- `source`: [`packages/experimental/webhook-github/src/index.ts:17`](../packages/experimental/webhook-github/src/index.ts)

```ts config-catalog
/** Required GitHub ingress configuration. */
export interface Config {
  /** Adapter instance name carried to rules. */
  readonly source: string
  /** Exact absolute route path. */
  readonly path: string
  /** Credential reference containing the shared webhook secret. */
  readonly secretEnv: string
  /** Positive raw body ceiling in bytes. */
  readonly maxBodyBytes: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-webhook-github -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-wecom -->
<a id="cinlanclh-wecom"></a>

## `@cinlan/clh-wecom`

- `inject`: `cliAccounts` · `upstreamSkills`
- `source`: [`packages/connector/wecom/src/index.ts:28`](../packages/connector/wecom/src/index.ts)

```ts config-catalog
/** Where wecom-cli and the upstream guides are. */
export interface Config {
  /** Absolute directory holding the `wecom-cli` executable; defaults to the installed platform package of `@wecom/cli`. */
  binDir?: string
  /** Absolute directory holding the upstream guides at their repository paths; when set, nothing is downloaded. */
  skillsDir?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-wecom -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-workflow-ptc -->
<a id="cinlanclh-workflow-ptc"></a>

## `@cinlan/clh-workflow-ptc`

- `inject`: `subagents` · `ptcRuntime` · `sandboxPolicy` · `workingDirectory`
- `source`: [`packages/workflow/workflow-ptc/src/index.ts:35`](../packages/workflow/workflow-ptc/src/index.ts)

```ts config-catalog
/** Plugin config (all optional — `static Config` supplies the defaults). */
export interface Config {
  /** The `ctx.subagents` provider children run on (default `spawn`). */
  provider?: string
  /** Concurrent `agent()` ceiling; `0` (the default) auto-resolves to `min(16, max(1, cores - 2))`. */
  maxConcurrentAgents?: number
  /** Total `agent()` calls one run may start — the runaway-loop backstop (default 1000). */
  maxTotalAgents?: number
  /** Items accepted by a single `parallel()`/`pipeline()` call (default 4096). */
  maxItemsPerCall?: number
  /** VM timeout for the script's initial synchronous slice (default 5000 ms). */
  syncTimeoutMs?: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-workflow-ptc -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-working-directory -->
<a id="cinlanclh-working-directory"></a>

## `@cinlan/clh-working-directory`

- `inject`: `fs` · `sessionProjections` · `systemPrompt`
- `source`: [`packages/session/working-directory/src/index.ts:75`](../packages/session/working-directory/src/index.ts)

```ts config-catalog
/** Deployment default for Sessions without an original project directory. */
export interface Config {
  /** Absolute execution-world fallback directory; omitted values use the launch directory. */
  defaultDirectory?: string
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-working-directory -->

<!-- BEGIN GENERATED config-catalog:@cinlan/clh-workspace-changes -->
<a id="cinlanclh-workspace-changes"></a>

## `@cinlan/clh-workspace-changes`

- `inject`: `subprocess` · `fs`
- `source`: [`packages/deliverables/workspace-changes/src/index.ts:35`](../packages/deliverables/workspace-changes/src/index.ts)

```ts config-catalog
/** Snapshot, capture, and comparison bounds. Invalid values fail plugin load. */
export interface Config {
  /** Milliseconds one git command may run before the turn's record is abandoned. */
  timeoutMs: number
  /** Bytes of git output retained per command; a larger diff listing abandons the record. */
  outputMaxBytes: number
  /** Maximum files carried by one summary; `total` still reports the complete count. */
  maxFiles: number
  /**
   * Bytes a file may hold to be captured around a file-tool edit or read from a snapshot for its comparison.
   * A larger file gets no comparison; one captured around a file-tool edit is also listed without counts.
   */
  maxFileBytes: number
  /** Milliseconds a line comparison may run before it degrades to whole-file replacement. */
  diffTimeoutMs: number
}
```
<!-- END GENERATED config-catalog:@cinlan/clh-workspace-changes -->

## 无配置的可加载插件

这些插件通过 `cordis.yml` 中不含 `config:` 块的条目加载；它们未声明任何配置接口。

<!-- BEGIN GENERATED config-catalog:no-config -->
| `package` | `inject` | `source` |
| --- | --- | --- |
| `@cinlan/cinlan-account` | — | [`packages/cinlan/cinlan-account/src/index.ts`](../packages/cinlan/cinlan-account/src/index.ts) |
| `@cinlan/cinlan-mcp-ssh-bundle` | — | [`packages/cinlan/cinlan-mcp-ssh-bundle/src/index.ts`](../packages/cinlan/cinlan-mcp-ssh-bundle/src/index.ts) |
| `@cinlan/cinlan-redaction-bundle` | — | [`packages/cinlan/cinlan-redaction-bundle/src/index.ts`](../packages/cinlan/cinlan-redaction-bundle/src/index.ts) |
| `@cinlan/cinlan-security-bundle` | — | [`packages/cinlan/cinlan-security-bundle/src/index.ts`](../packages/cinlan/cinlan-security-bundle/src/index.ts) |
| `@cinlan/cinlan-tasks-bundle` | — | [`packages/cinlan/cinlan-tasks-bundle/src/index.ts`](../packages/cinlan/cinlan-tasks-bundle/src/index.ts) |
| `@cinlan/clh-acp-app` | `cmdlineArgs` | [`packages/bundle/acp-app/src/index.ts`](../packages/bundle/acp-app/src/index.ts) |
| `@cinlan/clh-agent` | `sessionProjections` | [`packages/core/agent/src/index.ts`](../packages/core/agent/src/index.ts) |
| `@cinlan/clh-api-remote-access` | — | [`packages/api/remote-access/src/index.ts`](../packages/api/remote-access/src/index.ts) |
| `@cinlan/clh-api-remotes` | `typertGateway` | [`packages/api/remotes/src/index.ts`](../packages/api/remotes/src/index.ts) |
| `@cinlan/clh-authorization` | `credentials` | [`packages/credentials/authorization/src/index.ts`](../packages/credentials/authorization/src/index.ts) |
| `@cinlan/clh-browser-use` | — | [`packages/browser-use/browser-use/src/index.ts`](../packages/browser-use/browser-use/src/index.ts) |
| `@cinlan/clh-cinlan-auth` | — | [`packages/account/cinlan-auth/src/index.ts`](../packages/account/cinlan-auth/src/index.ts) |
| `@cinlan/clh-cinlan-llm-api-extensions` | — | [`packages/llm/cinlan-llm-api-extensions/src/index.ts`](../packages/llm/cinlan-llm-api-extensions/src/index.ts) |
| `@cinlan/clh-cinlan-security-finding` | `securityStore` | [`packages/cinlan/cinlan-security-finding/src/index.ts`](../packages/cinlan/cinlan-security-finding/src/index.ts) |
| `@cinlan/clh-client-config` | — | [`packages/client/config/src/index.ts`](../packages/client/config/src/index.ts) |
| `@cinlan/clh-client-file-upload` | `agents` · `attachments` · `commands` · `connection` | [`packages/client/file-upload/src/index.ts`](../packages/client/file-upload/src/index.ts) |
| `@cinlan/clh-client-locale` | — | [`packages/client/locale/src/index.ts`](../packages/client/locale/src/index.ts) |
| `@cinlan/clh-client-modules` | `loader` | [`packages/client/modules/src/index.ts`](../packages/client/modules/src/index.ts) |
| `@cinlan/clh-client-resources` | — | [`packages/client/resources/src/index.ts`](../packages/client/resources/src/index.ts) |
| `@cinlan/clh-client-script-realm` | — | [`packages/client/script-realm/src/index.ts`](../packages/client/script-realm/src/index.ts) |
| `@cinlan/clh-client-script-realm-iframe` | — | [`packages/client/script-realm-iframe/src/index.ts`](../packages/client/script-realm-iframe/src/index.ts) |
| `@cinlan/clh-client-ui-action-cards` | — | [`packages/client/ui-action-cards/src/index.ts`](../packages/client/ui-action-cards/src/index.ts) |
| `@cinlan/clh-client-ui-agent-preset` | — | [`packages/client/ui-agent-preset/src/index.ts`](../packages/client/ui-agent-preset/src/index.ts) |
| `@cinlan/clh-client-ui-agent-team` | — | [`packages/client/ui-agent-team/src/index.ts`](../packages/client/ui-agent-team/src/index.ts) |
| `@cinlan/clh-client-ui-approval` | — | [`packages/client/ui-approval/src/index.ts`](../packages/client/ui-approval/src/index.ts) |
| `@cinlan/clh-client-ui-attachment` | — | [`packages/client/ui-attachment/src/index.ts`](../packages/client/ui-attachment/src/index.ts) |
| `@cinlan/clh-client-ui-brand-official` | — | [`packages/client/ui-brand-official/src/index.ts`](../packages/client/ui-brand-official/src/index.ts) |
| `@cinlan/clh-client-ui-chat` | — | [`packages/client/ui-chat/src/index.ts`](../packages/client/ui-chat/src/index.ts) |
| `@cinlan/clh-client-ui-commands` | — | [`packages/client/ui-commands/src/index.ts`](../packages/client/ui-commands/src/index.ts) |
| `@cinlan/clh-client-ui-connector-account` | — | [`packages/client/ui-connector-account/src/index.ts`](../packages/client/ui-connector-account/src/index.ts) |
| `@cinlan/clh-client-ui-connectors` | — | [`packages/experimental/client-ui-connectors/src/index.ts`](../packages/experimental/client-ui-connectors/src/index.ts) |
| `@cinlan/clh-client-ui-conversation` | — | [`packages/client/ui-conversation/src/index.ts`](../packages/client/ui-conversation/src/index.ts) |
| `@cinlan/clh-client-ui-cordis` | — | [`packages/extensions/ui-cordis/src/index.ts`](../packages/extensions/ui-cordis/src/index.ts) |
| `@cinlan/clh-client-ui-creation-recommendations` | — | [`packages/client/ui-creation-recommendations/src/index.ts`](../packages/client/ui-creation-recommendations/src/index.ts) |
| `@cinlan/clh-client-ui-deliverables` | `connection` · `sessionQuery` · `sessionController` · `workspaceFiles` · `fs` · `sandboxPolicy` · `workspaceChanges` | [`packages/client/ui-deliverables/src/index.ts`](../packages/client/ui-deliverables/src/index.ts) |
| `@cinlan/clh-client-ui-directory-picker-browse` | — | [`packages/client/ui-directory-picker-browse/src/index.ts`](../packages/client/ui-directory-picker-browse/src/index.ts) |
| `@cinlan/clh-client-ui-directory-picker-native` | — | [`packages/client/ui-directory-picker-native/src/index.ts`](../packages/client/ui-directory-picker-native/src/index.ts) |
| `@cinlan/clh-client-ui-dockkit` | — | [`packages/client/ui-dockkit/src/index.js`](../packages/client/ui-dockkit/src/index.js) |
| `@cinlan/clh-client-ui-entry-customization` | — | [`packages/client/ui-entry-customization/src/index.ts`](../packages/client/ui-entry-customization/src/index.ts) |
| `@cinlan/clh-client-ui-file-actions` | — | [`packages/client/ui-file-actions/src/index.ts`](../packages/client/ui-file-actions/src/index.ts) |
| `@cinlan/clh-client-ui-file-drag` | — | [`packages/client/ui-file-drag/src/index.ts`](../packages/client/ui-file-drag/src/index.ts) |
| `@cinlan/clh-client-ui-goal` | — | [`packages/client/ui-goal/src/index.ts`](../packages/client/ui-goal/src/index.ts) |
| `@cinlan/clh-client-ui-input-trigger` | — | [`packages/client/ui-input-trigger/src/index.ts`](../packages/client/ui-input-trigger/src/index.ts) |
| `@cinlan/clh-client-ui-jobs` | — | [`packages/client/ui-jobs/src/index.ts`](../packages/client/ui-jobs/src/index.ts) |
| `@cinlan/clh-client-ui-layout` | — | [`packages/client/ui-layout/src/index.ts`](../packages/client/ui-layout/src/index.ts) |
| `@cinlan/clh-client-ui-message-feedback` | — | [`packages/client/ui-message-feedback/src/index.ts`](../packages/client/ui-message-feedback/src/index.ts) |
| `@cinlan/clh-client-ui-model-selection` | — | [`packages/client/ui-model-selection/src/index.ts`](../packages/client/ui-model-selection/src/index.ts) |
| `@cinlan/clh-client-ui-open-in-app` | — | [`packages/client/ui-open-in-app/src/index.ts`](../packages/client/ui-open-in-app/src/index.ts) |
| `@cinlan/clh-client-ui-permission-presets` | — | [`packages/client/ui-permission-presets/src/index.ts`](../packages/client/ui-permission-presets/src/index.ts) |
| `@cinlan/clh-client-ui-plan` | — | [`packages/client/ui-plan/src/index.ts`](../packages/client/ui-plan/src/index.ts) |
| `@cinlan/clh-client-ui-plugin-market` | — | [`packages/client/ui-plugin-market/src/index.ts`](../packages/client/ui-plugin-market/src/index.ts) |
| `@cinlan/clh-client-ui-plugin-recommendations` | — | [`packages/client/ui-plugin-recommendations/src/index.ts`](../packages/client/ui-plugin-recommendations/src/index.ts) |
| `@cinlan/clh-client-ui-primitives` | — | [`packages/client/ui-primitives/src/index.js`](../packages/client/ui-primitives/src/index.js) |
| `@cinlan/clh-client-ui-read-aloud` | — | [`packages/experimental/client-ui-read-aloud/src/index.ts`](../packages/experimental/client-ui-read-aloud/src/index.ts) |
| `@cinlan/clh-client-ui-redaction` | — | [`packages/cinlan/client-ui-redaction/src/index.ts`](../packages/cinlan/client-ui-redaction/src/index.ts) |
| `@cinlan/clh-client-ui-reference` | — | [`packages/client/ui-reference/src/index.ts`](../packages/client/ui-reference/src/index.ts) |
| `@cinlan/clh-client-ui-renderer` | — | [`packages/client/ui-renderer/src/index.ts`](../packages/client/ui-renderer/src/index.ts) |
| `@cinlan/clh-client-ui-responsive` | — | [`packages/client/ui-responsive/src/index.ts`](../packages/client/ui-responsive/src/index.ts) |
| `@cinlan/clh-client-ui-schedule` | — | [`packages/client/ui-schedule/src/index.ts`](../packages/client/ui-schedule/src/index.ts) |
| `@cinlan/clh-client-ui-secret-mask` | — | [`packages/client/ui-secret-mask/src/index.ts`](../packages/client/ui-secret-mask/src/index.ts) |
| `@cinlan/clh-client-ui-security-admin` | — | [`packages/cinlan/client-ui-security-admin/src/index.ts`](../packages/cinlan/client-ui-security-admin/src/index.ts) |
| `@cinlan/clh-client-ui-security-range` | — | [`packages/cinlan/client-ui-security-range/src/index.ts`](../packages/cinlan/client-ui-security-range/src/index.ts) |
| `@cinlan/clh-client-ui-session` | — | [`packages/client/ui-session/src/index.ts`](../packages/client/ui-session/src/index.ts) |
| `@cinlan/clh-client-ui-session-panel` | — | [`packages/client/ui-session-panel/src/index.ts`](../packages/client/ui-session-panel/src/index.ts) |
| `@cinlan/clh-client-ui-session-status` | `remoteAccess` · `sessions` · `sessionPersistence` · `typert` | [`packages/client/ui-session-status/src/index.ts`](../packages/client/ui-session-status/src/index.ts) |
| `@cinlan/clh-client-ui-settings` | — | [`packages/client/ui-settings/src/index.ts`](../packages/client/ui-settings/src/index.ts) |
| `@cinlan/clh-client-ui-settings-agent-loop` | — | [`packages/client/ui-settings-agent-loop/src/index.ts`](../packages/client/ui-settings-agent-loop/src/index.ts) |
| `@cinlan/clh-client-ui-settings-general` | — | [`packages/client/ui-settings-general/src/index.ts`](../packages/client/ui-settings-general/src/index.ts) |
| `@cinlan/clh-client-ui-settings-session-log` | — | [`packages/client/ui-settings-session-log/src/index.ts`](../packages/client/ui-settings-session-log/src/index.ts) |
| `@cinlan/clh-client-ui-settings-shell` | — | [`packages/client/ui-settings-shell/src/index.ts`](../packages/client/ui-settings-shell/src/index.ts) |
| `@cinlan/clh-client-ui-settings-subagent` | — | [`packages/client/ui-settings-subagent/src/index.ts`](../packages/client/ui-settings-subagent/src/index.ts) |
| `@cinlan/clh-client-ui-settings-web-search` | — | [`packages/client/ui-settings-web-search/src/index.ts`](../packages/client/ui-settings-web-search/src/index.ts) |
| `@cinlan/clh-client-ui-shortcuts` | — | [`packages/client/ui-shortcuts/src/index.ts`](../packages/client/ui-shortcuts/src/index.ts) |
| `@cinlan/clh-client-ui-sidebar` | — | [`packages/client/ui-sidebar/src/index.ts`](../packages/client/ui-sidebar/src/index.ts) |
| `@cinlan/clh-client-ui-sidebar-browser` | — | [`packages/client/ui-sidebar-browser/src/index.ts`](../packages/client/ui-sidebar-browser/src/index.ts) |
| `@cinlan/clh-client-ui-sidebar-files` | — | [`packages/client/ui-sidebar-files/src/index.ts`](../packages/client/ui-sidebar-files/src/index.ts) |
| `@cinlan/clh-client-ui-sidebar-right` | — | [`packages/client/ui-sidebar-right/src/index.ts`](../packages/client/ui-sidebar-right/src/index.ts) |
| `@cinlan/clh-client-ui-sidebar-terminal` | — | [`packages/client/ui-sidebar-terminal/src/index.ts`](../packages/client/ui-sidebar-terminal/src/index.ts) |
| `@cinlan/clh-client-ui-sidechat` | — | [`packages/experimental/client-ui-sidechat/src/index.ts`](../packages/experimental/client-ui-sidechat/src/index.ts) |
| `@cinlan/clh-client-ui-skill` | — | [`packages/client/ui-skill/src/index.ts`](../packages/client/ui-skill/src/index.ts) |
| `@cinlan/clh-client-ui-slots` | — | [`packages/client/ui-slots/src/index.js`](../packages/client/ui-slots/src/index.js) |
| `@cinlan/clh-client-ui-subagent` | — | [`packages/client/ui-subagent/src/index.ts`](../packages/client/ui-subagent/src/index.ts) |
| `@cinlan/clh-client-ui-tasks` | — | [`packages/cinlan/client-ui-tasks/src/index.ts`](../packages/cinlan/client-ui-tasks/src/index.ts) |
| `@cinlan/clh-client-ui-tool` | — | [`packages/client/ui-tool/src/index.ts`](../packages/client/ui-tool/src/index.ts) |
| `@cinlan/clh-client-ui-user-questions` | — | [`packages/client/ui-user-questions/src/index.ts`](../packages/client/ui-user-questions/src/index.ts) |
| `@cinlan/clh-client-ui-workflow-run` | — | [`packages/client/ui-workflow-run/src/index.ts`](../packages/client/ui-workflow-run/src/index.ts) |
| `@cinlan/clh-client-ui-workspace` | — | [`packages/client/ui-workspace/src/index.ts`](../packages/client/ui-workspace/src/index.ts) |
| `@cinlan/clh-command-compact` | `commands` · `compaction` | [`packages/compaction/command-compact/src/index.ts`](../packages/compaction/command-compact/src/index.ts) |
| `@cinlan/clh-command-feedback` | `commands` | [`packages/feedback/command-feedback/src/index.ts`](../packages/feedback/command-feedback/src/index.ts) |
| `@cinlan/clh-command-goal` | `commands` · `goals` | [`packages/goal/command-goal/src/index.ts`](../packages/goal/command-goal/src/index.ts) |
| `@cinlan/clh-commands` | — | [`packages/interaction/commands/src/index.ts`](../packages/interaction/commands/src/index.ts) |
| `@cinlan/clh-compaction-image-offload` | `agents` · `sessions` | [`packages/compaction/compaction-image-offload/src/index.ts`](../packages/compaction/compaction-image-offload/src/index.ts) |
| `@cinlan/clh-computer-use` | — | [`packages/computer-use/computer-use/src/index.ts`](../packages/computer-use/computer-use/src/index.ts) |
| `@cinlan/clh-config-editor` | `loader` · `profileContext` | [`packages/boot/config-editor/src/index.ts`](../packages/boot/config-editor/src/index.ts) |
| `@cinlan/clh-cordis-client-runner` | — | [`packages/extensions/cordis-client-runner/src/index.ts`](../packages/extensions/cordis-client-runner/src/index.ts) |
| `@cinlan/clh-creation-recommendations` | `tools` · `pluginManager` · `agents` · `subagents` · `profileContext` · `skills` · `actionCards` | [`packages/extensions/creation-recommendations/src/index.ts`](../packages/extensions/creation-recommendations/src/index.ts) |
| `@cinlan/clh-cua` | — | [`packages/experimental/cua/src/index.ts`](../packages/experimental/cua/src/index.ts) |
| `@cinlan/clh-deliverable-file-references` | `systemPrompt` | [`packages/deliverables/deliverable-file-references/src/index.ts`](../packages/deliverables/deliverable-file-references/src/index.ts) |
| `@cinlan/clh-experimental-auto-review` | `approval` · `llm` · `permissionPresets` · `sessions` · `tools` · `workingDirectory` | [`packages/experimental/auto-review/src/index.ts`](../packages/experimental/auto-review/src/index.ts) |
| `@cinlan/clh-experimental-client-ui-claude-code-mods` | — | [`packages/experimental/client-ui-claude-code-mods/src/index.ts`](../packages/experimental/client-ui-claude-code-mods/src/index.ts) |
| `@cinlan/clh-experimental-client-ui-stats` | — | [`packages/experimental/client-ui-stats/src/index.ts`](../packages/experimental/client-ui-stats/src/index.ts) |
| `@cinlan/clh-experimental-client-ui-voice-input` | — | [`packages/experimental/client-ui-voice-input/src/index.ts`](../packages/experimental/client-ui-voice-input/src/index.ts) |
| `@cinlan/clh-experimental-computer-use-cua-driver-native` | `computerUse` · `tools` · `systemPrompt` | [`packages/experimental/computer-use-cua-driver-native/src/index.ts`](../packages/experimental/computer-use-cua-driver-native/src/index.ts) |
| `@cinlan/clh-experimental-session-inspector` | — | [`packages/experimental/session-inspector/src/index.ts`](../packages/experimental/session-inspector/src/index.ts) |
| `@cinlan/clh-experimental-tool-worktree` | `tools` · `worktrees` | [`packages/experimental/tool-worktree/src/index.ts`](../packages/experimental/tool-worktree/src/index.ts) |
| `@cinlan/clh-fs-observation-policy` | — | [`packages/fs/fs-observation-policy/src/index.ts`](../packages/fs/fs-observation-policy/src/index.ts) |
| `@cinlan/clh-fs-ssh` | `ssh` · `sandboxPolicy` | [`packages/ssh/fs-ssh/src/index.ts`](../packages/ssh/fs-ssh/src/index.ts) |
| `@cinlan/clh-goal-round-driver` | `agents` · `goals` · `sessions` | [`packages/goal/goal-round-driver/src/index.ts`](../packages/goal/goal-round-driver/src/index.ts) |
| `@cinlan/clh-harness-dev-context` | `systemPrompt` · `sessionProjections` · `webApp` | [`packages/context/harness-dev-context/src/index.ts`](../packages/context/harness-dev-context/src/index.ts) |
| `@cinlan/clh-host-directory-picker-auto` | `webServer` · `connection` · `loader` | [`packages/host/directory-picker-auto/src/index.ts`](../packages/host/directory-picker-auto/src/index.ts) |
| `@cinlan/clh-host-directory-picker-native` | — | [`packages/host/directory-picker-native/src/index.ts`](../packages/host/directory-picker-native/src/index.ts) |
| `@cinlan/clh-host-plugin-inventory` | `loader` | [`packages/host/plugin-inventory/src/index.ts`](../packages/host/plugin-inventory/src/index.ts) |
| `@cinlan/clh-llm` | — | [`packages/llm/llm/src/index.ts`](../packages/llm/llm/src/index.ts) |
| `@cinlan/clh-lsp` | — | [`packages/lsp/lsp/src/index.ts`](../packages/lsp/lsp/src/index.ts) |
| `@cinlan/clh-mcp-account` | `mcpManager` · `connectorAccounts` | [`packages/mcp/mcp-account/src/index.ts`](../packages/mcp/mcp-account/src/index.ts) |
| `@cinlan/clh-mcp-resources` | `tools` | [`packages/mcp/mcp-resources/src/index.ts`](../packages/mcp/mcp-resources/src/index.ts) |
| `@cinlan/clh-message-quotes` | — | [`packages/session/message-quotes/src/index.ts`](../packages/session/message-quotes/src/index.ts) |
| `@cinlan/clh-otel` | — | [`packages/telemetry/otel/src/index.ts`](../packages/telemetry/otel/src/index.ts) |
| `@cinlan/clh-plugin-recommendations` | `pluginManager` · `agents` · `skills` · `actionCards` | [`packages/extensions/plugin-recommendations/src/index.ts`](../packages/extensions/plugin-recommendations/src/index.ts) |
| `@cinlan/clh-sandbox-policy-git` | `fs` · `sandboxPolicy` · `workingDirectory` | [`packages/experimental/sandbox-policy-git/src/index.ts`](../packages/experimental/sandbox-policy-git/src/index.ts) |
| `@cinlan/clh-sandbox-ssh` | `ssh` | [`packages/ssh/sandbox-ssh/src/index.ts`](../packages/ssh/sandbox-ssh/src/index.ts) |
| `@cinlan/clh-session` | — | [`packages/core/session/src/index.ts`](../packages/core/session/src/index.ts) |
| `@cinlan/clh-session-checkpoint-policy` | `llm` · `sessionPersistence` · `sessions` · `tools` | [`packages/session/session-checkpoint-policy/src/index.ts`](../packages/session/session-checkpoint-policy/src/index.ts) |
| `@cinlan/clh-session-projection` | — | [`packages/session/session-projection/src/index.ts`](../packages/session/session-projection/src/index.ts) |
| `@cinlan/clh-session-stats` | `sessionProjections` | [`packages/session/session-stats/src/index.ts`](../packages/session/session-stats/src/index.ts) |
| `@cinlan/clh-session-turn-outline` | `sessionProjections` | [`packages/session/session-turn-outline/src/index.ts`](../packages/session/session-turn-outline/src/index.ts) |
| `@cinlan/clh-settings` | `configEditor` · `profileContext` | [`packages/settings/settings/src/index.ts`](../packages/settings/settings/src/index.ts) |
| `@cinlan/clh-shared-texture` | — | [`packages/shared-texture/shared-texture/src/index.ts`](../packages/shared-texture/shared-texture/src/index.ts) |
| `@cinlan/clh-skill-badge` | `skills` | [`packages/experimental/skill-badge/src/index.ts`](../packages/experimental/skill-badge/src/index.ts) |
| `@cinlan/clh-storage` | — | [`packages/storage/storage/src/index.ts`](../packages/storage/storage/src/index.ts) |
| `@cinlan/clh-subprocess-local` | — | [`packages/subprocess/subprocess-local/src/index.ts`](../packages/subprocess/subprocess-local/src/index.ts) |
| `@cinlan/clh-subprocess-ssh` | `ssh` | [`packages/ssh/subprocess-ssh/src/index.ts`](../packages/ssh/subprocess-ssh/src/index.ts) |
| `@cinlan/clh-terminal` | — | [`packages/terminal/terminal/src/index.ts`](../packages/terminal/terminal/src/index.ts) |
| `@cinlan/clh-tool-call-timeout-policy` | `tools` | [`packages/guard/timeout-policy/src/index.ts`](../packages/guard/timeout-policy/src/index.ts) |
| `@cinlan/clh-tool-cordis` | `tools` · `cordisInspect` | [`packages/extensions/tool-cordis/src/index.ts`](../packages/extensions/tool-cordis/src/index.ts) |
| `@cinlan/clh-tool-registry-native` | `tools` | [`packages/core/tool-registry-native/src/index.ts`](../packages/core/tool-registry-native/src/index.ts) |
| `@cinlan/clh-tool-schedule` | `tools` · `systemPrompt` | [`packages/schedule/tool-schedule/src/index.ts`](../packages/schedule/tool-schedule/src/index.ts) |
| `@cinlan/clh-tool-session-control` | `tools` · `sessionController` · `workspaceRegistry` | [`packages/session/tool-session-control/src/index.ts`](../packages/session/tool-session-control/src/index.ts) |
| `@cinlan/clh-tool-session-list` | `tools` · `sessions` · `sessionQuery` · `workspaceRegistry` · `sessionProjections` | [`packages/session-query/tool-session-list/src/index.ts`](../packages/session-query/tool-session-list/src/index.ts) |
| `@cinlan/clh-tools` | `systemPrompt` | [`packages/core/tools/src/index.ts`](../packages/core/tools/src/index.ts) |
| `@cinlan/clh-user-questions` | — | [`packages/interaction/user-questions/src/index.ts`](../packages/interaction/user-questions/src/index.ts) |
| `@cinlan/clh-webhook` | `agents` · `agentDefaultModel` · `agentPresets` · `permissionPresets` · `sessionTitle` · `workspaceRegistry` | [`packages/experimental/webhook/src/index.ts`](../packages/experimental/webhook/src/index.ts) |
| `@cinlan/clh-workspace` | `storageDomain` · `sessionPersistence` | [`packages/workspace/workspace/src/index.ts`](../packages/workspace/workspace/src/index.ts) |
<!-- END GENERATED config-catalog:no-config -->

## Seam 包（不可直接加载）

抽象服务类——部署时应改为加载具体的实现包（参见[能力 seam](../.agents/notes/implemented/architecture/2026-06-13-capability-seams.zh.md)）。

<!-- BEGIN GENERATED config-catalog:seam -->
| `package` | `class` | `inject` | `source` |
| --- | --- | --- | --- |
| `@cinlan/clh-attachment` | `AttachmentStore` | — | [`packages/attachment/attachment/src/index.ts`](../packages/attachment/attachment/src/index.ts) |
| `@cinlan/clh-compaction` | `CompactionEngine` | — | [`packages/compaction/compaction/src/index.ts`](../packages/compaction/compaction/src/index.ts) |
| `@cinlan/clh-credentials` | `CredentialProvider` | — | [`packages/credentials/credentials/src/index.ts`](../packages/credentials/credentials/src/index.ts) |
| `@cinlan/clh-file-reference` | `FileReferenceService` | — | [`packages/context/file-reference/src/index.ts`](../packages/context/file-reference/src/index.ts) |
| `@cinlan/clh-fs` | `FileSystem` | — | [`packages/fs/fs/src/index.ts`](../packages/fs/fs/src/index.ts) |
| `@cinlan/clh-host-directory-picker` | `DirectoryPicker` | — | [`packages/host/directory-picker/src/index.ts`](../packages/host/directory-picker/src/index.ts) |
| `@cinlan/clh-jobs` | `JobRegistry` | — | [`packages/jobs/jobs/src/index.ts`](../packages/jobs/jobs/src/index.ts) |
| `@cinlan/clh-ptc-runtime` | `PtcRuntime` | — | [`packages/ptc-runtime/ptc-runtime/src/index.ts`](../packages/ptc-runtime/ptc-runtime/src/index.ts) |
| `@cinlan/clh-sandbox` | `SandboxProvider` | — | [`packages/sandbox/sandbox/src/index.ts`](../packages/sandbox/sandbox/src/index.ts) |
| `@cinlan/clh-session-persistence` | `SessionPersistence` | — | [`packages/session/session-persistence/src/index.ts`](../packages/session/session-persistence/src/index.ts) |
| `@cinlan/clh-session-query` | `SessionQueryEngine` | — | [`packages/session-query/session-query/src/index.ts`](../packages/session-query/session-query/src/index.ts) |
| `@cinlan/clh-shell` | `ShellExecutor` | — | [`packages/shell/shell/src/index.ts`](../packages/shell/shell/src/index.ts) |
| `@cinlan/clh-spill` | `SpillStore` | — | [`packages/spill/spill/src/index.ts`](../packages/spill/spill/src/index.ts) |
| `@cinlan/clh-subprocess` | `SubprocessRuntime` | — | [`packages/subprocess/subprocess/src/index.ts`](../packages/subprocess/subprocess/src/index.ts) |
| `@cinlan/clh-workflow` | `WorkflowEngine` | — | [`packages/workflow/workflow/src/index.ts`](../packages/workflow/workflow/src/index.ts) |
<!-- END GENERATED config-catalog:seam -->

## 库包（无插件入口）

由其他包作为库导入；`cordis.yml` 无法加载它们。

<!-- BEGIN GENERATED config-catalog:library -->
| `package` | `inject` | `source` |
| --- | --- | --- |
| `@cinlan/clh-agent-loop-testkit` | — | [`packages/test-support/agent-loop-testkit/src/index.ts`](../packages/test-support/agent-loop-testkit/src/index.ts) |
| `@cinlan/clh-anonymous-user-id` | — | [`packages/identity/anonymous-user-id/src/index.ts`](../packages/identity/anonymous-user-id/src/index.ts) |
| `@cinlan/clh-app-boot` | — | [`packages/boot/app-boot/src/index.ts`](../packages/boot/app-boot/src/index.ts) |
| `@cinlan/clh-atomic-write` | — | [`packages/util/atomic-write/src/index.ts`](../packages/util/atomic-write/src/index.ts) |
| `@cinlan/clh-base` | — | [`packages/bundle/base/src/index.ts`](../packages/bundle/base/src/index.ts) |
| `@cinlan/clh-brand` | — | [`packages/util/brand/src/index.ts`](../packages/util/brand/src/index.ts) |
| `@cinlan/clh-chunked-list` | — | [`packages/util/chunked-list/src/index.ts`](../packages/util/chunked-list/src/index.ts) |
| `@cinlan/clh-client-store` | — | [`packages/client/store/src/index.ts`](../packages/client/store/src/index.ts) |
| `@cinlan/clh-client-test-runtime` | — | [`packages/test-support/client-runtime/src/index.ts`](../packages/test-support/client-runtime/src/index.ts) |
| `@cinlan/clh-client-web` | — | [`packages/client/web/src/index.ts`](../packages/client/web/src/index.ts) |
| `@cinlan/clh-cmdline` | — | [`packages/boot/cmdline/src/index.ts`](../packages/boot/cmdline/src/index.ts) |
| `@cinlan/clh-cua-bundle` | — | [`packages/experimental/cua-bundle/src/index.ts`](../packages/experimental/cua-bundle/src/index.ts) |
| `@cinlan/clh-deque` | — | [`packages/util/deque/src/index.ts`](../packages/util/deque/src/index.ts) |
| `@cinlan/clh-error` | — | [`packages/util/error/src/index.ts`](../packages/util/error/src/index.ts) |
| `@cinlan/clh-experimental-badge-skill-bundle` | — | [`packages/experimental/badge-skill-bundle/src/index.ts`](../packages/experimental/badge-skill-bundle/src/index.ts) |
| `@cinlan/clh-experimental-browser-use-runtime` | — | [`packages/experimental/browser-use-runtime/src/index.ts`](../packages/experimental/browser-use-runtime/src/index.ts) |
| `@cinlan/clh-experimental-cot-translation-bundle` | — | [`packages/experimental/cot-translation-bundle/src/index.ts`](../packages/experimental/cot-translation-bundle/src/index.ts) |
| `@cinlan/clh-experimental-forge-bundle` | — | [`packages/experimental/forge-bundle/src/index.ts`](../packages/experimental/forge-bundle/src/index.ts) |
| `@cinlan/clh-experimental-inspector-profile` | — | [`packages/experimental/inspector-profile/src/index.ts`](../packages/experimental/inspector-profile/src/index.ts) |
| `@cinlan/clh-experimental-liveshare` | — | [`packages/experimental/liveshare/src/index.ts`](../packages/experimental/liveshare/src/index.ts) |
| `@cinlan/clh-experimental-liveshare-protocol` | — | [`packages/experimental/liveshare-protocol/src/index.ts`](../packages/experimental/liveshare-protocol/src/index.ts) |
| `@cinlan/clh-experimental-plugin-market-bundle` | — | [`packages/experimental/plugin-market-bundle/src/index.ts`](../packages/experimental/plugin-market-bundle/src/index.ts) |
| `@cinlan/clh-experimental-ralph-bundle` | — | [`packages/experimental/ralph-bundle/src/index.ts`](../packages/experimental/ralph-bundle/src/index.ts) |
| `@cinlan/clh-experimental-session-search` | — | [`packages/experimental/session-search/src/index.ts`](../packages/experimental/session-search/src/index.ts) |
| `@cinlan/clh-experimental-session-titles-bundle` | — | [`packages/experimental/session-titles-bundle/src/index.ts`](../packages/experimental/session-titles-bundle/src/index.ts) |
| `@cinlan/clh-experimental-terminal-bundle` | — | [`packages/experimental/terminal-bundle/src/index.ts`](../packages/experimental/terminal-bundle/src/index.ts) |
| `@cinlan/clh-experimental-voice-input-bundle` | — | [`packages/experimental/voice-input-bundle/src/index.ts`](../packages/experimental/voice-input-bundle/src/index.ts) |
| `@cinlan/clh-experimental-webworker-packer` | — | [`packages/experimental/webworker-packer/src/index.ts`](../packages/experimental/webworker-packer/src/index.ts) |
| `@cinlan/clh-experimental-webworker-runtime` | — | [`packages/experimental/webworker-runtime/src/index.ts`](../packages/experimental/webworker-runtime/src/index.ts) |
| `@cinlan/clh-fs-patch` | — | [`packages/fs/fs-patch/src/index.ts`](../packages/fs/fs-patch/src/index.ts) |
| `@cinlan/clh-home-paths` | — | [`packages/util/home-paths/src/index.ts`](../packages/util/home-paths/src/index.ts) |
| `@cinlan/clh-hook-protocol` | — | [`packages/experimental/hook-protocol/src/index.ts`](../packages/experimental/hook-protocol/src/index.ts) |
| `@cinlan/clh-http-proxy` | — | [`packages/util/http-proxy/src/index.ts`](../packages/util/http-proxy/src/index.ts) |
| `@cinlan/clh-im-bundle` | — | [`packages/experimental/im-bundle/src/index.ts`](../packages/experimental/im-bundle/src/index.ts) |
| `@cinlan/clh-launch-environment` | — | [`packages/util/launch-environment/src/index.ts`](../packages/util/launch-environment/src/index.ts) |
| `@cinlan/clh-lazy-require` | — | [`packages/util/lazy-require/src/index.ts`](../packages/util/lazy-require/src/index.ts) |
| `@cinlan/clh-llm-cinlan` | — | [`packages/llm/llm-cinlan/src/index.ts`](../packages/llm/llm-cinlan/src/index.ts) |
| `@cinlan/clh-llm-mock-server` | — | [`packages/test-support/llm-mock-server/src/index.ts`](../packages/test-support/llm-mock-server/src/index.ts) |
| `@cinlan/clh-loader-smoke` | — | [`packages/test-support/loader-smoke/src/index.ts`](../packages/test-support/loader-smoke/src/index.ts) |
| `@cinlan/clh-native-command` | — | [`packages/util/native-command/src/index.ts`](../packages/util/native-command/src/index.ts) |
| `@cinlan/clh-office-frame-forwarding-bundle` | — | [`packages/experimental/office-frame-forwarding-bundle/src/index.ts`](../packages/experimental/office-frame-forwarding-bundle/src/index.ts) |
| `@cinlan/clh-official-bundles` | — | [`packages/util/official-bundles/src/index.ts`](../packages/util/official-bundles/src/index.ts) |
| `@cinlan/clh-output-retention` | — | [`packages/util/output-retention/src/index.ts`](../packages/util/output-retention/src/index.ts) |
| `@cinlan/clh-package-manifest` | — | [`packages/util/package-manifest/src/index.ts`](../packages/util/package-manifest/src/index.ts) |
| `@cinlan/clh-plugin-detail` | — | [`packages/util/plugin-detail/src/index.ts`](../packages/util/plugin-detail/src/index.ts) |
| `@cinlan/clh-plugin-market-index` | — | [`packages/util/plugin-market-index/src/index.ts`](../packages/util/plugin-market-index/src/index.ts) |
| `@cinlan/clh-read-aloud-bundle` | — | [`packages/experimental/read-aloud-bundle/src/index.ts`](../packages/experimental/read-aloud-bundle/src/index.ts) |
| `@cinlan/clh-remote-mock` | — | [`packages/test-support/remote-mock/src/index.ts`](../packages/test-support/remote-mock/src/index.ts) |
| `@cinlan/clh-sandbox-windows-acl` | — | [`packages/sandbox/sandbox-windows-acl/src/index.ts`](../packages/sandbox/sandbox-windows-acl/src/index.ts) |
| `@cinlan/clh-scope` | — | [`packages/core/scope/src/index.ts`](../packages/core/scope/src/index.ts) |
| `@cinlan/clh-sdk-client` | — | [`packages/sdk/client/src/index.ts`](../packages/sdk/client/src/index.ts) |
| `@cinlan/clh-sdk-minimal` | — | [`packages/bundle/sdk-minimal/src/index.ts`](../packages/bundle/sdk-minimal/src/index.ts) |
| `@cinlan/clh-sdk-protocol` | — | [`packages/sdk/protocol/src/index.ts`](../packages/sdk/protocol/src/index.ts) |
| `@cinlan/clh-session-format` | — | [`packages/session/session-format/src/index.ts`](../packages/session/session-format/src/index.ts) |
| `@cinlan/clh-session-format-catalog` | — | [`packages/session/session-format-catalog/src/index.ts`](../packages/session/session-format-catalog/src/index.ts) |
| `@cinlan/clh-session-format-v0-to-v1` | — | [`packages/session/session-format-v0-to-v1/src/index.ts`](../packages/session/session-format-v0-to-v1/src/index.ts) |
| `@cinlan/clh-session-format-v1-to-v2` | — | [`packages/session/session-format-v1-to-v2/src/index.ts`](../packages/session/session-format-v1-to-v2/src/index.ts) |
| `@cinlan/clh-session-format-v2-to-v3` | — | [`packages/session/session-format-v2-to-v3/src/index.ts`](../packages/session/session-format-v2-to-v3/src/index.ts) |
| `@cinlan/clh-session-format-v3-to-v4` | — | [`packages/session/session-format-v3-to-v4/src/index.ts`](../packages/session/session-format-v3-to-v4/src/index.ts) |
| `@cinlan/clh-session-snapshot` | — | [`packages/test-support/session-snapshot/src/index.ts`](../packages/test-support/session-snapshot/src/index.ts) |
| `@cinlan/clh-session-telemetry` | — | [`packages/session/session-telemetry/src/index.ts`](../packages/session/session-telemetry/src/index.ts) |
| `@cinlan/clh-session-title-llm` | — | [`packages/session/session-title-llm/src/index.ts`](../packages/session/session-title-llm/src/index.ts) |
| `@cinlan/clh-ssh-config` | — | [`packages/util/ssh-config/src/index.ts`](../packages/util/ssh-config/src/index.ts) |
| `@cinlan/clh-ssh-helper-runtime` | — | [`packages/ssh/ssh-helper-runtime/src/index.ts`](../packages/ssh/ssh-helper-runtime/src/index.ts) |
| `@cinlan/clh-timeout` | — | [`packages/util/timeout/src/index.ts`](../packages/util/timeout/src/index.ts) |
| `@cinlan/clh-tool-testkit` | — | [`packages/test-support/tool-testkit/src/index.ts`](../packages/test-support/tool-testkit/src/index.ts) |
| `@cinlan/clh-typert-generator` | — | [`packages/typert/generator/src/index.ts`](../packages/typert/generator/src/index.ts) |
| `@cinlan/clh-typert-protocol` | — | [`packages/typert/protocol/src/index.ts`](../packages/typert/protocol/src/index.ts) |
| `@cinlan/clh-typert-registry` | — | [`packages/typert/registry/src/index.ts`](../packages/typert/registry/src/index.ts) |
| `@cinlan/clh-util-code-language` | — | [`packages/util/code-language/src/index.ts`](../packages/util/code-language/src/index.ts) |
| `@cinlan/clh-util-crypto` | — | [`packages/util/crypto/src/index.ts`](../packages/util/crypto/src/index.ts) |
| `@cinlan/clh-util-file-drag` | — | [`packages/util/file-drag/src/index.ts`](../packages/util/file-drag/src/index.ts) |
| `@cinlan/clh-util-ripgrep` | — | [`packages/util/ripgrep/src/index.ts`](../packages/util/ripgrep/src/index.ts) |
| `@cinlan/clh-util-text-search` | — | [`packages/util/text-search/src/index.ts`](../packages/util/text-search/src/index.ts) |
| `@cinlan/clh-util-time` | — | [`packages/util/time/src/index.ts`](../packages/util/time/src/index.ts) |
| `@cinlan/clh-util-values` | — | [`packages/util/values/src/index.ts`](../packages/util/values/src/index.ts) |
| `@cinlan/clh-util-workspace-path` | — | [`packages/util/workspace-path/src/index.ts`](../packages/util/workspace-path/src/index.ts) |
| `@cinlan/clh-win32-process` | — | [`packages/subprocess/win32-process/src/index.ts`](../packages/subprocess/win32-process/src/index.ts) |
<!-- END GENERATED config-catalog:library -->
