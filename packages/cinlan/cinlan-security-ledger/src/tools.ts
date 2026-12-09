/**
 * The four ledger tools the session entry registers. Each body enforces its own
 * rules: the arguments are checked before anything else, a guarded body asks
 * `ctx.securityScope` for the decision itself instead of trusting a listener,
 * and every write is one ledger call whose result the model sees.
 * @module @cinlan/clh-cinlan-security-ledger/src/tools
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision } from '@cinlan/clh-cinlan-security-scope'
import type { AssetRecord, EngagementRecord, FindingRecord } from '@cinlan/clh-cinlan-security-store/types'
import type {} from './index.ts'
import { SecurityLedgerError } from './errors.ts'
import { ENGAGEMENT_SCOPES, assetArgsError, engagementArgsError, queryArgsError, reportArgsError } from './validate.ts'

/** The guarded tool's name, as the guard declaration and every message use it. */
const ASSET_TOOL = 'security_asset_record'

/** One engagement row of a query answer. */
const ENGAGEMENT_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    name: { type: 'string', required: true },
    status: { type: 'string', required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    scope: { type: 'string' },
  },
} as const

/** One asset row of a query answer. */
const ASSET_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    engagementId: { type: 'string', required: true },
    target: { type: 'string', required: true },
    kind: { type: 'string', required: true },
    ports: { type: 'array', items: { type: 'string' }, required: true },
    firstSeen: { type: 'string', required: true },
    lastSeen: { type: 'string', required: true },
    fingerprint: { type: 'string' },
    priority: { type: 'string' },
    status: { type: 'string' },
    notes: { type: 'string' },
    grantId: { type: 'string' },
  },
} as const

/** One finding row of a query answer. */
const FINDING_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    engagementId: { type: 'string', required: true },
    target: { type: 'string', required: true },
    title: { type: 'string', required: true },
    severity: { type: 'string', required: true },
    action: { type: 'string', required: true },
    evidenceRefs: { type: 'array', items: { type: 'string' }, required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    status: { type: 'string' },
    notes: { type: 'string' },
    grantId: { type: 'string' },
  },
} as const

/**
 * One ledger record as the query answer carries it.
 * @param item - the record the ledger returned.
 * @returns the row, with its array fields copied so the answer is plain JSON.
 */
function queryRow(item: EngagementRecord | AssetRecord | FindingRecord) {
  if ('severity' in item) return { ...item, evidenceRefs: [...item.evidenceRefs] }
  if ('ports' in item) return { ...item, ports: [...item.ports] }
  return { ...item }
}

/** The guard's denial raised from inside a tool body; it carries the identity the session listener records. */
class SecurityScopeDeniedError extends HarnessError {
  /**
   * @param message - the guard's model-facing reason.
   * @param code - the guard's stable denial code.
   */
  constructor(message: string, code: string) {
    super(message, code)
    this.name = 'SecurityScopeDeniedError'
  }
}

/**
 * The failure one authorization decision means for a guarded ledger tool.
 * @param tool - the tool the model called.
 * @param decision - the decision the guard returned.
 * @returns the error the tool body throws.
 */
