/**
 * Host service behind the security evidence ledger: recording and verifying
 * evidence, recording and moving residual unknowns, and answering one bounded
 * query over either. The service owns no storage of its own — every row lives
 * in the ledger database `ctx.securityStore` owns — and it registers no tool
 * and no `tools/pre-execute` listener: only the session entry offers the model
 * the five evidence tools.
 *
 * Every free-text field is redacted here, in the operation that writes, so no
 * caller can store a host, an account, a token, or a hash in clear. The
 * `target` column stays in clear because it is the ledger's subject.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-evidence
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { brandString } from '@cinlan/clh-brand'
import { assertNever } from '@cinlan/clh-util-values'
import type {} from '@cinlan/clh-cinlan-security-store'
import type { LedgerCursor } from '@cinlan/clh-cinlan-security-store/types'
import { SecurityEvidenceError } from './errors.ts'
import { compileRedactRules, redactValue } from './redact.ts'
import type { CompiledRedactRule, RedactRule } from './redact.ts'
import {
  evidenceArgsError, isEvidenceStatus, isResidualStatus, queryArgsError, residualArgsError, residualUpdateArgsError,
  verifyArgsError,
} from './validate.ts'
import type {
  EvidenceQuery, EvidenceQueryResult, EvidenceVerify, EvidenceVerificationResult, EvidenceWrite, EvidenceWriteResult,
  ResidualUnknownRecord, ResidualUnknownWriteResult, ResidualUpdate, ResidualWrite,
} from './types.ts'

export type * from './types.ts'
export type { SecurityEvidenceErrorCode } from './errors.ts'
export type { CompiledRedactRule, RedactRule, Redaction } from './redact.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the evidence records, the residual unknowns, and the redaction every write passes through. */
    securityEvidence: CinlanSecurityEvidence
  }
}

/** The bounds and the extra redaction rules this package applies to every write. */
export interface Config {
  /** Maximum size of one text field in bytes; a longer field is refused. */
  readonly maxFieldBytes: number
  /** Maximum number of supporting evidence ids one record may name. */
  readonly maxSupportingEvIds: number
  /** Extra redaction rules the deployment declares; the built-in rules always run. */
  readonly redactPatterns: readonly RedactRule[]
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  maxFieldBytes?: number
  maxSupportingEvIds?: number
  redactPatterns?: RedactRule[]
}

/**
 * The evidence domain's owner. Every method validates its own arguments and
 * redacts its own text in the operation that writes, so a caller that bypasses
 * the tools cannot store a record the tools would refuse or a value they would
 * redact.
 */
export class CinlanSecurityEvidence extends Service {
  /** The ledger database this service writes. */
  static inject = ['securityStore']

  /** Schema for {@link Config}. */
  static Config = z.object({
    maxFieldBytes: z.number().step(1).min(1).default(65_536),
    maxSupportingEvIds: z.number().step(1).min(1).default(50),
    redactPatterns: z.array(z.object({
      pattern: z.string().required(),
      placeholder: z.string().required(),
    })).default([]),
  }) as z<ConfigInput, Config>

  /** The deployment rules, compiled once for this instance. */
  private readonly rules: readonly CompiledRedactRule[]

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved bounds and deployment redaction rules.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_REDACT_RULE_INVALID` when a deployment rule cannot be compiled.
   */
  constructor(ctx: Context, readonly config: Config) {
    super(ctx, 'securityEvidence')
    this.rules = compileRedactRules(config.redactPatterns)
  }

  /**
   * Record one evidence row. Recording the same evidence again returns the row
   * the ledger already holds.
   * @param input - the engagement, target, semantic fields, and the fields the call carries.
   * @returns the stored row and whether the ledger already held it.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_INVALID_ARGS` for an unusable argument and
   * `SECURITY_EVIDENCE_TOO_LARGE` for a field or a supporting-id list beyond the configured bound.
   */
  async recordEvidence(input: EvidenceWrite): Promise<EvidenceWriteResult> {
    const invalid = evidenceArgsError(input)
    if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
    const supportingEvIds = input.supportingEvIds ?? []
    if (supportingEvIds.length > this.config.maxSupportingEvIds) {
      throw new SecurityEvidenceError(
        `The evidence names ${String(supportingEvIds.length)} supporting evidence ids, more than the `
        + `${String(this.config.maxSupportingEvIds)} one record may name. Record the evidence the ids point at, or name the few that carry the conclusion.`,
        'SECURITY_EVIDENCE_TOO_LARGE',
      )
    }
    return this.ctx.securityStore.recordEvidence({
      engagementId: input.engagementId,
      target: input.target,
      operation: this.redact('operation', input.operation),
      parameters: this.redact('parameters', input.parameters),
      result: this.redact('result', input.result),
      confidence: input.confidence,
      source: input.source,
      ...input.authority === undefined ? {} : { authority: this.redact('authority', input.authority) },
      ...input.limitations === undefined ? {} : { limitations: this.redact('limitations', input.limitations) },
      ...supportingEvIds.length === 0 ? {} : { supportingEvIds },
      ...input.grantId === undefined ? {} : { grantId: input.grantId },
      createdAt: new Date().toISOString(),
    })
  }

