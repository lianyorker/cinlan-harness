/**
 * The five evidence tools the session entry registers. Each body enforces its
 * own rules: the arguments are checked before anything else, a guarded body asks
 * `ctx.securityScope` for the decision itself instead of trusting a listener,
 * and every write is one evidence-service call whose result the model sees.
 * @module @cinlan/clh-cinlan-security-evidence/src/tools
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision } from '@cinlan/clh-cinlan-security-scope'
import type { EvidenceRecord, ResidualUnknownRecord } from '@cinlan/clh-cinlan-security-store/types'
import type {} from './index.ts'
import { SecurityEvidenceError } from './errors.ts'
import {
  EVIDENCE_CONFIDENCES, EVIDENCE_QUERY_KINDS, EVIDENCE_SOURCES, EVIDENCE_STATUSES, EVIDENCE_VERDICTS,
  RESIDUAL_SEVERITIES, RESIDUAL_STATUSES, evidenceArgsError, queryArgsError, residualArgsError, residualUpdateArgsError,
  verifyArgsError,
} from './validate.ts'

/** The guarded recording tool's name, as the guard declaration and every message use it. */
const RECORD_TOOL = 'security_evidence_record'

/** The guarded verification tool's name, as the guard declaration and every message use it. */
const VERIFY_TOOL = 'security_evidence_verify'

/** One evidence row of a query answer. */
const EVIDENCE_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', required: true },
    engagementId: { type: 'string', required: true },
    target: { type: 'string', required: true },
    operation: { type: 'string', required: true },
    parameters: { type: 'string', required: true },
    result: { type: 'string', required: true },
    confidence: { type: 'string', required: true },
    source: { type: 'string', required: true },
    supportingEvIds: { type: 'array', items: { type: 'string' }, required: true },
    status: { type: 'string', required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    authority: { type: 'string' },
    limitations: { type: 'string' },
    verifiedResult: { type: 'string' },
    grantId: { type: 'string' },
  },
} as const

