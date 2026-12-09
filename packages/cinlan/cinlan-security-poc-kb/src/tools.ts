/**
 * The three POC tools the session entry registers. Each body enforces its own
 * rules: the arguments are checked before anything else, a guarded body asks
 * `ctx.securityScope` for the decision itself instead of trusting a listener,
 * and every write is one service call whose result the model sees.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/tools
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision } from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { SecurityPocKbError } from './errors.ts'
import { backfillArgsError, pocArgsError, POC_KINDS, POC_USE_OUTCOMES, searchArgsError } from './validate.ts'

/** The guarded recording tool's name, as the guard declaration and every message use it. */
const RECORD_TOOL = 'security_poc_record'

/** The guarded backfill tool's name, as the guard declaration and every message use it. */
const BACKFILL_TOOL = 'security_poc_backfill'

/** One hit row of a search answer; `layer` says which fields the row carries. */
const HIT_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    layer: { type: 'string', required: true },
    match: { type: 'string' },
    pocId: { type: 'string' },
    engagementId: { type: 'string' },
    title: { type: 'string' },
    body: { type: 'string' },
    kind: { type: 'string' },
    fingerprint: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    source: { type: 'string' },
    reliability: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workedCount: { type: 'number', required: true },
        failedCount: { type: 'number', required: true },
        lastUsedAt: { type: 'string' },
      },
    },
    updatedAt: { type: 'string' },
    path: { type: 'string' },
    snippet: { type: 'string' },
    truncated: { type: 'boolean' },
    id: { type: 'string' },
    name: { type: 'string' },
    severity: { type: 'string' },
  },
} as const

/** One note row of a search answer: which layer, and why the note exists. */
const NOTE_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    layer: { type: 'string', required: true },
    reason: { type: 'string', required: true },
  },
} as const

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
 * The failure one authorization decision means for a guarded POC tool.
 * @param tool - the tool the model called.
 * @param decision - the decision the guard returned.
 * @returns the error the tool body throws.
 */