  /**
   * Verify one evidence row: `confirm` upgrades a claim to observed, and
   * `contradict` marks the row overturned.
   * @param input - the evidence, the target the caller acts on, the verdict, and the verified result.
   * @returns the verified row, the observed row a `confirm` added, and the audit row.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_INVALID_ARGS` for an unusable argument and
   * `SECURITY_EVIDENCE_TOO_LARGE` for a verified result beyond the configured bound.
   */
  async verifyEvidence(input: EvidenceVerify): Promise<EvidenceVerificationResult> {
    const invalid = verifyArgsError(input)
    if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
    return this.ctx.securityStore.verifyEvidence({
      evidenceId: input.evidenceId,
      target: input.target,
      verdict: input.verdict,
      verifiedResult: this.redact('verifiedResult', input.verifiedResult),
      ...input.grantId === undefined ? {} : { grantId: input.grantId },
      at: new Date().toISOString(),
    })
  }

  /**
   * Record one residual unknown. Recording the same question again returns the
   * row the ledger already holds.
   * @param input - the engagement, question, domain, and the fields the call carries.
   * @returns the stored row and whether the ledger already held it.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_INVALID_ARGS` for an unusable argument and
   * `SECURITY_EVIDENCE_TOO_LARGE` for a field beyond the configured bound.
   */
  async recordResidualUnknown(input: ResidualWrite): Promise<ResidualUnknownWriteResult> {
    const invalid = residualArgsError(input)
    if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
    return this.ctx.securityStore.recordResidualUnknown({
      engagementId: input.engagementId,
      question: this.redact('question', input.question),
      domain: this.redact('domain', input.domain),
      ...input.severity === undefined ? {} : { severity: input.severity },
      ...input.requiredAuthority === undefined ? {} : { requiredAuthority: this.redact('requiredAuthority', input.requiredAuthority) },
      ...input.requiredConfidence === undefined ? {} : { requiredConfidence: input.requiredConfidence },
      ...input.recommendedProbe === undefined ? {} : { recommendedProbe: this.redact('recommendedProbe', input.recommendedProbe) },
      createdAt: new Date().toISOString(),
    })
  }

  /**
   * Move one residual unknown to another lifecycle state.
   * @param input - the question, the state to record, and the probe to recommend.
   * @returns the stored row after the update.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_INVALID_ARGS` for an unusable argument and
   * `SECURITY_EVIDENCE_TOO_LARGE` for a probe beyond the configured bound.
   */
  async updateResidualUnknown(input: ResidualUpdate): Promise<ResidualUnknownRecord> {
    const invalid = residualUpdateArgsError(input)
    if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
    return this.ctx.securityStore.updateResidualUnknown({
      unkId: input.unkId,
      status: input.status,
      ...input.recommendedProbe === undefined ? {} : { recommendedProbe: this.redact('recommendedProbe', input.recommendedProbe) },
      updatedAt: new Date().toISOString(),
    })
  }

  /**
   * Answer one bounded query over the evidence or the residual unknowns of one
   * engagement.
   * @param input - the listing, the engagement, the state filter, the page size, and the cursor.
   * @returns one page of the requested listing.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_INVALID_ARGS` for an unusable engagement, listing, state, or limit.
   */
  async query(input: EvidenceQuery): Promise<EvidenceQueryResult> {
    const invalid = queryArgsError(input)
    if (invalid !== undefined) throw new SecurityEvidenceError(invalid, 'SECURITY_EVIDENCE_INVALID_ARGS')
    const store = this.ctx.securityStore
    const page = {
      ...input.limit === undefined ? {} : { limit: input.limit },
      ...input.cursor === undefined ? {} : { cursor: brandString<LedgerCursor>(input.cursor) },
    }
    const status = input.status
    switch (input.kind) {
      case 'evidence':
        return store.listEvidence(input.engagementId, { ...page, ...status !== undefined && isEvidenceStatus(status) ? { status } : {} })
      case 'residual':
        return store.listResidualUnknowns(input.engagementId, {
          ...page,
          ...status !== undefined && isResidualStatus(status) ? { status } : {},
        })
      default:
        return assertNever(input.kind, 'evidence query kind')
    }
  }

  /**
   * Redact one text field and refuse it when it is larger than the configured bound.
   * @param field - the field the value belongs to, named in the refusal and in the log line.
   * @param value - the text the caller wants to store.
   * @returns the text to store.
   * @throws {SecurityEvidenceError} `SECURITY_EVIDENCE_TOO_LARGE` when the value is larger than the bound.
   */
  private redact(field: string, value: string): string {
    const bytes = Buffer.byteLength(value, 'utf8')
    if (bytes > this.config.maxFieldBytes) {
      throw new SecurityEvidenceError(
        `The "${field}" text is ${String(bytes)} bytes, more than the ${String(this.config.maxFieldBytes)} bytes one field may hold. `
        + 'Store the part that matters, or split the evidence into several records.',
        'SECURITY_EVIDENCE_TOO_LARGE',
      )
    }
    const redacted = redactValue(value, this.rules)
    if (redacted.withheld) {
      this.ctx.logger.warn(
        'cinlan-security-evidence: the "%s" of a record still looked like a credential after redaction and was withheld', field)
    }
    return redacted.text
  }
}

export default CinlanSecurityEvidence
