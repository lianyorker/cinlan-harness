# Loadable Harness plugin packages

This file is GENERATED from workspace manifests (`scripts/gen-plugin-packages.ts`) and verified fresh by `pnpm run verify-plugin-packages` (part of `doc-sync`); do not edit it by hand.

Every package below exports a Cordis plugin that a bundle patch can name in a Loader row. `Config` marks packages whose row accepts a `config` mapping; read the mounted schema from `Config.listConfigs` through `cordis_inspect` (filter by `name`, then query the `entry` id) when available, otherwise from the package README. Packages under `experimental` are pre-stable.

## account

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-cinlan-account` | yes | Sign in to Cinlan and manage account credentials and notifications |
| `@cinlan/clh-cinlan-auth` | no | Cinlan request authentication (ctx.cinlanAuth): choose between the API key and the account sign-in for one Cinlan API request and release its headers |

## acp

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-acp` | yes | Automation-only Agent Client Protocol server for driving Cinlan Harness agents over JSON-RPC stdio |

## api

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-api-gateway` | yes | Typert Remote Host dispatcher and Client API endpoint |
| `@cinlan/clh-api-job-controller` | yes | Job Remote observation stream and the reference-counted client job-output service |
| `@cinlan/clh-api-remote-access` | no | Method-level Remote access control for non-owner Peers and the per-Peer access snapshot |
| `@cinlan/clh-api-remotes` | no | Remote BFF assembly for application-selected Host capabilities |
| `@cinlan/clh-api-session-controller` | yes | Session Remote commands, cold reads, and live control transport |
| `@cinlan/clh-api-settings-controller` | yes | Remote owner for the configuration surfaces over the settings-domain seams |
| `@cinlan/clh-api-terminal-controller` | yes | Session-owned interactive terminals with shell discovery, screen recovery and typed Remote control |
| `@cinlan/clh-api-workspace-controller` | yes | Workspace Remote commands and reconnect-safe state transport |
| `@cinlan/clh-api-workspace-files` | yes | Workspace file service and Client resource provider: bounded reads, directory listing, and live metadata over the workspaceFiles Remote namespace |
| `@cinlan/clh-api-workspace-git` | yes | Workspace uncommitted-change Remote namespace: live git status with per-file unified diffs for the web GUI |

## attachment

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-attachment-local` | yes | Private content-addressed CLH_HOME attachment storage |

## boot

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-config-editor` | no | Persist plugin configuration through profile patches and Loader reconciliation |
| `@cinlan/clh-hmr` | yes | Coordinated module and profile configuration hot reload |
| `@cinlan/clh-plugin-manager` | yes | Current-profile plugin and bundle management shared by clh CLI, Web and agent tools |
| `@cinlan/clh-plugin-market` | yes | Configured plugin market indexes for the Web Discover page and the plugin_market agent tool |

## browser-use

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-browser-use` | no | Exclusive named browser-use provider registration |