function refusal(tool: string, decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') return new SecurityScopeDeniedError(denialReason(tool, decision), decision.code)
  return new SecurityLedgerError(
    `Tool "${tool}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_LEDGER_NOT_GUARDED',
  )
}

/**
 * Define `security_engagement_open` for one context.
 * @param ctx - the context carrying `securityLedger`.
 * @returns the registry-ready definition.
 */
export function engagementOpenTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_engagement_open',
    description: 'Open one security-research engagement in the local ledger. An engagement is the record every asset, '
      + 'finding, and report of one authorized piece of work belongs to, so open it before recording anything against it. '
      + 'The id names the engagement everywhere else and doubles as the report directory name: use 1 to 64 lowercase '
      + 'letters, digits, dots, underscores, or hyphens, starting with a letter or a digit. Opening an id that already '
      + 'exists fails; record against the engagement that exists, or open a new one under a different id. The scope says '
      + 'where the engagement\'s targets live: external, lab, self-owned, or loopback.',
    parameters: {
      id: {
        type: 'string',
        required: true,
        description: 'Engagement identity: 1 to 64 lowercase letters, digits, dots, underscores, or hyphens, starting with a letter or a digit.',
      },
      name: { type: 'string', required: true, description: 'Short display name of the engagement.' },
      scope: {
        type: 'string',
        enum: ENGAGEMENT_SCOPES,
        required: true,
        description: 'Where the engagement\'s targets live: external, lab, self-owned, or loopback.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          engagementId: { type: 'string' },
          name: { type: 'string' },
          scope: { type: 'string' },
          status: { type: 'string' },
          createdAt: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `engagement ${value.engagementId} (${value.name}) is open; scope ${value.scope}; status ${value.status}`,
      }],
    },
    async execute(args) {
      const invalid = engagementArgsError(args)
      if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
      const engagement = await ctx.securityLedger.openEngagement(args)
      ctx.logger.info('cinlan-security-ledger: tool=security_engagement_open engagement="%s" scope=%s', engagement.id, args.scope)
      return {
        engagementId: engagement.id,
        name: engagement.name,
        scope: args.scope,
        status: engagement.status,
        createdAt: engagement.createdAt,
      }
    },
  })
}

/**
 * Define `security_asset_record` for one context.
 * @param ctx - the context carrying `securityLedger`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function assetRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: ASSET_TOOL,
    description: 'Record one asset of an authorized engagement in the local ledger: a target you observed — a host, a '
      + 'service, or a web application — with the ports you saw on it. Recording the same target and kind again updates '
      + 'that asset: its last-seen time moves, its ports merge with the ones already recorded, and the fields you pass '
      + 'replace the recorded ones. Every call must be authorized: an active grant must cover the target and the action '
      + 'class. This writes to the local ledger only; it contacts no target.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the asset belongs to.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work that produced this observation: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the asset names: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      kind: { type: 'string', required: true, description: 'Category of the asset, such as host, service, or web.' },
      ports: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ports observed on this call, each written as "<port>/<protocol>", for example "443/tcp".',
      },
      fingerprint: { type: 'string', description: 'What identified the asset, such as a banner or a product version.' },
      priority: { type: 'string', description: 'How important this asset is to the engagement.' },
      status: { type: 'string', description: 'Lifecycle state of the asset in this engagement.' },
      notes: { type: 'string', description: 'Free-text notes about the asset.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          assetId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          target: { type: 'string', required: true },
          kind: { type: 'string', required: true },
          ports: { type: 'array', items: { type: 'string' }, required: true },
          firstSeen: { type: 'string', required: true },
          lastSeen: { type: 'string', required: true },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `asset ${value.target} (${value.kind}) recorded in engagement ${value.engagementId}; ports: ${value.ports.join(', ') || 'none'}`,
      }],
    },
    async execute(args, exec) {
      const invalid = assetArgsError(args)
      if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: ASSET_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(ASSET_TOOL, decision)

      const asset = await ctx.securityLedger.recordAsset({
        engagementId: args.engagementId,
        target: args.target,
        kind: args.kind,
        ...args.ports === undefined ? {} : { ports: args.ports },
        ...args.fingerprint === undefined ? {} : { fingerprint: args.fingerprint },
        ...args.priority === undefined ? {} : { priority: args.priority },
        ...args.status === undefined ? {} : { status: args.status },
        ...args.notes === undefined ? {} : { notes: args.notes },
        grantId: decision.grantId,
      })
      ctx.logger.info(
        'cinlan-security-ledger: tool=security_asset_record engagement="%s" target="%s" action=%s grant="%s"',
        asset.engagementId, asset.target, args.action, decision.grantId,
      )
      return {
        assetId: asset.id,
        engagementId: asset.engagementId,
        target: asset.target,
        kind: asset.kind,
        ports: [...asset.ports],
        firstSeen: asset.firstSeen,
        lastSeen: asset.lastSeen,
        grantId: decision.grantId,
      }
    },
  })
}

/**
 * Define `security_ledger_query` for one context.
 * @param ctx - the context carrying `securityLedger`.
 * @returns the registry-ready definition.
 */
export function ledgerQueryTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_ledger_query',
    description: 'Read the local security ledger: the engagements, the assets of one engagement, or the findings of one '
      + 'engagement. The listing is bounded: pass "limit" to choose the page size and "cursor" to continue a previous '
      + 'page; the answer carries the next cursor while more rows exist, and a listing that fits one page carries none. '
      + 'This reads this machine\'s ledger only and never contacts a target, so it needs no authorization.',
    parameters: {
      kind: {
        type: 'string',
        enum: ['engagements', 'assets', 'findings'],
        required: true,
        description: 'Which listing to answer: engagements, assets, or findings.',
      },
      engagementId: {
        type: 'string',
        description: 'Engagement to read. Required for the assets and findings listings; ignored for engagements.',
      },
      limit: { type: 'number', description: 'Maximum number of rows one page returns.' },
      cursor: { type: 'string', description: 'Cursor a previous page of the same listing returned.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: ['engagements', 'assets', 'findings'], required: true },
          items: { type: 'array', items: { oneOf: [ENGAGEMENT_ROW, ASSET_ROW, FINDING_ROW] }, required: true },
          nextCursor: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `${String(value.items.length)} ${value.kind} row(s)`
          + (value.nextCursor === undefined ? '' : `; more rows follow, continue with cursor ${value.nextCursor}`),
      }],
    },
    async execute(args) {
      const invalid = queryArgsError(args)
      if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
      const page = await ctx.securityLedger.query(args)
      return {
        kind: args.kind,
        items: page.items.map(queryRow),
        ...page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor },
      }
    },
  })
}

/**
 * Define `security_report_export` for one context.
 * @param ctx - the context carrying `securityLedger`.
 * @returns the registry-ready definition.
 */
export function reportExportTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_report_export',
    description: 'Write the Markdown report of one engagement to a file under the security reports directory of this '
      + 'machine\'s Harness home, and return that file\'s path. The report lists a finding only when it is confirmed or '
      + 'exploited and at least medium; pass "all" to list every recorded finding, which marks the report as a self-check '
      + 'rather than a deliverable. Pass "remediation" with the fixes your findings call for; without it the report says '
      + 'none was provided. The report lists references only and never a secret value. It is only written to disk: to hand '
      + 'it to the user, call the present tool with the returned path.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement to report on.' },
      all: { type: 'boolean', description: 'True to list every recorded finding; the report then says it is a self-check.' },
      remediation: {
        type: 'array',
        items: { type: 'string' },
        description: 'One sentence per fix the findings call for; the report writes them in its remediation section.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string' },
          bytes: { type: 'number' },
          truncated: { type: 'boolean' },
          all: { type: 'boolean' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `report written to ${value.path} (${String(value.bytes)} bytes`
          + (value.truncated ? ', cut at the size limit' : '')
          + (value.all ? ', self-check with every finding' : '')
          + '); present that path to the user to hand the report over',
      }],
    },
    async execute(args) {
      const invalid = reportArgsError(args.engagementId)
      if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
      const report = await ctx.securityLedger.exportReport(args.engagementId, {
        ...args.all === undefined ? {} : { all: args.all },
        ...args.remediation === undefined ? {} : { remediation: args.remediation },
      })
      ctx.logger.info(
        'cinlan-security-ledger: tool=security_report_export engagement="%s" path="%s" bytes=%d truncated=%s all=%s',
        args.engagementId, report.path, report.bytes, String(report.truncated), String(report.all),
      )
      return { path: report.path, bytes: report.bytes, truncated: report.truncated, all: report.all }
    },
  })
}
