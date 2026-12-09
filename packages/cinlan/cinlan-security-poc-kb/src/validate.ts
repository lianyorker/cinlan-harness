/**
 * Argument rules of the POC tools and of the POC service. One implementation
 * serves both: the tool body checks before it asks the authorization guard, and
 * the service checks again in the operation that writes, so neither a caller
 * without the tool nor a listener-less session can store a record the rules
 * refuse.
 * @module @cinlan/clh-cinlan-security-poc-kb/src/validate
 */

import { parseHost } from '@cinlan/clh-cinlan-security-scope'
import type { PocKind, PocUseOutcome } from '@cinlan/clh-cinlan-security-store/types'
import type { PocSearchInput, PocUseWrite, PocWrite } from './types.ts'

/** The kinds a POC record may carry; the store's own type fixes the set. */
export const POC_KINDS = ['poc', 'exp', 'template'] as const satisfies readonly PocKind[]

/** The outcomes a backfill may record; the store's own type fixes the set. */
export const POC_USE_OUTCOMES = ['worked', 'failed', 'partial'] as const satisfies readonly PocUseOutcome[]

/** The bare-host rule every target argument of this package must satisfy. */
const BARE_HOST = 'must be a bare host — an IP address or a domain name — not a URL, a host:port pair, or a CIDR block. Call it again with the host alone.'

/**
 * Why one POC record cannot be written, or undefined when it can.
 * @param input - the record the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function pocArgsError(input: PocWrite): string | undefined {
  if (parseHost(input.target) === undefined) {
    return `Tool "security_poc_record" cannot record the POC: "target" ${BARE_HOST}`
  }
  if (input.engagementId !== undefined && input.engagementId.length === 0) {
    return 'Tool "security_poc_record" cannot record the POC: "engagementId" must name the engagement the record belongs to, or be left out for a record every engagement may reuse.'
  }
  if (input.title.trim().length === 0) {
    return 'Tool "security_poc_record" cannot record the POC: "title" must not be empty. Call it again with a short title of what this record does.'
  }
  if (input.body.trim().length === 0) {
    return 'Tool "security_poc_record" cannot record the POC: "body" must hold the record itself. Call it again with the request, the payload, or the steps this record reproduces.'
  }
  if (!POC_KINDS.includes(input.kind)) {
    return `Tool "security_poc_record" cannot record the POC: "kind" must be one of ${POC_KINDS.join(', ')}. Call it again with what this record is.`
  }
  if (input.fingerprint.trim().length === 0) {
    return 'Tool "security_poc_record" cannot record the POC: "fingerprint" must name what the record is bound to, such as the product, version, or banner it was written against. Call it again with that fingerprint.'
  }
  const tags = input.tags ?? []
  if (tags.some(tag => tag.trim().length === 0)) {
    return 'Tool "security_poc_record" cannot record the POC: every "tags" entry must be a non-empty tag. Call it again without the empty entry.'
  }
  return undefined
}

/**
 * Why one backfill cannot be written, or undefined when it can.
 * @param input - the use the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function backfillArgsError(input: PocUseWrite): string | undefined {
  if (input.pocId.length === 0) {
    return 'Tool "security_poc_backfill" cannot record the use: "pocId" must name the POC you used. Call it again with the id the recording returned.'
  }
  if (input.engagementId.length === 0) {
    return 'Tool "security_poc_backfill" cannot record the use: "engagementId" must name the engagement the use belongs to. Call it again with the engagement id.'
  }
  if (parseHost(input.target) === undefined) {
    return `Tool "security_poc_backfill" cannot record the use: "target" ${BARE_HOST}`
  }
  if (!POC_USE_OUTCOMES.includes(input.outcome)) {
    return `Tool "security_poc_backfill" cannot record the use: "outcome" must be one of ${POC_USE_OUTCOMES.join(', ')}. Call it again with how the use actually ended.`
  }
  if (input.evIds.length === 0) {
    return 'Tool "security_poc_backfill" cannot record the use: "evIds" must cite the evidence of this result. Record the evidence first and call again with its id.'
  }
  if (input.evIds.some(id => id.length === 0)) {
    return 'Tool "security_poc_backfill" cannot record the use: every "evIds" entry must be a non-empty evidence id. Call it again without the empty entry.'
  }
  return undefined
}

/**
 * Why one search cannot be answered, or undefined when it can.
 * @param input - the search the call carries.
 * @param maxResults - the most hits one search returns.
 * @returns one sentence the model can act on, or undefined.
 */
export function searchArgsError(input: PocSearchInput, maxResults: number): string | undefined {
  if (input.fingerprint !== undefined && input.fingerprint.trim().length === 0) {
    return 'Tool "security_poc_search" cannot answer: "fingerprint" is empty. Call it again with the fingerprint to match, or without "fingerprint".'
  }
  if (input.kind !== undefined && !POC_KINDS.includes(input.kind)) {
    return `Tool "security_poc_search" cannot answer: "kind" must be one of ${POC_KINDS.join(', ')}. Call it again with one of those, or without "kind".`
  }
  if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1)) {
    return 'Tool "security_poc_search" cannot answer: "limit" must be a positive whole number of hits. Call it again without "limit", or with a positive number.'
  }
  if (input.limit !== undefined && input.limit > maxResults) {
    return `Tool "security_poc_search" cannot answer: "limit" asks for more than the ${String(maxResults)} hits one search returns. Call it again with a smaller limit.`
  }
  return undefined
}