## bundle

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-acp-app` | no | The clh ACP profile bundle: automation-only JSON-RPC stdio and process lifecycle over clh-base |
| `@cinlan/clh-headless` | yes | The clh one-shot bundle: a direct core Agent/Session runner over clh-base with no Host, HTTP, or browser layer |
| `@cinlan/clh-sdk-app` | yes | The clh SDK profile bundle: stdio JSON-RPC serving and process lifecycle over clh-base |
| `@cinlan/clh-web-app` | yes | The clh browser-surface bundle: the web patch layer over clh-base plus the runtime glue plugin (frontend dist serving, bash runtime variables, URL line) |

## cinlan

| Package | Config | Description |
|---|---|---|
| `@cinlan/cinlan-account` | no | Cinlan account & relay gateway composition layer: one cinlan-api route through api.cinlan.online plus cinlan-official defaults, shipped as a patch-only profile bundle |
| `@cinlan/cinlan-tasks-bundle` | no | Cinlan task-source composition layer: mounts the cinlanTasks host service and the Tasks sidebar panel as a patch-only profile bundle |
| `@cinlan/clh-cinlan-tasks` | yes | Task-source service (ctx.cinlanTasks): GitHub issue browsing through the gh CLI over the cinlanTasks Remote namespace |
| `@cinlan/clh-client-ui-tasks` | no | Tasks main panel: GitHub issue browsing across the registered workspaces, over the cinlanTasks Remote namespace |

## client

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-client-config` | no | Types of browser-synced plugin configuration |
| `@cinlan/clh-client-connection` | yes | Authenticated RPC transport and generation lifecycle |
| `@cinlan/clh-client-file-upload` | no | Agent-scoped browser file upload, streaming intake, and staged receipt service |
| `@cinlan/clh-client-hmr` | yes | Web client graph and rebuilt-bundle delivery over an authenticated Remote stream |
| `@cinlan/clh-client-locale` | no | Locale plugin: Host-backed preference, extensible language catalog, browser fallback, and typed built-in dictionaries |
| `@cinlan/clh-client-modules` | no | Client module system, dual-face: node half composes the __CLH_BOOT__ entry graph (incremental clh.client scan, bundle route, index tap, webPlugins service); browser half is the lazy-CJS module table the vendored cordis Loader consumes as its internal seam |
| `@cinlan/clh-client-product-analytics` | yes | Desktop product event collection and authenticated Host reporting |
| `@cinlan/clh-client-remote-connection` | yes | QR login, private login links, and owner-approved browser pairing |
| `@cinlan/clh-client-resources` | no | Unified client resource model: protocol-registered providers turn URL addresses into live values, consumed through the useResource global standard hook |
| `@cinlan/clh-client-script-realm` | no | Direct-reference script environments and Cordis-owned provider registration |
| `@cinlan/clh-client-script-realm-iframe` | no | Optional iframe ScriptRealm provider |
| `@cinlan/clh-client-shortcuts` | yes | Application keyboard command registry and physical-key routing |
| `@cinlan/clh-client-ui-account-notifications` | yes | Display account notifications and refresh localized content |
| `@cinlan/clh-client-ui-action-cards` | no | Action cards below completed answers: the shared card frame, kind bodies and the layer that hides the answer blocks offering them |
| `@cinlan/clh-client-ui-agent-preset` | no | Agent-preset surfaces: the default for later sessions, this session's seat, and the composition editor |
| `@cinlan/clh-client-ui-agent-team` | no | Web shared task board for a subagent tree |
| `@cinlan/clh-client-ui-approval` | no | Approval composer takeover over the scoped Remote Event waterfall |
| `@cinlan/clh-client-ui-attachment` | no | Dynamic attachment presentation plugin for conversation input, message-image, and trajectory image slots |
| `@cinlan/clh-client-ui-brand-official` | no | Official Cinlan Harness brand artwork and click-triggered home background |
| `@cinlan/clh-client-ui-chat` | no | Chat Conversation target, node definitions, renderers, and details surface |
| `@cinlan/clh-client-ui-commands` | no | Client command surface: global directory cache, '/' source, three command UI kinds, popupSelect registry |
| `@cinlan/clh-client-ui-connector-account` | no | Connector account surfaces: the Host registry CLI app plugins and MCP connectors register their accounts with, and the Plugins page section, title tag, activation prompt, and notices it serves over one Remote |
| `@cinlan/clh-client-ui-context-menu` | yes | Typed, plugin-extensible context menus with captured targets and shared Web presentation |
| `@cinlan/clh-client-ui-conversation` | no | Target-neutral Conversation assembly, shell, composer, queue, and view navigation |
| `@cinlan/clh-client-ui-creation-recommendations` | no | Body of the personalized page card: location choice, creation progress, Undo and Restore |
| `@cinlan/clh-client-ui-deliverables` | no | Changed-files card with per-file comparison tabs, delivery cards, and clickable final-response file references for Web |
| `@cinlan/clh-client-ui-directory-picker-browse` | no | In-app directory browsing surface: the workspace directory-flow owner rendering the host's listing and creation primitives |
| `@cinlan/clh-client-ui-directory-picker-native` | no | Native directory-picker surface: the renderless workspace directory-flow occupant driving the local Desktop or Host OS chooser |
| `@cinlan/clh-client-ui-dockkit` | no | Docking layout kit: split-tree engine with invertible operations, and the React components that render and drive it (zero cordis) |
| `@cinlan/clh-client-ui-entry-customization` | no | Customize plugin entries in the left sidebar, conversation views, and right sidebar, and quickly create new plugins. |
| `@cinlan/clh-client-ui-file-actions` | no | Original-file saving and image clipboard actions for Web and Desktop |
| `@cinlan/clh-client-ui-file-drag` | no | Application-owned file drag transfers and localized failure feedback |
| `@cinlan/clh-client-ui-goal` | no | Session goal surface: GoalBar docked above the composer, read from the goal session projection |
| `@cinlan/clh-client-ui-input-trigger` | no | Input trigger pipeline: '/' and '@' detection, candidate menu, pick routing to registered sources |
| `@cinlan/clh-client-ui-jobs` | no | Session panel background-job list with on-demand streaming record panels |
| `@cinlan/clh-client-ui-layout` | no | Shell plugin: three-column AppFrame with drag handles, ctx.layout viewing-state service (navigation + panels) |
| `@cinlan/clh-client-ui-message-feedback` | no | The Web feedback surface: per-message Like/Dislike in the assistant-message action strip and the feedback dialog behind both ratings and /feedback, backed by the messageFeedback and sessionFeedback Host Remotes |
| `@cinlan/clh-client-ui-model-selection` | no | Model selection over the shared model catalog, Session projection, and session.selectModel |
| `@cinlan/clh-client-ui-open-in-app` | no | Session application submenus and native opening controls for directories and previewed files |
| `@cinlan/clh-client-ui-permission-presets` | no | Permission surfaces: a new-session default in General settings and a current-session /permission popup over the permissions projection |
| `@cinlan/clh-client-ui-plan` | no | Plan mode controls, persistent transcript plan cards, and sidebar Markdown previews |
| `@cinlan/clh-client-ui-plugin-manager` | yes | Plugin management for the clh web client: the sidebar Plugins panel installs, enables, disables, retries, and composes installed plugin packages |
| `@cinlan/clh-client-ui-plugin-market` | no | Discover tab of the clh web Plugins page: browse configured plugin market indexes and install their bundles |
| `@cinlan/clh-client-ui-plugin-recommendations` | no | Official plugin card body with catalog text and enabling |
| `@cinlan/clh-client-ui-primitives` | no | Pure React atoms for the clh web UI: controls, icons, markdown, and JSON inspectors (zero cordis) |
| `@cinlan/clh-client-ui-reference` | no | Unified Web @file and @session reference source |
| `@cinlan/clh-client-ui-renderer` | no | Browser UI renderer: React slot bindings, ctx.uiRenderer, and the assembled application root |
| `@cinlan/clh-client-ui-responsive` | no | Window media-query answers and mobile-device detection for every Web Client Slot component |
| `@cinlan/clh-client-ui-schedule` | no | Host task management page and Session reminder catalog |
| `@cinlan/clh-client-ui-secret-mask` | no | Web display masking for recognized credentials in sent user text |
| `@cinlan/clh-client-ui-session` | no | Session Controller adapter for React and session-scoped slots |
| `@cinlan/clh-client-ui-session-panel` | no | Floating Session panel opened from the Session header, composed of sections that plugins register |
| `@cinlan/clh-client-ui-session-status` | no | Client Session status table over Host reading records: running state, the effective pending interaction, and read or unread reminders shared by clients of one Host |
| `@cinlan/clh-client-ui-settings` | no | Settings domain base plugin: shared configuration forms and the canonical settings slot-type contract |
| `@cinlan/clh-client-ui-settings-account` | yes | Manage Cinlan login and open Platform billing pages |
| `@cinlan/clh-client-ui-settings-agent-loop` | no | Settings page of the agent loop on the clh web client's Plugins page: the parallel tool-call cap of the agent-loop namespace |
| `@cinlan/clh-client-ui-settings-general` | no | Settings ownerless-copy and product onboarding plugin: the General section, shell trigger/header chrome content, settings dictionaries, and the versioned welcome notice |
| `@cinlan/clh-client-ui-settings-models` | yes | Models settings and shared product-onboarding dialogs over existing settings and credential joins |
| `@cinlan/clh-client-ui-settings-session-log` | no | General settings control for Session-log upload with Cinlan API requests |
| `@cinlan/clh-client-ui-settings-shell` | no | Settings page of the shell executor on the clh web client's Plugins page: the command timeout and the per-stream output cap of the shell namespace |
| `@cinlan/clh-client-ui-settings-subagent` | no | Settings page of Subagent delegation on the clh web client's Plugins page: recursion depth, parallel capacity, the default Subagent model, and the models agents may choose for subagents |
| `@cinlan/clh-client-ui-settings-web-search` | no | Settings page for web search and fetch on the clh web client's Plugins page: the Search and Fetch provider menus, the Cinlan Search API result count, Cinlan Search and Fetch API billing, and legacy Messages search settings |
| `@cinlan/clh-client-ui-shortcuts` | no | Keyboard shortcut reference, recording, and local preference editing |
| `@cinlan/clh-client-ui-sidebar` | no | Sidebar plugin: session multi-level tree, search, grouping, state dots |
| `@cinlan/clh-client-ui-sidebar-browser` | no | Sandboxed Web browser tabs for the right Sidebar |
| `@cinlan/clh-client-ui-sidebar-documentpreview` | yes | Extensible Sidebar previews for Office documents, spreadsheets, Markdown, code, images, PDF, HTML, and plain text |
| `@cinlan/clh-client-ui-sidebar-files` | no | The workspace files page and one workspace directory tree per pane beside docked and floating file previews, listed lazily over the workspaceFiles Remote namespace |
| `@cinlan/clh-client-ui-sidebar-right` | no | Right Sidebar: the docking surface's session-bound state, its panel and header expand control, and the navigation service over it |
| `@cinlan/clh-client-ui-sidebar-terminal` | no | Interactive shell tabs for the right Sidebar |
| `@cinlan/clh-client-ui-skill` | no | Web skill references and the dedicated skill tool row |
| `@cinlan/clh-client-ui-slots` | no | Slot registry pure core: typed ordinary Slots and reusable Component Factories, derived props, Store seats, and renderer installation |
| `@cinlan/clh-client-ui-subagent` | no | Subagent conversation catalog, continuation routing UI, and '@' reference source |
| `@cinlan/clh-client-ui-theme` | yes | Theme plugin: Host bootstrap for the pre-plugin palette; ThemeRuntime for light/dark/system state and icon replacements; --dsw-* token styles and Appearance settings row |
| `@cinlan/clh-client-ui-tool` | no | Client Tool call-tree renderer and keyed per-tool presentation slot |
| `@cinlan/clh-client-ui-trajectory` | yes | Trajectory event ledger and timing overview with live tool-result inspection |
| `@cinlan/clh-client-ui-user-questions` | no | Web ask_user_question composer takeover and plan-review presentation UI |
| `@cinlan/clh-client-ui-workflow-run` | no | Durable workflow-run Conversation Node and nested member disclosure for clh web |
| `@cinlan/clh-client-ui-workspace` | no | Workspace picker plugin: one WorkspacePicker registered into the sidebar and empty-state workspace slots |