/** One residual unknown row of a query answer. */
const RESIDUAL_ROW = {
  type: 'object',
  additionalProperties: false,
  properties: {
    unkId: { type: 'string', required: true },
    engagementId: { type: 'string', required: true },
    question: { type: 'string', required: true },
    domain: { type: 'string', required: true },
    status: { type: 'string', required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    severity: { type: 'string' },
    requiredAuthority: { type: 'string' },
    requiredConfidence: { type: 'string' },
    recommendedProbe: { type: 'string' },
  },
} as const

/**
 * One ledger record as the query answer carries it.
 * @param item - the record the service returned.
 * @returns the row, with its array fields copied so the answer is plain JSON.
 */
function queryRow(item: EvidenceRecord | ResidualUnknownRecord) {
  if ('unkId' in item) return { ...item }
  return { ...item, supportingEvIds: [...item.supportingEvIds] }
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
 * The failure one authorization decision means for a guarded evidence tool.
 * @param tool - the tool the model called.
 * @param decision - the decision the guard returned.
 * @returns the error the tool body throws.
 */
function refusal(tool: string, decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') return new SecurityScopeDeniedError(denialReason(tool, decision), decision.code)
  return new SecurityEvidenceError(
    `Tool "${tool}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_EVIDENCE_NOT_GUARDED',
  )
}

/**
 * Define `security_evidence_record` for one context.
 * @param ctx - the context carrying `securityEvidence`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function evidenceRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: RECORD_TOOL,
    description: 'Record one piece of evidence of an authorized engagement in the local ledger: the operation you ran, the '
      + 'parameters it ran with, and the result it produced, with the confidence this evidence deserves. "claimed" is what '
      + 'someone reported without your own check, "inferred" is a guess, "derived" follows from evidence you already '
      + 'confirmed, and "observed" is what your own check confirmed. Only "claimed" and "inferred" evidence can be upgraded '
      + 'to "observed" later by security_evidence_verify, so record what you have now and verify it after you check. Hosts, '
      + 'ports, account names, tokens, and hashes in the text you pass are replaced by placeholders before the ledger stores '
      + 'them, and a value that still looks like a credential is dropped whole. Every call must be authorized: an active grant '
      + 'must cover the target and the action class. Recording the same evidence again returns the evidence the ledger '
      + 'already holds. This writes to the local ledger only; it contacts no target.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the evidence belongs to.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work that produced this evidence: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the evidence is about: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      operation: { type: 'string', required: true, description: 'The operation this evidence records, such as a scan or a request replay.' },
      parameters: { type: 'string', required: true, description: 'The parameters the operation ran with.' },
      result: { type: 'string', required: true, description: 'The result the operation produced.' },
      confidence: {
        type: 'string',
        enum: EVIDENCE_CONFIDENCES,
        required: true,
        description: 'How far this evidence may be trusted: claimed, observed, derived, or inferred.',
      },
      source: {
        type: 'string',
        enum: EVIDENCE_SOURCES,
        required: true,
        description: 'Where this evidence came from: tool-output, db-record, subagent-report, operator-note, or inference.',
      },
      authority: { type: 'string', description: 'What backs this evidence, when the source alone does not say it.' },
      limitations: { type: 'string', description: 'What this evidence does not show.' },
      supportingEvIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ids of the evidence this one rests on; each must already be recorded in the same engagement.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          evidenceId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          target: { type: 'string', required: true },
          confidence: { type: 'string', required: true },
          source: { type: 'string', required: true },
          status: { type: 'string', required: true },
          duplicate: { type: 'boolean', required: true },
          createdAt: { type: 'string', required: true },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `evidence ${value.evidenceId} (${value.confidence}, ${value.source}) on ${value.target} in engagement ${value.engagementId}`
          + (value.duplicate ? '; the ledger already held this evidence' : ''),
      }],
    },
    async execute(args, exec) {
      const invalid = evidenceArgsError(args)
      if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: RECORD_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(RECORD_TOOL, decision)

      const written = await ctx.securityEvidence.recordEvidence({
        engagementId: args.engagementId,
        target: args.target,
        operation: args.operation,
        parameters: args.parameters,
        result: args.result,
        confidence: args.confidence,
        source: args.source,
        ...args.authority === undefined ? {} : { authority: args.authority },
        ...args.limitations === undefined ? {} : { limitations: args.limitations },
        ...args.supportingEvIds === undefined ? {} : { supportingEvIds: args.supportingEvIds },
        grantId: decision.grantId,
      })
      ctx.logger.info(
        'cinlan-security-evidence: tool=security_evidence_record engagement="%s" target="%s" action=%s confidence=%s duplicate=%s grant="%s"',
        written.record.engagementId, written.record.target, args.action, written.record.confidence,
        String(written.duplicate), decision.grantId,
      )
      return {
        evidenceId: written.record.id,
        engagementId: written.record.engagementId,
        target: written.record.target,
        confidence: written.record.confidence,
        source: written.record.source,
        status: written.record.status,
        duplicate: written.duplicate,
        createdAt: written.record.createdAt,
        grantId: decision.grantId,
      }
    },
  })
}

/**
 * Define `security_evidence_verify` for one context.
 * @param ctx - the context carrying `securityEvidence`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function evidenceVerifyTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: VERIFY_TOOL,
    description: 'Verify one recorded evidence with a check of your own and record what that check produced. "confirm" upgrades '
      + 'a "claimed" or "inferred" evidence to observed: the ledger keeps the claim and adds the observed evidence beside it. '
      + '"contradict" marks the evidence overturned because your check showed the opposite. The "target" must be the host the '
      + 'evidence is about. Every call must be authorized: an active grant must cover the target and the action class. The '
      + 'verified result is redacted like every other text the ledger stores. This writes to the local ledger only; it contacts '
      + 'no target.',
    parameters: {
      evidenceId: { type: 'string', required: true, description: 'Id of the evidence you checked.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work your check performed: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the evidence is about: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      verdict: {
        type: 'string',
        enum: EVIDENCE_VERDICTS,
        required: true,
        description: 'What your check found: confirm when it showed the evidence holds, contradict when it showed the opposite.',
      },
      verifiedResult: { type: 'string', required: true, description: 'What your own check produced.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          evidenceId: { type: 'string', required: true },
          verdict: { type: 'string', required: true },
          confidence: { type: 'string', required: true },
          status: { type: 'string', required: true },
          verificationId: { type: 'string', required: true },
          observationId: { type: 'string' },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `evidence ${value.evidenceId} is ${value.verdict === 'confirm' ? 'confirmed' : 'contradicted'}`
          + (value.observationId === undefined ? '' : `; observed as ${value.observationId}`),
      }],
    },
    async execute(args, exec) {
      const invalid = verifyArgsError(args)
      if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: VERIFY_TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(VERIFY_TOOL, decision)

      const verified = await ctx.securityEvidence.verifyEvidence({
        evidenceId: args.evidenceId,
        target: args.target,
        verdict: args.verdict,
        verifiedResult: args.verifiedResult,
        grantId: decision.grantId,
      })
      ctx.logger.info(
        'cinlan-security-evidence: tool=security_evidence_verify engagement="%s" target="%s" action=%s verdict=%s grant="%s"',
        verified.record.engagementId, verified.record.target, args.action, args.verdict, decision.grantId,
      )
      return {
        evidenceId: verified.record.id,
        verdict: verified.verification.verdict,
        confidence: verified.record.confidence,
        status: verified.record.status,
        verificationId: verified.verification.id,
        ...verified.observation === undefined ? {} : { observationId: verified.observation.id },
        grantId: decision.grantId,
      }
    },
  })
}

/**
 * Define `security_residual_record` for one context.
 * @param ctx - the context carrying `securityEvidence`.
 * @returns the registry-ready definition.
 */
export function residualRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_residual_record',
    description: 'Record one question this engagement has not answered with evidence yet: what is still unknown, which area it '
      + 'belongs to, how serious it is, what kind of evidence would answer it, and the probe you would run next. Recording the '
      + 'same question again returns the question the ledger already holds. The text you pass is redacted before the ledger '
      + 'stores it. This writes to the local ledger only; it contacts no target, so it needs no authorization.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the question belongs to.' },
      question: { type: 'string', required: true, description: 'The question the engagement still has to answer.' },
      domain: { type: 'string', required: true, description: 'The area the question belongs to, such as internal-recon or web.' },
      severity: {
        type: 'string',
        enum: RESIDUAL_SEVERITIES,
        description: 'How serious the question is: low, medium, high, or critical.',
      },
      requiredAuthority: { type: 'string', description: 'What kind of source an answer has to come from.' },
      requiredConfidence: {
        type: 'string',
        enum: EVIDENCE_CONFIDENCES,
        description: 'The confidence an answer needs before the question can be closed.',
      },
      recommendedProbe: { type: 'string', description: 'The probe you would run next to answer the question.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          unkId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          status: { type: 'string', required: true },
          duplicate: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `question ${value.unkId} (${value.status}) in engagement ${value.engagementId}`
          + (value.duplicate ? '; the ledger already held this question' : ''),
      }],
    },
    async execute(args) {
      const invalid = residualArgsError(args)
      if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
      const written = await ctx.securityEvidence.recordResidualUnknown({
        engagementId: args.engagementId,
        question: args.question,
        domain: args.domain,
        ...args.severity === undefined ? {} : { severity: args.severity },
        ...args.requiredAuthority === undefined ? {} : { requiredAuthority: args.requiredAuthority },
        ...args.requiredConfidence === undefined ? {} : { requiredConfidence: args.requiredConfidence },
        ...args.recommendedProbe === undefined ? {} : { recommendedProbe: args.recommendedProbe },
      })
      ctx.logger.info(
        'cinlan-security-evidence: tool=security_residual_record engagement="%s" duplicate=%s',
        written.record.engagementId, String(written.duplicate),
      )
      return {
        unkId: written.record.unkId,
        engagementId: written.record.engagementId,
        status: written.record.status,
        duplicate: written.duplicate,
      }
    },
  })
}

/**
 * Define `security_residual_update` for one context.
 * @param ctx - the context carrying `securityEvidence`.
 * @returns the registry-ready definition.
 */
export function residualUpdateTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_residual_update',
    description: 'Move one recorded question to another state: investigating while you work on it, blocked while something stops '
      + 'you, contradicted when the question turned out to rest on a wrong assumption, resolved when evidence answered it, or '
      + 'withdrawn when it no longer matters. A question that was resolved or withdrawn cannot be reopened; record a new '
      + 'question instead. This writes to the local ledger only; it contacts no target, so it needs no authorization.',
    parameters: {
      unkId: { type: 'string', required: true, description: 'Id of the question you are updating.' },
      status: {
        type: 'string',
        enum: RESIDUAL_STATUSES,
        required: true,
        description: 'The state the question is in now: open, investigating, blocked, contradicted, resolved, or withdrawn.',
      },
      recommendedProbe: { type: 'string', description: 'The probe you would run next; it replaces the recorded one.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          unkId: { type: 'string', required: true },
          status: { type: 'string', required: true },
          recommendedProbe: { type: 'string' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `question ${value.unkId} is now ${value.status}`
          + (value.recommendedProbe === undefined ? '' : `; next probe: ${value.recommendedProbe}`),
      }],
    },
    async execute(args) {
      const invalid = residualUpdateArgsError(args)
      if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
      const updated = await ctx.securityEvidence.updateResidualUnknown({
        unkId: args.unkId,
        status: args.status,
        ...args.recommendedProbe === undefined ? {} : { recommendedProbe: args.recommendedProbe },
      })
      ctx.logger.info('cinlan-security-evidence: tool=security_residual_update status=%s', updated.status)
      return {
        unkId: updated.unkId,
        status: updated.status,
        ...updated.recommendedProbe === undefined ? {} : { recommendedProbe: updated.recommendedProbe },
      }
    },
  })
}

/**
 * Define `security_evidence_query` for one context.
 * @param ctx - the context carrying `securityEvidence`.
 * @returns the registry-ready definition.
 */
export function evidenceQueryTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: 'security_evidence_query',
    description: 'Read the evidence or the open questions of one engagement from the local ledger. The listing is bounded: pass '
      + '"limit" to choose the page size and "cursor" to continue a previous page; the answer carries the next cursor while more '
      + 'rows exist, and a listing that fits one page carries none. "status" narrows the listing to one state: active or '
      + 'contradicted for evidence, and the six question states for open questions. This reads this machine\'s ledger only and '
      + 'never contacts a target, so it needs no authorization.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement to read.' },
      kind: {
        type: 'string',
        enum: EVIDENCE_QUERY_KINDS,
        required: true,
        description: 'Which listing to answer: evidence or residual.',
      },
      status: {
        type: 'string',
        enum: [...EVIDENCE_STATUSES, ...RESIDUAL_STATUSES],
        description: 'State to list; every state is listed when it is absent.',
      },
      limit: { type: 'number', description: 'Maximum number of rows one page returns.' },
      cursor: { type: 'string', description: 'Cursor a previous page of the same listing returned.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', enum: EVIDENCE_QUERY_KINDS, required: true },
          items: { type: 'array', items: { oneOf: [EVIDENCE_ROW, RESIDUAL_ROW] }, required: true },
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
      if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
      const page = await ctx.securityEvidence.query({
        engagementId: args.engagementId,
        kind: args.kind,
        ...args.status === undefined ? {} : { status: args.status },
        ...args.limit === undefined ? {} : { limit: args.limit },
        ...args.cursor === undefined ? {} : { cursor: args.cursor },
      })
      return {
        kind: args.kind,
        items: page.items.map(queryRow),
        ...page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor },
      }
    },
  })
}
