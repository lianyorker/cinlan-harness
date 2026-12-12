/**
 * Host service behind the security ledger: engagement and asset bookkeeping,
 * bounded queries over the ledger, and the Markdown report of one engagement,
 * whose machine-score sections read the board `ctx.securityScore` computes when
 * the composition mounts that service.
 * The service owns no storage of its own — every record lives in the ledger
 * database `ctx.securityStore` owns — and it registers no tool and no
 * `tools/pre-execute` listener: only the session entry offers the model
 * `security_engagement_open`, `security_asset_record`, `security_ledger_query`,
 * and `security_report_export`.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-ledger
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { assertNever } from '@cinlan/clh-util-values'
import { brandString } from '@cinlan/clh-brand'
import { clhHomePath } from '@cinlan/clh-home-paths'
import type {} from '@cinlan/clh-cinlan-security-store'
import type {} from '@cinlan/clh-cinlan-security-score'
import type {
  AssetRecord, EngagementRecord, LedgerCursor, LedgerPage, PageOptions,
} from '@cinlan/clh-cinlan-security-store/types'
import { SecurityLedgerError } from './errors.ts'
import { boundReport, renderReport, writeReport } from './report.ts'
import { assetArgsError, engagementArgsError, queryArgsError, reportArgsError } from './validate.ts'
import type { AssetWrite, EngagementOpen, LedgerQuery, LedgerQueryResult, ReportExport, ReportOptions } from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the engagement and asset bookkeeping, the ledger queries, and the engagement report. */
    securityLedger: CinlanSecurityLedger
  }
}

/** Limits this package applies while writing a report. */
export interface Config {
  /** Maximum size of one exported report in bytes; a longer report is cut and marked. */
  readonly maxReportBytes: number
  /** Longest one free-text cell a report renders; a longer value is cut and marked. */
  readonly maxCellChars: number
  /** Largest number of evidence rows one report lists; the rest are counted, not listed. */
  readonly maxEvidenceRows: number
}

/**
 * The ledger's domain owner. Every method validates its own arguments in the
 * operation that writes, so a caller that bypasses the tools cannot store a
 * record the tools would refuse.
 */
export class CinlanSecurityLedger extends Service {
  /** The ledger database this service reads and writes. */
  static inject = ['securityStore']