## compaction

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-command-compact` | no | Human-facing slash command for explicit session compaction |
| `@cinlan/clh-compaction-basic` | yes | Token-meter-driven compaction policy and LLM summarization backend for the Cinlan Harness |
| `@cinlan/clh-compaction-image-offload` | no | Durable image offload for image-capable routes: replace over-budget request images with placeholders and retry |
| `@cinlan/clh-compaction-tool-result-pruner` | yes | Replay-safe model-free head/middle/tail pruning for tool-result surface nodes |

## computer-use

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-computer-use` | no | Exclusive named computer-use provider registration |

## connector

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-cli-account` | yes | Host Service of CLI app plugins: each plugin registers its third-party CLI and account, and the Service gives the model the CLI's absolute path, runs one account operation at a time, and shows the account on the Plugins page |
| `@cinlan/clh-dingtalk` | yes | DingTalk plugin: the official dws CLI with its skills, and sign-in from the Plugins page |
| `@cinlan/clh-feishu` | yes | Feishu plugin: the official lark-cli with its embedded skills, and account connection from the Plugins page |
| `@cinlan/clh-linear` | yes | Linear plugin: Linear's hosted MCP server, authorized through the shared MCP manager |
| `@cinlan/clh-notion` | yes | Notion plugin: Notion's hosted MCP server, authorized through the shared MCP manager |
| `@cinlan/clh-tencent-docs` | yes | Tencent Docs plugin: Tencent Docs' hosted MCP server, authorized through the shared MCP manager |
| `@cinlan/clh-tencent-meeting` | yes | Tencent Meeting plugin: the official tmeet with its skill, and account connection from the Plugins page |
| `@cinlan/clh-upstream-skills` | yes | Host Service of CLI app plugins: each plugin registers its entry skill and a pinned directory of the vendor's GitHub repository, and the Service downloads that directory into the CLH cache and lists the entry skill over it |
| `@cinlan/clh-wecom` | yes | WeCom plugin: the official wecom-cli with its skills, and authorization from the Plugins page |

## context

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-agent-instructions` | yes | Workspace context loader for AGENTS.md/CLAUDE.md instruction files |
| `@cinlan/clh-file-reference-local` | yes | Local-filesystem ctx.fileReferences provider with bounded fuzzy indexes |
| `@cinlan/clh-harness-dev-context` | no | Model context naming the Cinlan Harness checkout and Web GUI URL without letting either change the system prompt |
| `@cinlan/clh-session-reference` | yes | Cross-session snapshot references and durable untrusted model context (ctx.sessionReferenceResolver) |
| `@cinlan/clh-time-context` | yes | Durable per-step context with the current time and elapsed time |
| `@cinlan/clh-tmux-context` | yes | Opt-in durable per-step context with this agent's tmux pane and window location |

