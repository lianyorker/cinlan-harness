/**
 * The shipped tool names the security-research presets govern: the deny list
 * that removes a tool from every Agent of a preset, and the allowlist the
 * guard admits.
 *
 * Every name below is a tool a shipped composition registers, read from the
 * generated tool catalog and the base and Web bundle patches; a name nothing
 * registers is accepted by `restrict({ deny })` and costs nothing.
 *
 * @module @cinlan/clh-cinlan-security-preset/src/names
 */

/**
 * Tool names removed from every Agent of a preset.
 *
 * The list holds every tool the shipped compositions register that a
 * security-research role must not call: process and terminal execution,
 * filesystem and document writes, composition and scheduling changes,
 * cross-Session writes, delegation beyond the role, MCP resource access, and
 * the read-only tools outside the role's allowlist. `present` is deliberately
 * absent so `allowPresent` can admit it; `run_code` is absent because
 * `ctx.tools.restrict()` refuses the reserved PTC program entry, and the guard
 * denies it through the allowlist instead.
 */
export const DEFAULT_DENY_TOOLS: readonly string[] = [
  // Shell, terminal, and background-process execution.
  'bash',
  'pwsh',
  'str_replace_editor',
  'terminal_open',
  'terminal_send',
  'terminal_read',
  'terminal_list',
  'terminal_close',
  'terminal_signal',
  'user_terminal_list',
  'user_terminal_read',
  'job_kill',
  'job_list',
  'job_output',
  'workflow',
  // Browser automation and external messaging.
  'stagehand_act',
  'stagehand_extract',
  'stagehand_navigate',
  'stagehand_observe',
  'stagehand_screenshot',
  'stagehand_tabs',
  'im_history',
  'im_members',
  'im_read',
  'im_read_file',
  'im_read_image',
  'im_reply',
  'im_send',
  'im_send_file',
  // Filesystem and document writes.
  'write',
  'edit',
  'apply_patch',
  'document_convert',
  'document_recalculate',
  'document_render',
  'enter_worktree',
  'exit_worktree',
  // Composition, scheduling, goals, and cross-Session writes.
  'plugin_manager',
  'plugin_market',
  'cordis_inspect',
  'schedule_create',
  'schedule_edit',
  'schedule_list',
  'schedule_view',
  'create_goal',
  'get_goal',
  'update_goal',
  'session_send_message',
  'team_task_create',
  'team_task_get',
  'team_task_list',
  'team_task_update',
  // Delegation and interaction outside the role.
  'subagent',
  'subagent_fork',
  'subagent_oar',
  'list_subagent_models',
  'interrupt_agent',
  'wait_agent',
  'ask_user_question',
  'exit_plan_mode',
  // MCP resources.
  'list_mcp_resources',
  'list_mcp_resource_templates',
  'read_mcp_resource',
  // Read-only tools outside the role's allowlist.
  'read_image',
  'lsp',
  'ralph',
  'list_session',
  'list_workspace',
  'load_workspace_dependencies',
  'session_event_read',
  'session_event_search',
  'session_event_trace',
  'session_search',
  'session_trace',
]

/**
 * The tool names the seven security `/session` entries register: the guarded
 * execution tool, the ledger tools, the finding tool, the evidence tools, the
 * score tools, and the POC tools.
 */
const SECURITY_TOOLS: readonly string[] = [
  'security_exec',
  'security_engagement_open',
  'security_asset_record',
  'security_ledger_query',
  'security_report_export',
  'security_finding_record',
  'security_evidence_record',
  'security_evidence_verify',
  'security_residual_record',
  'security_residual_update',
  'security_evidence_query',
  'security_score_record',
  'security_score_board',
  'security_poc_record',
  'security_poc_search',
  'security_poc_backfill',
]

/**
 * The tool names the guard admits by default: the security tools, the read-only
 * research tools, and the orchestration tools of a commander. A sub-role preset
 * passes its own list without `subagent`.
 */
export const DEFAULT_ALLOWED_TOOLS: readonly string[] = [
  ...SECURITY_TOOLS,
  'read',
  'glob',
  'grep',
  'web_search',
  'web_fetch',
  'skill',
  'subagent',
  'list_agents',
  'send_message',
  'todo_write',
]
