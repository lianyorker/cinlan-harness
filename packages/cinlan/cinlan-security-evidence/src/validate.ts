/**
 * Argument rules of the evidence tools and of the evidence service. One
 * implementation serves both: the tool body checks before it asks the
 * authorization guard, and the service checks again in the operation that
 * writes, so neither a caller without the tool nor a listener-less session can
 * store a record the rules refuse.
 * @module @cinlan/clh-cinlan-security-evidence/src/validate
 */

import { parseHost } from '@cinlan/clh-cinlan-security-scope'
import type { EvidenceQuery, EvidenceVerify, EvidenceWrite, ResidualUpdate, ResidualWrite } from './types.ts'
import type { EvidenceConfidence, EvidenceSource, EvidenceStatus, EvidenceVerdict, ResidualSeverity, ResidualStatus } from './types.ts'

/** The confidence levels an evidence row may carry; the store's own type fixes the set. */
export const EVIDENCE_CONFIDENCES = ['claimed', 'observed', 'derived', 'inferred'] as const satisfies readonly EvidenceConfidence[]

/** The sources an evidence row may declare; the store's own type fixes the set. */
export const EVIDENCE_SOURCES = ['tool-output', 'db-record', 'subagent-report', 'operator-note', 'inference'] as const satisfies readonly EvidenceSource[]

/** The audit states an evidence row may carry. */
export const EVIDENCE_STATUSES = ['active', 'contradicted'] as const satisfies readonly EvidenceStatus[]

/** The verdicts a verification may carry. */
export const EVIDENCE_VERDICTS = ['confirm', 'contradict'] as const satisfies readonly EvidenceVerdict[]

/** The lifecycle states a residual unknown may carry. */
export const RESIDUAL_STATUSES = ['open', 'investigating', 'blocked', 'contradicted', 'resolved', 'withdrawn'] as const satisfies readonly ResidualStatus[]

/** The severities a residual unknown may declare. */
export const RESIDUAL_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const satisfies readonly ResidualSeverity[]

/**
 * Whether one state text names an evidence audit state.
 * @param value - the state text a call carried.
 * @returns true only for a state the evidence listing has.
 */
export function isEvidenceStatus(value: string): value is EvidenceStatus {
  return (EVIDENCE_STATUSES as readonly string[]).includes(value)
}

/**
 * Whether one state text names a residual lifecycle state.
 * @param value - the state text a call carried.
 * @returns true only for a state the residual listing has.
 */
export function isResidualStatus(value: string): value is ResidualStatus {
  return (RESIDUAL_STATUSES as readonly string[]).includes(value)
}

/** The listings the evidence query answers. */
export const EVIDENCE_QUERY_KINDS = ['evidence', 'residual'] as const

/** The bare-host rule every target argument of this package must satisfy. */
const BARE_HOST = 'must be a bare host — an IP address or a domain name — not a URL, a host:port pair, or a CIDR block. Call it again with the host alone.'