## core

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-agent` | no | Agent interface, registry, initiator scope, and event vocabulary for the Cinlan Harness |
| `@cinlan/clh-agent-default-model` | yes | Default model selection shared by Agent entry points |
| `@cinlan/clh-agent-loop` | yes | The concrete agent loop plugin for the Cinlan Harness |
| `@cinlan/clh-agent-tool-presentation` | yes | Deprecated tool presentation selector; use clh-tool-registry-native or clh-tool-registry-ptc directly |
| `@cinlan/clh-session` | no | Event-sourced session store for the Cinlan Harness |
| `@cinlan/clh-system-prompt` | yes | System prompt assembly registry for the Cinlan Harness |
| `@cinlan/clh-tool-registry-native` | no | Native tool registry plugin |
| `@cinlan/clh-tool-registry-ptc` | yes | PTC program execution, tool bindings, and generated SDK prompts |
| `@cinlan/clh-tools` | no | Tool registry and execution pipeline for the Cinlan Harness |

## credentials

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-authorization` | no | Authorization seam (ctx.authorization): plugin-owned flows that obtain a credential through a conversation with the human |
| `@cinlan/clh-credentials-local` | yes | File-backed credentials provider ($CLH_HOME/.env under the live process environment) for the Cinlan Harness |

## deliverables

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-deliverable-file-references` | no | Shared model guidance for file links and deliverables across Cinlan Harness hosts |
| `@cinlan/clh-tool-present` | yes | Explicit workspace file delivery declarations for the Cinlan Harness |
| `@cinlan/clh-workspace-changes` | yes | Per-turn workspace file changes recorded from git working-tree snapshots and whole-file captures, with per-file comparisons, for the Cinlan Harness |

## document

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-office-kit` | yes | Shared Office rendering, conversion, and recalculation with bounded queues and caching |
| `@cinlan/clh-tool-document` | yes | Model-facing Office tools for rendering, converting, and recalculating documents |

