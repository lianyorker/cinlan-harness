/**
 * Argument rules of the finding tool and of the finding service. One
 * implementation serves both: the tool body checks before it asks the
 * authorization guard, and the service checks again in the operation that
 * writes.
 * @module @cinlan/clh-cinlan-security-finding/src/validate
 */

import { parseHost } from '@cinlan/clh-cinlan-security-scope'
import type { FindingSeverity, FindingWrite } from './types.ts'

/** The severities a finding may carry. */
export const FINDING_SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'] as const satisfies readonly FindingSeverity[]

/**
 * Why one finding request cannot be written, or undefined when it can.
 * @param input - the engagement, target, title, severity, and evidence ids the call carries.
 * @returns one sentence the model can act on, or undefined.
 */
export function findingArgsError(input: FindingWrite): string | undefined {
  if (input.engagementId.length === 0) {
    return 'Tool "security_finding_record" cannot record the finding: "engagementId" must name the engagement the finding belongs to. Call it again with the engagement id.'
  }
  if (parseHost(input.target) === undefined) {
    return 'Tool "security_finding_record" cannot record the finding: "target" must be a bare host — an IP address or a '
      + 'domain name — not a URL, a host:port pair, or a CIDR block. Call it again with the host alone.'
  }
  if (input.title.trim().length === 0) {
    return 'Tool "security_finding_record" cannot record the finding: "title" must name what was found. Call it again with a short title.'
  }
  if (!FINDING_SEVERITIES.includes(input.severity)) {
    return `Tool "security_finding_record" cannot record the finding: "severity" must be one of ${FINDING_SEVERITIES.join(', ')}. `
      + 'Call it again with the severity that matches the finding.'
  }
  const reference = (input.evidenceRefs ?? []).find(entry => entry.length === 0)
  if (reference !== undefined) {
    return 'Tool "security_finding_record" cannot record the finding: every "evidenceRefs" entry must be a non-empty id. Call it again without the empty entry.'
  }
  return undefined
}