  /** Schema for {@link Config}. */
  static Config: z<Config> = z.object({
    maxReportBytes: z.number().step(1).min(1).default(1_048_576),
    maxCellChars: z.number().step(1).min(1).default(200),
    maxEvidenceRows: z.number().step(1).min(1).default(200),
  })

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved report limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'securityLedger')
  }

  /**
   * Open one engagement.
   * @param input - identity, display name, and scope.
   * @returns the stored record.
   * @throws {SecurityLedgerError} `SECURITY_LEDGER_INVALID_ARGS` for an unusable id, name, or scope.
   */
  async openEngagement(input: EngagementOpen): Promise<EngagementRecord> {
    const invalid = engagementArgsError(input)
    if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
    return this.ctx.securityStore.createEngagement({
      id: input.id,
      name: input.name,
      status: 'active',
      scope: input.scope,
      createdAt: new Date().toISOString(),
    })
  }

  /**
   * Record one asset, or update the row the same engagement, target, and kind already hold.
   * @param input - the engagement, target, kind, and the fields this observation carries.
   * @returns the stored record.
   * @throws {SecurityLedgerError} `SECURITY_LEDGER_INVALID_ARGS` for an unusable target, kind, or port list.
   */
  async recordAsset(input: AssetWrite): Promise<AssetRecord> {
    const invalid = assetArgsError(input)
    if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
    return this.ctx.securityStore.recordAsset({ ...input, seenAt: new Date().toISOString() })
  }

  /**
   * Answer one bounded ledger query.
   * @param input - the listing, the engagement it is scoped to, the page size, and the cursor.
   * @returns one page of the requested listing.
   * @throws {SecurityLedgerError} `SECURITY_LEDGER_INVALID_ARGS` when a scoped listing names no engagement or the limit is unusable.
   */
  async query(input: LedgerQuery): Promise<LedgerQueryResult> {
    const invalid = queryArgsError(input)
    if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
    const options: PageOptions = {
      ...input.limit === undefined ? {} : { limit: input.limit },
      // A blank cursor names no page: the listing starts over instead of refusing a cursor the store never issued.
      ...input.cursor === undefined || input.cursor.trim() === '' ? {} : { cursor: brandString<LedgerCursor>(input.cursor) },
    }
    const store = this.ctx.securityStore
    switch (input.kind) {
      case 'engagements':
        return store.listEngagements(options)
      case 'assets':
        return store.listAssets(input.engagementId ?? '', options)
      case 'findings':
        return store.listFindings(input.engagementId ?? '', options)
      default:
        return assertNever(input.kind, 'ledger query kind')
    }
  }

  /**
   * Write the Markdown report of one engagement under
   * `$CLH_HOME/security/reports/<engagementId>/report.md`.
   *
   * The report lists a finding only when it is confirmed or exploited and at
   * least medium; `all` lists every recorded finding and marks the report as a
   * self-check rather than a deliverable. The machine-score board and the
   * human score come from the score service when the composition mounts it;
   * without it the report says so instead of inventing a total.
   * @param engagementId - the engagement to report on; it must be in the ledger.
   * @param options - whether to list every finding, and the remediation to write.
   * @returns the report path, its size in bytes, whether the size limit cut it, and whether it listed everything.
   * @throws {SecurityLedgerError} `SECURITY_LEDGER_INVALID_ARGS` for an unusable engagement id or remediation entry.
   */
  async exportReport(engagementId: string, options: ReportOptions = {}): Promise<ReportExport> {
    const invalid = reportArgsError(engagementId)
    if (invalid !== undefined) throw new SecurityLedgerError(invalid, 'SECURITY_LEDGER_INVALID_ARGS')
    const remediation = options.remediation ?? []
    if (remediation.some(entry => typeof entry !== 'string' || entry.trim().length === 0)) {
      throw new SecurityLedgerError(
        'Tool "security_report_export" cannot export the report: every "remediation" entry must be a non-empty sentence. '
        + 'Call it again without the empty entry, or without "remediation".',
        'SECURITY_LEDGER_INVALID_ARGS',
      )
    }
    const store = this.ctx.securityStore
    // The scoped listing refuses an engagement the ledger does not hold, so the report never covers an unknown id.
    const assets = await this.collect(page => store.listAssets(engagementId, page))
    const findings = await this.collect(page => store.listFindings(engagementId, page))
    const evidence = await this.collect(page => store.listEvidence(engagementId, page))
    const hits = await this.collect(page => store.listScoreHits(engagementId, page))
    const engagement = await store.getEngagement(engagementId)
    /* v8 ignore next -- the asset listing above already refused an engagement the ledger does not hold. */
    if (engagement === undefined) throw new SecurityLedgerError(`Engagement "${engagementId}" is not in the ledger.`, 'SECURITY_LEDGER_INVALID_ARGS')
    const score = this.ctx.get('securityScore')
    const board = score === undefined ? undefined : await score.board(engagementId)
    const humanScore = score === undefined ? undefined : await score.getHumanScore(engagementId)
    const bounded = boundReport(renderReport({
      engagement,
      assets,
      findings,
      evidence,
      hits,
      all: options.all ?? false,
      generatedAt: new Date().toISOString(),
      maxCellChars: this.config.maxCellChars,
      maxEvidenceRows: this.config.maxEvidenceRows,
      ...board === undefined ? {} : { board },
      ...humanScore === undefined ? {} : { humanScore },
      ...remediation.length === 0 ? {} : { remediation },
    }), this.config.maxReportBytes)
    const path = clhHomePath('security', 'reports', engagementId, 'report.md')
    const bytes = await writeReport(path, bounded.text)
    return { path, bytes, truncated: bounded.truncated, all: options.all ?? false }
  }

  /**
   * Read every page of one listing.
   * @param list - the listing to read, one page per call.
   * @returns every item the listing holds.
   */
  private async collect<T>(list: (options: PageOptions) => Promise<LedgerPage<T>>): Promise<readonly T[]> {
    const items: T[] = []
    let cursor: LedgerCursor | undefined
    for (;;) {
      const page = await list(cursor === undefined ? {} : { cursor })
      items.push(...page.items)
      if (page.nextCursor === undefined) return items
      cursor = page.nextCursor
    }
  }
}

export default CinlanSecurityLedger