function refusal(tool: string, decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') return new SecurityScopeDeniedError(denialReason(tool, decision), decision.code)
  return new SecurityPocKbError(
    `Tool "${tool}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_POC_NOT_GUARDED',
  )
}

/**
 * Define `security_poc_record` for one context.
 * @param ctx - the context carrying `securityPocKb`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function pocRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: RECORD_TOOL,
    description: 'Store one reusable proof of concept, exploit, or template in the local knowledge base, bound to the '
      + 'fingerprint it was written against — the product, version, or banner it applies to. "body" holds the record '
      + 'itself: the request, the payload, or the steps that reproduce the result. Leave "engagementId" out for a record '
      + 'every engagement may reuse. The title, the body, the tags, and the source are redacted before they are stored: '
      + 'hosts, ports, account names, tokens, and hashes become placeholders such as {target_ip}, {target_domain}, '
      + '{port}, {username}, {password}, and {token}, and a value that still looks like a credential is stored as '
      + '{redacted}. Replace those placeholders with the real values of your target when you use the record, and do not '
      + 'expect the stored text to still carry them. "fingerprint" is stored exactly as written so a search can match it, '
      + 'so it must not carry a credential. Every call must be authorized: an active grant must cover the target and the '
      + 'action class. Storing a record proves nothing and runs nothing; use security_poc_backfill after you have used it '
      + 'and have evidence of what happened. This writes to the local ledger only; it contacts no target.',
    parameters: {
      engagementId: { type: 'string', description: 'Id of the engagement this record belongs to; omit it for a record every engagement may reuse.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work this record performs: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host this record applies to: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      title: { type: 'string', required: true, description: 'Short title of what this record does.' },
      body: { type: 'string', required: true, description: 'The record itself: the request, the payload, or the steps that reproduce the result.' },
      kind: { type: 'string', enum: [...POC_KINDS], required: true, description: 'What this record is: a proof of concept, an exploit, or a template.' },
      fingerprint: { type: 'string', required: true, description: 'What the record is bound to, such as the product, version, or banner it was written against.' },
      tags: { type: 'array', items: { type: 'string' }, description: 'Tags that make the record easier to find later.' },
      source: { type: 'string', description: 'Where the record came from, when it did not come from your own work.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          pocId: { type: 'string', required: true },
          engagementId: { type: 'string' },
          title: { type: 'string', required: true },
          kind: { type: 'string', required: true },
          fingerprint: { type: 'string', required: true },
          tags: { type: 'array', items: { type: 'string' }, required: true },
          createdAt: { type: 'string', required: true },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `poc ${value.pocId} recorded: ${value.kind} "${value.title}" bound to fingerprint "${value.fingerprint}"`,
      }],
    },
    async execute(args, exec) {
      const invalid = pocArgsError(args)
      if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: RECORD_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(RECORD_TOOL, decision)

      const written = await ctx.securityPocKb.recordPoc({
        target: args.target,
        title: args.title,
        body: args.body,
        kind: args.kind,
        fingerprint: args.fingerprint,
        grantId: decision.grantId,
        ...args.engagementId === undefined ? {} : { engagementId: args.engagementId },
        ...args.tags === undefined ? {} : { tags: args.tags },
        ...args.source === undefined ? {} : { source: args.source },
      })
      return {
        pocId: written.id,
        title: written.title,
        kind: written.kind,
        fingerprint: args.fingerprint,
        tags: [...written.tags],
        createdAt: written.createdAt,
        grantId: decision.grantId,
        ...written.engagementId === undefined ? {} : { engagementId: written.engagementId },
      }
    },
  })
}

/**
 * Define `security_poc_search` for one context.
 * @param ctx - the context carrying `securityPocKb`.
 * @returns the registry-ready definition.
 */
export function pocSearchTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_poc_search',
    description: 'Search this machine for a proof of concept that fits a target, across three read-only layers: the '
      + 'local knowledge base of records you stored, the playbook files this deployment configured, and the nuclei '
      + 'templates installed here. "fingerprint" matches the records bound to it exactly and is matched as text in the '
      + 'other two layers; "query" is a full-text search of the records and a term search of the other two layers. '
      + 'Every hit names its layer and where it came from, and every library hit carries how often it worked. A layer '
      + 'that could not be read is listed under "skipped" and a layer a bound cut is listed under "truncated". Nothing '
      + 'here contacts a target and nothing here runs a template, so this needs no authorization.',
    parameters: {
      fingerprint: { type: 'string', description: 'The product, version, or banner to find records for.' },
      query: { type: 'string', description: 'Words to search the records and the corpora for.' },
      kind: { type: 'string', enum: [...POC_KINDS], description: 'Restrict the library to one kind of record.' },
      limit: { type: 'number', description: 'Maximum number of hits to return.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          results: { type: 'array', items: HIT_ROW, required: true },
          skipped: { type: 'array', items: NOTE_ROW, required: true },
          truncated: { type: 'array', items: NOTE_ROW, required: true },
        },
      },
      render: (_args, value) => {
        const layers = new Set(value.results.map(hit => hit.layer))
        const notes = [...value.skipped, ...value.truncated].map(note => `${note.layer}: ${note.reason}`)
        return [{
          type: 'text',
          text: `${String(value.results.length)} hit(s) from ${[...layers].join(', ') || 'no layer'}`
            + (notes.length === 0 ? '' : `; ${notes.join('; ')}`),
        }]
      },
    },
    async execute(args) {
      const invalid = searchArgsError(args, ctx.securityPocKb.config.maxResults)
      if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')
      const found = await ctx.securityPocKb.search({
        ...args.fingerprint === undefined ? {} : { fingerprint: args.fingerprint },
        ...args.query === undefined ? {} : { query: args.query },
        ...args.kind === undefined ? {} : { kind: args.kind },
        ...args.limit === undefined ? {} : { limit: args.limit },
      })
      return {
        results: found.results.map((hit) => {
          if (hit.layer === 'playbook') return { ...hit }
          return { ...hit, tags: [...hit.tags] }
        }),
        skipped: found.skipped.map(note => ({ ...note })),
        truncated: found.truncated.map(note => ({ ...note })),
      }
    },
  })
}

/**
 * Define `security_poc_backfill` for one context.
 * @param ctx - the context carrying `securityPocKb`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function pocBackfillTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: BACKFILL_TOOL,
    description: 'Record how one stored proof of concept actually behaved in one engagement, so the next search shows '
      + 'whether it tends to work. "outcome" is what happened: worked, failed, or partial. "evIds" must cite the evidence '
      + 'of this result, and at least one cited row must be "observed" evidence of this engagement that is still active; '
      + 'a use without such evidence is refused. Every call must be authorized: an active grant must cover the target '
      + 'and the action class. This writes to the local ledger only; it contacts no target.',
    parameters: {
      pocId: { type: 'string', required: true, description: 'Id of the stored record you used.' },
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the use belongs to.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work the use performed: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the use acted on: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      outcome: { type: 'string', enum: [...POC_USE_OUTCOMES], required: true, description: 'How the use ended.' },
      evIds: {
        type: 'array',
        items: { type: 'string' },
        required: true,
        description: 'Ids of the evidence this use rests on; at least one must be "observed" and active.',
      },
      notes: { type: 'string', description: 'What made the difference, and anything else worth keeping.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          useId: { type: 'string', required: true },
          pocId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          outcome: { type: 'string', required: true },
          workedCount: { type: 'number', required: true },
          failedCount: { type: 'number', required: true },
          lastUsedAt: { type: 'string' },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `use ${value.useId} recorded: poc ${value.pocId} ${value.outcome}; it has now worked ${String(value.workedCount)} time(s) and failed ${String(value.failedCount)} time(s)`,
      }],
    },
    async execute(args, exec) {
      const invalid = backfillArgsError(args)
      if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: BACKFILL_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(BACKFILL_TOOL, decision)

      const written = await ctx.securityPocKb.backfill({
        pocId: args.pocId,
        engagementId: args.engagementId,
        target: args.target,
        outcome: args.outcome,
        evIds: args.evIds,
        grantId: decision.grantId,
        ...args.notes === undefined ? {} : { notes: args.notes },
      })
      ctx.logger.info(
        'cinlan-security-poc-kb: tool=security_poc_backfill poc="%s" engagement="%s" target="%s" action=%s outcome=%s grant="%s"',
        args.pocId, args.engagementId, args.target, args.action, args.outcome, decision.grantId,
      )
      return {
        useId: written.use.id,
        pocId: written.poc.id,
        engagementId: written.use.engagementId,
        outcome: written.use.outcome,
        workedCount: written.poc.workedCount,
        failedCount: written.poc.failedCount,
        grantId: decision.grantId,
        ...written.poc.lastUsedAt === undefined ? {} : { lastUsedAt: written.poc.lastUsedAt },
      }
    },
  })
}