## experimental

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-cinlan-chat-import` | yes | Import Cinlan chat exports as stored Sessions in a chosen Workspace |
| `@cinlan/clh-client-ui-connectors` | no | Plugins page tab that lists, installs, and opens the official connectors and manages custom MCP servers |
| `@cinlan/clh-client-ui-office-frame-forwarding` | yes | Experimental Desktop Office native read-only preview |
| `@cinlan/clh-client-ui-read-aloud` | no | Read assistant replies aloud from the message action row |
| `@cinlan/clh-client-ui-sidechat` | no | Branch the conversation at its current point into a side conversation that opens in the right Sidebar |
| `@cinlan/clh-cua` | no | Shared Computer Use application objects, authorization, and logged tool execution |
| `@cinlan/clh-cua-macos` | yes | macOS native provider for shared Computer Use application and window objects |
| `@cinlan/clh-cua-mcp` | yes | Computer Use as an MCP stdio server: a clh profile bundle that exposes cua_run_code to external agent harnesses |
| `@cinlan/clh-cua-windows` | yes | Windows C# computer use through shared application and window objects |
| `@cinlan/clh-environment` | yes | Runs tool-owned functions in provider-managed execution processes, with calls back to host handlers |
| `@cinlan/clh-environment-local` | yes | Local execution environment provider using a managed Node process |
| `@cinlan/clh-environment-ssh` | yes | OpenSSH transport for the execution environment, with strict host-key checking |
| `@cinlan/clh-environment-ssh-config` | yes | Execution environments contributed from OpenSSH configuration aliases |
| `@cinlan/clh-experimental-api-speech-to-text` | yes | Authenticated experimental speech transcription for browser clients |
| `@cinlan/clh-experimental-auto-review` | no | Per-tool LLM authorization review for the Cinlan Harness Auto permission preset |
| `@cinlan/clh-experimental-browser-use-chrome-devtools-mcp` | yes | Experimental per-Session Chromium browser tools through chrome-devtools-mcp |
| `@cinlan/clh-experimental-browser-use-playwright-mcp` | yes | Experimental per-Session Chromium browser tools through @playwright/mcp |
| `@cinlan/clh-experimental-browser-use-stagehand-native` | yes | Experimental Stagehand browser tools with separately configured native models |
| `@cinlan/clh-experimental-claude-code-mods` | yes | Experimental bridge: load Claude Code mods (hooks modules) and run their hook chains on Cinlan Harness extension points |
| `@cinlan/clh-experimental-client-ui-claude-code-mods` | no | Web band above the prompt for Claude Code mods: draws each session's mod tree and sends button presses back to the bridge |
| `@cinlan/clh-experimental-client-ui-cot-translation` | yes | Optional machine translation of expanded reasoning, preserving original Session text |
| `@cinlan/clh-experimental-client-ui-forge` | yes | Session panel entries for a Session's change requests, with a worktree option for new Sessions and its Host Remote |
| `@cinlan/clh-experimental-client-ui-stats` | no | Per-turn and per-step context, timing, cache, and tool-cost table contributed as an experimental conversation View |
| `@cinlan/clh-experimental-client-ui-voice-input` | no | Record speech and insert editable text into the conversation draft |
| `@cinlan/clh-experimental-computer-use-cua-driver-mcp` | yes | Experimental computer use through an installed Cua Driver MCP executable |
| `@cinlan/clh-experimental-computer-use-cua-driver-native` | no | Experimental computer-use provider embedding the Cua Driver native npm SDK |
| `@cinlan/clh-experimental-forge` | yes | Provider-neutral change request registry with shared status polling |
| `@cinlan/clh-experimental-forge-github` | yes | GitHub provider for the experimental forge registry, read through the GitHub CLI on the host |
| `@cinlan/clh-experimental-forge-session` | yes | Binds change requests to the Session that created, pushed, or tracked them |
| `@cinlan/clh-experimental-inspector` | yes | Experimental cross-realm CDP hub for Host debugging and Client Runtime inspection |
| `@cinlan/clh-experimental-session-inspector` | no | Experimental virtualized Session log and live Chat group/node inspectors |
| `@cinlan/clh-experimental-speech-to-text` | yes | Experimental speech recognition with independently selectable providers |
| `@cinlan/clh-experimental-speech-to-text-sensevoice` | yes | Local SenseVoice ONNX transcription with a managed sherpa-onnx process |
| `@cinlan/clh-experimental-subagent-oar` | yes | Experimental one-shot subagents through OAR runtimes |
| `@cinlan/clh-experimental-tool-subagent-oar` | yes | Delegate standalone tasks to configured external subagent providers |
| `@cinlan/clh-experimental-tool-worktree` | no | Model tool that creates and enters a new Git worktree |
| `@cinlan/clh-experimental-translator` | yes | Machine translation with reusable Session results |
| `@cinlan/clh-experimental-worktree` | yes | Creates a named Git worktree and changes the calling Session working directory |
| `@cinlan/clh-forge-gitlab` | yes | GitLab provider for the experimental forge registry, read and written through the GitLab CLI on the host |
| `@cinlan/clh-frame-forwarding` | yes | Experimental native frame forwarding: transferable channels whose producer processes present frames through Desktop shared textures |
| `@cinlan/clh-hooks-claude-code` | yes | Bridge plugin: run a Claude Code hooks.json / settings hook config on the Cinlan Harness interception seams |
| `@cinlan/clh-hooks-codex` | yes | Bridge plugin: run a Codex hooks.json hook config on the Cinlan Harness interception seams |
| `@cinlan/clh-im` | yes | Platform-neutral IM host: intake, message store, im/message waterfall, hosted sessions, send funnel and output renderers |
| `@cinlan/clh-im-session-commands` | yes | Slash-command handling at the head of the clh-im message waterfall |
| `@cinlan/clh-llm-mock` | yes | Keyless mock model route that answers every call with fixed text |
| `@cinlan/clh-read-aloud` | yes | Experimental paced read-aloud of assistant replies for browser clients |
| `@cinlan/clh-sandbox-policy-git` | no | Grants a Session that works in a linked Git worktree write access to its repository's Git directory |
| `@cinlan/clh-session-title-all-prompts-llm` | yes | All-user-messages LLM provider plugin for Cinlan Harness session titles |
| `@cinlan/clh-skill-badge` | no | Bundled clh badge skill provider for Cinlan Harness |
| `@cinlan/clh-speech-to-text-cinlan` | yes | Cinlan speech recognition through the /v1/tools/asr API, authenticated by the Cinlan account or API key |
| `@cinlan/clh-terminal-panel` | yes | Persistent Agent terminals shown in the Web sidebar, plus read-only access to the user's terminals |
| `@cinlan/clh-text-to-speech` | yes | Experimental speech synthesis with independently registered providers |
| `@cinlan/clh-text-to-speech-cinlan` | yes | Cinlan speech synthesis through the /v1/tools/tts API, authenticated by the Cinlan account or API key |
| `@cinlan/clh-timeline` | yes | Replace Todo in long-running sessions with task trees, a live progress bar, and timed reports |
| `@cinlan/clh-tool-ralph` | yes | Model-facing fresh-agent Ralph loop over the workflow and subagent seams |
| `@cinlan/clh-tool-session-query` | yes | Workspace-authorized model-facing session history search, trace, and event read tools |
| `@cinlan/clh-tool-terminal` | yes | Six model-facing persistent PTY tools with owner isolation and generic background-job integration |
| `@cinlan/clh-webhook` | no | Fire-and-forget webhook rule runtime that creates Workspace-backed Cinlan Harness Sessions |
| `@cinlan/clh-webhook-github` | yes | Signed GitHub HTTP webhook adapter for the Cinlan Harness webhook runtime |

## extensions

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-client-ui-cordis` | no | Cordis dynamic-plugin definition card: the keyed cordis_define tool row with its run/stop switch |
| `@cinlan/clh-cordis-client-runner` | no | Browser half of dynamic dual-half plugin packages: event subscription, closure evaluation, guard facade, and loader entries |
| `@cinlan/clh-cordis-host-runner` | yes | Dynamic package definition registry, host-half sandbox lifecycle, and invoke handler table for model-mounted dual-half packages |
| `@cinlan/clh-creation-recommendations` | no | Create persistent removable interface plugins from explicit conversation needs |
| `@cinlan/clh-plugin-recommendations` | no | Official plugin suggestions with explicit user activation and persistent conversation decisions |
| `@cinlan/clh-tool-cordis` | no | Read-only runtime API inspection for Harness plugin development |

