/**
 * The durable issue-to-session links of the task sources: which Session an
 * issue's work continues in. One storage domain, one table keyed by issue.
 * @module @cinlan/clh-cinlan-tasks/src/links
 */

import { z } from 'zod'
import { defineDomain } from '@cinlan/clh-storage-domain'

/** One issue's linked Session at the durable boundary; the Session id travels as a plain string. */
export const issueLinkSchema = z.object({ sessionId: z.string().min(1), title: z.string(), linkedAt: z.string() })

/** One issue's linked Session as the table stores it. */
export type StoredIssueLink = z.infer<typeof issueLinkSchema>

/** The cinlan-tasks storage domain: issue-to-session links only; names follow the storage unit name rule. */
export const tasksDomainSpec = defineDomain({
  name: 'cinlan_tasks',
  version: 1,
  tables: { issue_links: { valueSchema: issueLinkSchema } },
})

/**
 * The storage key of one issue's link: provider, repository, and number cannot collide across forges.
 * @param provider - the forge that hosts the issue.
 * @param repo - the repository coordinate.
 * @param number - the issue's display identifier.
 * @returns the key under the table stores the link.
 */
export const issueLinkKey = (provider: string, repo: string, number: string): string => provider + ':' + repo + '#' + number