/**
 * Why one evidence request cannot be written, or undefined when it can.
 * @param input - the engagement, target, and semantic fields the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function evidenceArgsError(input: EvidenceWrite): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_evidence_record" cannot record the evidence: "engagementId" must name the engagement the evidence belongs to. Call it again with the engagement id.'
  }
  if (parseHost(input.target) === undefined) {
    return `Tool "security_evidence_record" cannot record the evidence: "target" ${BARE_HOST}`
  }
  for (const field of ['operation', 'parameters', 'result'] as const) {
    if (input[field].trim().length === 0) {
      return `Tool "security_evidence_record" cannot record the evidence: "${field}" must not be empty. Call it again with the ${field} of the work this evidence records.`
    }
  }
  if (!EVIDENCE_CONFIDENCES.includes(input.confidence)) {
    return `Tool "security_evidence_record" cannot record the evidence: "confidence" must be one of ${EVIDENCE_CONFIDENCES.join(', ')}. Call it again with the confidence this evidence deserves.`
  }
  if (!EVIDENCE_SOURCES.includes(input.source)) {
    return `Tool "security_evidence_record" cannot record the evidence: "source" must be one of ${EVIDENCE_SOURCES.join(', ')}. Call it again with where this evidence came from.`
  }
  if ((input.supportingEvIds ?? []).some(id => id.length === 0)) {
    return 'Tool "security_evidence_record" cannot record the evidence: every "supportingEvIds" entry must be a non-empty evidence id. Call it again without the empty entry.'
  }
  return undefined
}

/**
 * Why one verification cannot be written, or undefined when it can.
 * @param input - the evidence, target, verdict, and verified result the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function verifyArgsError(input: EvidenceVerify): string | undefined {
  if (input.evidenceId.length === 0) {
    return 'Tool "security_evidence_verify" cannot verify the evidence: "evidenceId" must name the evidence you checked. Call it again with the id the recording returned.'
  }
  if (parseHost(input.target) === undefined) {
    return `Tool "security_evidence_verify" cannot verify the evidence: "target" ${BARE_HOST}`
  }
  if (!EVIDENCE_VERDICTS.includes(input.verdict)) {
    return `Tool "security_evidence_verify" cannot verify the evidence: "verdict" must be one of ${EVIDENCE_VERDICTS.join(', ')}. Call it again with what your check found.`
  }
  if (input.verifiedResult.trim().length === 0) {
    return 'Tool "security_evidence_verify" cannot verify the evidence: "verifiedResult" must hold what your own check produced. Run the check and call it again with its result.'
  }
  return undefined
}

/**
 * Why one residual unknown cannot be written, or undefined when it can.
 * @param input - the engagement, question, and domain the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function residualArgsError(input: ResidualWrite): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_residual_record" cannot record the question: "engagementId" must name the engagement it belongs to. Call it again with the engagement id.'
  }
  if (input.question.trim().length === 0) {
    return 'Tool "security_residual_record" cannot record the question: "question" must hold the question the engagement still has to answer. Call it again with the question.'
  }
  if (input.domain.trim().length === 0) {
    return 'Tool "security_residual_record" cannot record the question: "domain" must name the area the question belongs to, such as internal-recon or web. Call it again with a domain.'
  }
  if (input.severity !== undefined && !RESIDUAL_SEVERITIES.includes(input.severity)) {
    return `Tool "security_residual_record" cannot record the question: "severity" must be one of ${RESIDUAL_SEVERITIES.join(', ')}. Call it again with the severity that matches the question.`
  }
  if (input.requiredConfidence !== undefined && !EVIDENCE_CONFIDENCES.includes(input.requiredConfidence)) {
    return `Tool "security_residual_record" cannot record the question: "requiredConfidence" must be one of ${EVIDENCE_CONFIDENCES.join(', ')}. Call it again with the confidence an answer needs.`
  }
  return undefined
}

/**
 * Why one residual update cannot be written, or undefined when it can.
 * @param input - the question and the state the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function residualUpdateArgsError(input: ResidualUpdate): string | undefined {
  if (input.unkId.length === 0) {
    return 'Tool "security_residual_update" cannot update the question: "unkId" must name the question you are updating. Call it again with the id the recording returned.'
  }
  if (!RESIDUAL_STATUSES.includes(input.status)) {
    return `Tool "security_residual_update" cannot update the question: "status" must be one of ${RESIDUAL_STATUSES.join(', ')}. Call it again with the state the question is in now.`
  }
  return undefined
}

/**
 * Why one query cannot be answered, or undefined when it can.
 * @param input - the listing, the engagement, the state filter, and the limit the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function queryArgsError(input: EvidenceQuery): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_evidence_query" cannot answer: "engagementId" must name the engagement to read. Call it again with the engagement id.'
  }
  if (!EVIDENCE_QUERY_KINDS.includes(input.kind)) {
    return `Tool "security_evidence_query" cannot answer: "kind" must be one of ${EVIDENCE_QUERY_KINDS.join(', ')}. Call it again with the listing you want.`
  }
  if (input.status !== undefined) {
    const allowed: readonly string[] = input.kind === 'evidence' ? EVIDENCE_STATUSES : RESIDUAL_STATUSES
    if (!allowed.includes(input.status)) {
      return `Tool "security_evidence_query" cannot answer: the "${input.kind}" listing has no state "${input.status}"; it has ${allowed.join(', ')}. Call it again with one of those, or without "status".`
    }
  }
  if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1)) {
    return 'Tool "security_evidence_query" cannot answer: "limit" must be a positive whole number of items. Call it again without "limit", or with a positive number.'
  }
  return undefined
}