## feedback

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-command-feedback` | no | Log-only session feedback: the record event, the sessionFeedback Host Remote, and the human-facing slash command |
| `@cinlan/clh-message-feedback` | yes | Canonical Session-log ratings and notes for finalized assistant messages |

## fs

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-fs-local` | yes | Local-filesystem implementation of the Cinlan Harness filesystem seam (ctx.fs) |
| `@cinlan/clh-fs-observation-policy` | no | File-context policy plugin for the Cinlan Harness — observed-state, read-before-edit, and version-guarded write/edit added over the ctx.fs provider seam through the fs/* event gate (no service API) |
| `@cinlan/clh-fs-sandbox` | yes | Sandbox-enforcing implementation of the Cinlan Harness filesystem seam: fences write/edit by the per-call sandbox mode (read-only denies mutation, workspace-write contains it to the workspace + temp roots) while reads pass through |
| `@cinlan/clh-tool-fs` | yes | Model-facing filesystem tools (read, write, edit) over the Cinlan Harness filesystem seam (ctx.fs) |
| `@cinlan/clh-tool-fs-search` | yes | Model-facing filesystem discovery tools (glob, grep) backed by the packaged ripgrep binary (@vscode/ripgrep) |
| `@cinlan/clh-tool-str-replace-editor` | yes | Model-facing view, create, literal replace, and line insert tool over the Harness filesystem service |

## goal

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-command-goal` | no | Human-facing slash command for persisted same-session goals |
| `@cinlan/clh-goal` | yes | Event-sourced same-session goal state and lifecycle service for the Cinlan Harness |
| `@cinlan/clh-goal-round-driver` | no | Race-fenced same-session goal-round driver |
| `@cinlan/clh-tool-goal` | yes | Model-facing same-session goal tools with execution-time authority checks |

## guard

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-repeat-tool-reminder` | yes | Repeat-tool-call guard plugin: advisory reminders when an agent loops on identical tool calls |
| `@cinlan/clh-tool-call-timeout-policy` | no | Tool-call timeout policy: a tools/execute wrapper that arms a per-tool deadline on exec.signal and returns TOOL_TIMEOUT when it wins |

## host

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-host-authentication-desktop` | yes | Desktop private-channel authentication provider |
| `@cinlan/clh-host-authentication-token` | yes | Default token authentication provider and HTTP cookie exchange |
| `@cinlan/clh-host-directory-picker-auto` | no | Adaptive chooser of the directory-picker seam: resolves the host situation at boot and mounts the native or browse backend for the Cinlan Harness web GUI host |
| `@cinlan/clh-host-directory-picker-browse` | yes | In-app browsing backend of the directory-picker seam (listing/creation primitives over the host filesystem) |
| `@cinlan/clh-host-directory-picker-native` | no | Native-OS-chooser backend of the directory-picker seam for the Cinlan Harness web GUI host |
| `@cinlan/clh-host-frontend-static` | yes | SPA dist server for the Web shell: owns the webserver fallback seat, serving explicit index entries and static assets with traversal rejection and 404 misses |
| `@cinlan/clh-host-open-in-app` | yes | Host half of open-in-app: resolved application catalog, icons, and the launch endpoint as three webServer routes |
| `@cinlan/clh-host-plugin-inventory` | no | Read-only Remote projection of current Cordis Loader plugin state |
| `@cinlan/clh-host-product-telemetry-otel` | yes | Explicit product usage events exported through OpenTelemetry HTTP logs |
| `@cinlan/clh-host-webserver` | yes | Web route-registration plugin: HTTP and upgrade routes, per-Peer index transform taps, and static dist fallback |

## interaction

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-action-cards` | yes | Optional action cards below answers: card state, user actions and status notices |
| `@cinlan/clh-commands` | no | Plugin-owned human command registry for Cinlan Harness UIs |
| `@cinlan/clh-permission-presets` | yes | User-facing permission presets (ctx.permissionPresets) for the Cinlan Harness: one product-level Permissions select bundling the sandbox-mode and approval-policy knobs, written through to their own session events |
| `@cinlan/clh-tool-ask-user` | yes | Model-facing ask_user_question tool over the ctx.userQuestions seam |
| `@cinlan/clh-user-approval` | yes | User-approval seam (ctx.approval) for the Cinlan Harness: one-shot permission decisions dispatched to composed answerers over the approval/request waterfall, fail-closed by default |
| `@cinlan/clh-user-questions` | no | Abstract user-questions seam (ctx.userQuestions) for asking the human during agent runs |

## jobs

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-jobs-local` | yes | Process-local implementation of the Cinlan Harness background job registry seam |
| `@cinlan/clh-tool-jobs` | yes | Model-facing background job control tools (job_output, job_list, job_kill) over the ctx.jobs registry |

## llm

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-cinlan-llm-api-extensions` | no | Additive request-field registry for the official Cinlan LLM API adapter |
| `@cinlan/clh-llm` | no | Provider-neutral LLM service interface for the Cinlan Harness |
| `@cinlan/clh-llm-cinlan-account` | yes | Cinlan account provider authentication and discovery |
| `@cinlan/clh-llm-cinlan-api-key` | yes | Cinlan api-key provider authentication and discovery |
| `@cinlan/clh-llm-pi-ai` | yes | pi-ai-backed Cinlan adapter for the Cinlan Harness LLM seam (design-verification twin of clh-llm-cinlan) |
| `@cinlan/clh-llm-retry` | yes | Provider-routed LLM request retry policy for the Cinlan Harness |
| `@cinlan/clh-plugin-package-inventory-cinlan` | yes | Active Loader-backed plugin package inventory for official Cinlan LLM API requests |
| `@cinlan/clh-token-meter` | yes | Replay-aware token measurement service (ctx.tokenMeter) for the Cinlan Harness |

## lsp

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-lsp` | no | Abstract LSP capability seam (ctx.lsp) for the Cinlan Harness — language-server provider registry keyed by branded id and extension mapping, order-independent per-query selection, normalized definition/references/implementation/hover requests and results, and the LspError taxonomy |
| `@cinlan/clh-lsp-stdio` | yes | Generic stdio language-server provider for the Cinlan Harness LSP capability seam (ctx.lsp) — spawns configured servers, translates JSON-RPC, and serves transient-open goToDefinition/findReferences/goToImplementation/hover queries in the host filesystem namespace |
| `@cinlan/clh-tool-lsp` | yes | Model-facing lsp tool over the Cinlan Harness LSP capability seam (ctx.lsp) — one read-only tool with goToDefinition/findReferences/goToImplementation/hover operations, one-based UTF-16 cursor coordinates, bounded location rendering, and hover normalization |

## mcp

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-mcp-account` | no | MCP connector accounts on the Plugins page: each connector's OAuth server in the connector account registry, authorized through the MCP manager |
| `@cinlan/clh-mcp-client` | yes | MCP client bridge: connects to MCP servers and registers their tools on ctx.tools |
| `@cinlan/clh-mcp-manager` | yes | MCP server manager: a settings-driven fleet of mcp-client instances with runtime status, restart, and probe |
| `@cinlan/clh-mcp-resources` | no | Scoped MCP resource discovery and reading through shared model tools |

## plan

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-plan-mode` | yes | Logged per-agent plan mode with deployment guidance, a direct slash command, and a user-reviewed exit |

## preset

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-agent-preset` | yes | Declare an Agent capability composition in Cordis YAML |
| `@cinlan/clh-agent-preset-registry` | yes | Declarative Agent preset registry and profile-backed editing |
| `@cinlan/clh-persona` | yes | Composition-authored deployment persona section for the Cinlan Harness |

## ptc-runtime

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-ptc-runtime-node` | yes | Node PTC execution with async function, REPL, scoped REPL and VM Script evaluators and optional retained state |

## sandbox

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-sandbox-local` | yes | Local process-sandbox backends for the Cinlan Harness sandbox seam: bwrap, the npm-distributed landlock-run launcher, macOS Seatbelt, or the Windows ACL restricted-token runner — functionally probed, fail-closed |
| `@cinlan/clh-sandbox-policy` | yes | Per-call sandbox policy resolver and current model context: deployment fallbacks plus each session's mode and workspace root, shared by every enforcing capability family |

## schedule

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-schedule` | yes | Host-wide durable reminders with shared management and delivery to existing or new Sessions |
| `@cinlan/clh-tool-schedule` | no | Model-facing scheduled task tools (schedule_create, schedule_list, schedule_view, schedule_edit) over the Host ctx.schedule service |

## sdk

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-sdk-jsonrpc-server` | yes | Stdio JSON-RPC server plugin for out-of-process Cinlan Harness SDK clients |

## session

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-message-quotes` | no | Selected-text quotation and Markdown blockquote presentation |
| `@cinlan/clh-session-checkpoint-policy` | no | Semantic session durability checkpoints before model requests and tool side effects |
| `@cinlan/clh-session-log-cinlan` | yes | Incremental lossless session-log request extension for the official Cinlan LLM API |
| `@cinlan/clh-session-persistence-jsonl` | yes | JSONL durable session persistence backend for the Cinlan Harness |
| `@cinlan/clh-session-persistence-sqlite` | yes | SQLite Session event storage backend for the Cinlan Harness |
| `@cinlan/clh-session-projection` | no | Session-projection seam: the merge-extensible projection type table, the provider contract, and the ctx.sessionProjections registry serving whole current values of log-derived per-session state |
| `@cinlan/clh-session-projection-cache` | yes | Persisted projection cache (ctx.sessionProjectionCache): durable per-session checkpoint records on the session_projcache storage domain (per-record layout), throttled write-behind, and the cached listing read |
| `@cinlan/clh-session-stats` | no | Whole-log conversation counts and wall times projection (sessionStats) for the Cinlan Harness |
| `@cinlan/clh-session-telemetry-otel` | yes | Feedback-authorized Session logs over byte-bounded OpenTelemetry HTTP requests |
| `@cinlan/clh-session-title` | yes | Log-backed session title service and provider registry for the Cinlan Harness |
| `@cinlan/clh-session-title-first-prompt-llm` | yes | First-message LLM provider plugin for Cinlan Harness session titles |
| `@cinlan/clh-session-turn-outline` | no | Whole-log turn outline projection (turnOutline) for the Cinlan Harness |
| `@cinlan/clh-tool-session-control` | no | Send model-authored messages to ordinary Web Sessions with acceptance receipts |
| `@cinlan/clh-working-directory` | yes | Session working directories with durable changes and model context |

## session-query

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-session-log-export` | yes | Web Session-log ZIP export and Session Markdown copy |
| `@cinlan/clh-session-query-sqlite` | yes | Concrete ctx.sessionQuery backend with SQLite FTS5 search |
| `@cinlan/clh-tool-session-list` | no | Read-only paginated Workspace and Session metadata tools |

## settings

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-settings` | no | Abstract user-settings seam (ctx.settings) for the Cinlan Harness |

## shared-texture

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-shared-texture` | no | Host and Client shared-texture Cordis services (ctx.sharedTexture) and renderer bridge types |

## shell

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-bash-local` | yes | Local-subprocess implementation of the Cinlan Harness bash executor seam |
| `@cinlan/clh-bash-sandbox` | yes | Sandbox-consuming implementation of the Cinlan Harness bash executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@cinlan/clh-pwsh-local` | yes | Local PowerShell implementation of the Cinlan Harness bash executor seam |
| `@cinlan/clh-pwsh-sandbox` | yes | Sandbox-consuming implementation of the Cinlan Harness PowerShell executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@cinlan/clh-shell-env` | yes | Tool-independent managed CLH_* shell environment registry |
| `@cinlan/clh-tool-bash` | yes | Model-facing bash tool with optional generic background-job and sandbox-escalation support |
| `@cinlan/clh-tool-bash-persistent` | yes | Model-facing owner-scoped persistent Bash tool backed by the Harness PTY service |
| `@cinlan/clh-tool-pwsh` | yes | Model-facing pwsh tool over the bash executor seam |
| `@cinlan/clh-tool-pwsh-persistent` | yes | Model-facing owner-scoped persistent PowerShell tool backed by the Harness PTY service |

## skill

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-skill` | yes | Agent skill provider registry for the Cinlan Harness |
| `@cinlan/clh-skill-filesystem` | yes | Local filesystem skill provider for the Cinlan Harness |
| `@cinlan/clh-skill-office` | yes | Bundled Word, PowerPoint, and Excel workflows and Office operation guidance |
| `@cinlan/clh-tool-skill` | yes | Model-facing skill loading tool for the Cinlan Harness |
| `@cinlan/clh-tool-workspace-dependencies` | yes | The load_workspace_dependencies tool: absolute paths into a bundled Python, Node.js, and pnpm payload |

## spill

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-spill-local` | yes | Local-filesystem implementation of the Cinlan Harness spill storage seam (private session-scoped files) |
| `@cinlan/clh-spill-policy` | yes | Token-budgeted tool-result retention with recoverable text and image paths |

## ssh

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-fs-ssh` | no | Filesystem provider over the shared POSIX SSH helper |
| `@cinlan/clh-sandbox-ssh` | no | Remote POSIX sandbox argv provider over the shared SSH helper |
| `@cinlan/clh-ssh` | yes | Shared OpenSSH connection and versioned POSIX remote helper |
| `@cinlan/clh-subprocess-ssh` | no | Subprocess and terminal provider over the shared POSIX SSH helper |

## storage

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-storage` | no | Storage hub (ctx.storage): named backend registry plus mounted data-form facilities for the Cinlan Harness |
| `@cinlan/clh-storage-domain` | yes | Domain data form (ctx.storage.domain): schema-validated, event-emitting KV domains over storage backends for the Cinlan Harness |
| `@cinlan/clh-storage-json` | yes | JSON file KV storage backend for the Cinlan Harness storage hub |
| `@cinlan/clh-storage-sqlite` | yes | SQLite storage backend (kv facet) for the Cinlan Harness storage hub |

## subagent

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-subagent` | yes | Abstract subagent seam (ctx.subagents): named-provider registry for delegating to child agents |
| `@cinlan/clh-subagent-acp` | yes | Out-of-process ACP subagent backend: drives a child agent in a spawned subprocess over the Agent Client Protocol |
| `@cinlan/clh-subagent-claude-code` | yes | One-shot Claude Code subagent provider over the official Agent SDK |
| `@cinlan/clh-subagent-clh-sdk` | yes | Out-of-process SDK subagent backend: drives a child Cinlan Harness runtime subprocess over stdio JSON-RPC through the TypeScript SDK client |
| `@cinlan/clh-subagent-codex` | yes | One-shot Codex subagent provider over the official app-server protocol |
| `@cinlan/clh-subagent-fork-in-process` | yes | In-process fork subagent backend: runs a child agent seeded with a prefix of the parent's log |
| `@cinlan/clh-subagent-spawn-in-process` | yes | In-process spawn subagent backend: runs a fresh child agent on ctx.agents |
| `@cinlan/clh-tool-subagent` | yes | Model-facing subagent delegation tool over the ctx.subagents seam |
| `@cinlan/clh-tool-subagent-control` | yes | Shared messaging, interruption, and child discovery tools for subagents |

## subprocess

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-subprocess-local` | no | Local-subprocess implementation of the Cinlan Harness subprocess seam |

## team

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-agent-team` | yes | Shared task DAG and change waits for subagent trees |
| `@cinlan/clh-tool-agent-team` | yes | Scoped model-facing Agent Teams tools over ctx.agentTeams |

## telemetry

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-otel` | no | Cordis service for independent ordinary-event and byte-bounded Session-log OTLP channels |

## terminal

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-terminal` | no | Persistent PTY session seam for the Cinlan Harness — owner-scoped ids, backend registry, interactive sends, reads, signals, and awaited cleanup |
| `@cinlan/clh-terminal-bash` | yes | Persistent shell PTY backend over the Cinlan Harness subprocess terminal primitive |

## test-support

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-llm-replay` | yes | Replay LLM plugin: short-circuits llm/stream with model chunks reconstructed from a recorded session JSONL (keyless snapshot tests) |

## todo

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-tool-todo` | yes | Model-facing todo_write tool over the Cinlan Harness event-sourced session log |

## typert

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-typert-loader` | yes | Loader integration for generated Typert package contributions |

## web

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-tool-web` | yes | Model-facing web tools (web_search, web_fetch) over the Cinlan Harness web capability seam (ctx.web) |
| `@cinlan/clh-web` | yes | Abstract web access capability seam (ctx.web) for the Cinlan Harness — search/fetch provider registry, registration-order-independent selection, request/result vocabulary, and the WebError taxonomy |
| `@cinlan/clh-web-cinlan-api` | yes | Cinlan Search and Fetch API providers for the Cinlan Harness web capability seam (ctx.web) |
| `@cinlan/clh-web-fetch-http` | yes | Anonymous HTTP(S) fetch provider for the Cinlan Harness web capability seam (ctx.web) |
| `@cinlan/clh-web-search-cinlan` | yes | Cinlan-backed search provider (native web_search via the Anthropic-compatible API) for the Cinlan Harness web capability seam (ctx.web) |

## workflow

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-tool-workflow` | yes | Model-facing workflow tool: run a JavaScript orchestration script over ctx.workflowEngine |
| `@cinlan/clh-workflow-ptc` | yes | Workflow orchestration in the shared sandboxed Node PTC runtime |

## workspace

| Package | Config | Description |
|---|---|---|
| `@cinlan/clh-workspace` | no | Workspace entity registry (ctx.workspaceRegistry): durable workspace records with validated session attachment over the domain data form for the Cinlan Harness |
