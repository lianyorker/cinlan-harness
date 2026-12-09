/**
 * Argument rules of the ledger tools and of the ledger service. One
 * implementation serves both: the tool body checks before it asks the
 * authorization guard, and the service checks again in the operation that
 * writes, so neither a caller without the tool nor a listener-less session can
 * write a record the rules refuse.
 * @module @cinlan/clh-cinlan-security-ledger/src/validate
 */

import { parseHost } from '@cinlan/clh-cinlan-security-scope'
import type { AssetWrite, EngagementOpen, EngagementScope, LedgerQuery } from './types.ts'

/** The scopes an engagement may declare. */
export const ENGAGEMENT_SCOPES = ['external', 'lab', 'self-owned', 'loopback'] as const satisfies readonly EngagementScope[]

/** Engagement ids double as report directory names, so they stay inside one safe character set. */
const ENGAGEMENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

/** One port of an asset: a port number and the protocol it was seen on. */
const PORT = /^\d{1,5}\/(?:tcp|udp)$/

/**
 * Why one engagement request cannot be written, or undefined when it can.
 * @param input - the engagement identity, name, and scope the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function engagementArgsError(input: EngagementOpen): string | undefined {
  if (!ENGAGEMENT_ID.test(input.id)) {
    return 'Tool "security_engagement_open" cannot open the engagement: "id" must be 1 to 64 characters of lowercase '
      + 'letters, digits, dots, underscores, or hyphens, and must start with a letter or a digit, because the id names '
      + 'the report directory. Call it again with a different id.'
  }
  if (input.name.trim().length === 0) {
    return 'Tool "security_engagement_open" cannot open the engagement: "name" must not be empty. Call it again with a short display name.'
  }
  if (!ENGAGEMENT_SCOPES.includes(input.scope)) {
    return `Tool "security_engagement_open" cannot open the engagement: "scope" must be one of ${ENGAGEMENT_SCOPES.join(', ')}. `
      + "Call it again with the scope that describes where this engagement's targets live."
  }
  return undefined
}

/**
 * Why one asset request cannot be written, or undefined when it can.
 * @param input - the engagement, target, kind, and ports the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function assetArgsError(input: AssetWrite): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_asset_record" cannot record the asset: "engagementId" must name the engagement the asset belongs to. Call it again with the engagement id.'
  }
  if (parseHost(input.target) === undefined) {
    return 'Tool "security_asset_record" cannot record the asset: "target" must be a bare host — an IP address or a domain '
      + 'name — not a URL, a host:port pair, or a CIDR block. Call it again with the host alone.'
  }
  if (input.kind.trim().length === 0) {
    return 'Tool "security_asset_record" cannot record the asset: "kind" must name the category of the asset, such as host, service, or web. Call it again with a kind.'
  }
  const port = (input.ports ?? []).find(entry => !PORT.test(entry) || Number.parseInt(entry, 10) > 65535)
  if (port !== undefined) {
    return `Tool "security_asset_record" cannot record the asset: port "${port}" is not written as "<port>/<protocol>" with a `
      + 'port between 1 and 65535 and a protocol of tcp or udp, for example "443/tcp". Call it again with corrected ports.'
  }
  return undefined
}

/**
 * Why one query cannot be answered, or undefined when it can.
 * @param input - the listing, engagement, and limit the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function queryArgsError(input: LedgerQuery): string | undefined {
  if (input.kind !== 'engagements' && (input.engagementId === undefined || input.engagementId.length === 0)) {
    return `Tool "security_ledger_query" cannot answer: the "${input.kind}" listing is scoped to one engagement, so `
      + '"engagementId" is required. Call it again with the engagement id, or ask for the "engagements" listing to find one.'
  }
  if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1)) {
    return 'Tool "security_ledger_query" cannot answer: "limit" must be a positive whole number of items. Call it again without "limit", or with a positive number.'
  }
  return undefined
}

/**
 * Why one report cannot be exported, or undefined when it can.
 * @param engagementId - the engagement the call names.
 * @returns one sentence the model can act on, or undefined.
 */
export function reportArgsError(engagementId: string): string | undefined {
  if (!ENGAGEMENT_ID.test(engagementId)) {
    return 'Tool "security_report_export" cannot export the report: "engagementId" must be an engagement id — 1 to 64 '
      + 'characters of lowercase letters, digits, dots, underscores, or hyphens. Call it again with the id of an engagement in the ledger.'
  }
  return undefined
}
