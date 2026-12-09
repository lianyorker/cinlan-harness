/**
 * The `security_finding_record` tool: one authorized finding recorded in the
 * local ledger. The body enforces the authorization itself instead of trusting
 * a listener: it asks `ctx.securityScope` for the decision, and the grant that
 * authorized the call is stored with the finding.
 * @module @cinlan/clh-cinlan-security-finding/src/tool
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision } from '@cinlan/clh-cinlan-security-scope'
import type {} from './index.ts'
import { SecurityFindingError } from './errors.ts'
import { FINDING_SEVERITIES, findingArgsError } from './validate.ts'

/** The tool's name, as the guard declaration and every message use it. */
const TOOL = 'security_finding_record'

/** The guard's denial raised from inside the tool body; it carries the identity the session listener records. */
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
 * The failure one authorization decision means for this tool.
 * @param decision - the decision the guard returned.
 * @returns the error the tool body throws.
 */
function refusal(decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') return new SecurityScopeDeniedError(denialReason(TOOL, decision), decision.code)
  return new SecurityFindingError(
    `Tool "${TOOL}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_FINDING_NOT_GUARDED',
  )
}

/**
 * Define `security_finding_record` for one context.
 * @param ctx - the context carrying `securityFinding`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function findingRecordTool(ctx: Context): ToolDefinition {
  return defineTool({
    name: TOOL,
    description: 'Record one finding of an authorized engagement in the local ledger: what you found, on which target, '
      + 'and how serious it is. Every call must be authorized: an active grant must cover the target and the action class. '
      + 'Each call records a new finding; nothing is merged with an earlier one. "evidenceRefs" holds the ids of the '
      + 'evidence this finding rests on, which the ledger stores without interpreting them. This writes to the local '
      + 'ledger only; it contacts no target.',
    parameters: {
      engagementId: { type: 'string', required: true, description: 'Id of the engagement the finding belongs to.' },
      action: {
        type: 'string',
        enum: ['recon', 'scan', 'exploit', 'lateral'],
        required: true,
        description: 'Class of work that produced this finding: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the finding is about: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      title: { type: 'string', required: true, description: 'Short title naming what was found.' },
      severity: {
        type: 'string',
        enum: FINDING_SEVERITIES,
        required: true,
        description: 'How serious the finding is: info, low, medium, high, or critical.',
      },
      status: { type: 'string', description: 'Lifecycle state of the finding, such as open or confirmed.' },
      evidenceRefs: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ids of the evidence this finding rests on; stored as given.',
      },
      notes: { type: 'string', description: 'Free-text notes about the finding.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          findingId: { type: 'string', required: true },
          engagementId: { type: 'string', required: true },
          target: { type: 'string', required: true },
          title: { type: 'string', required: true },
          severity: { type: 'string', required: true },
          action: { type: 'string', required: true },
          evidenceRefs: { type: 'array', items: { type: 'string' }, required: true },
          createdAt: { type: 'string', required: true },
          grantId: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `finding "${value.title}" (${value.severity}) recorded on ${value.target} in engagement ${value.engagementId}`,
      }],
    },
    async execute(args, exec) {
      const invalid = findingArgsError(args)
      if (invalid !== undefined) throw new SecurityFindingError(invalid, 'SECURITY_FINDING_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that writes.
      const decision = await ctx.securityScope.evaluate({ tool: TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw refusal(decision)

      const finding = await ctx.securityFinding.recordFinding({
        engagementId: args.engagementId,
        target: args.target,
        title: args.title,
        severity: args.severity,
        action: args.action,
        ...args.status === undefined ? {} : { status: args.status },
        ...args.evidenceRefs === undefined ? {} : { evidenceRefs: args.evidenceRefs },
        ...args.notes === undefined ? {} : { notes: args.notes },
        grantId: decision.grantId,
      })
      ctx.logger.info(
        'cinlan-security-finding: tool=security_finding_record engagement="%s" target="%s" action=%s severity=%s grant="%s"',
        finding.engagementId, finding.target, args.action, finding.severity, decision.grantId,
      )
      return {
        findingId: finding.id,
        engagementId: finding.engagementId,
        target: finding.target,
        title: finding.title,
        severity: finding.severity,
        action: finding.action,
        evidenceRefs: [...finding.evidenceRefs],
        createdAt: finding.createdAt,
        grantId: decision.grantId,
      }
    },
  })
}
