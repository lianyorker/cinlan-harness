/**
 * Host service behind the `securityRange` Remote namespace: the read-only
 * listings of the security panel. The service reads the ledger database
 * `ctx.securityStore` owns and exposes no mutation, so the panel can only read
 * what the ledger tools recorded.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-range
 */

import { open } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { clhHomePath } from '@cinlan/clh-home-paths'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import type {} from '@cinlan/clh-cinlan-security-store'
import type {} from '@cinlan/clh-cinlan-security-score'
import type { ScoreBoard } from '@cinlan/clh-cinlan-security-score'
import type {
  AssetRecord, EngagementRecord, EngagementSummary, EvidencePageOptions, EvidenceRecord, FindingRecord, LedgerCursor,
  LedgerPage, PageOptions, PocPageOptions, PocRecord, ResidualPageOptions, ResidualUnknownRecord, ScoreHitPageOptions,
  ScoreHitRecord,
} from '@cinlan/clh-cinlan-security-store/types'
import type { EngagementSummary as WireEngagementSummary, ReportView } from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the `securityRange` Remote namespace. */
    securityRange: CinlanSecurityRange
  }
}

/** Limits this package applies while reading the ledger. */
export interface Config {
  /** Maximum number of engagement summaries one listing returns; the newest ones win. */
  readonly maxEngagements: number
  /** Maximum size in bytes one report read returns; a larger file is cut at that size and marked truncated. */
  readonly maxReportBytes: number
}

/**
 * Engagement ids double as report directory names, so the id the panel sends
 * must stay inside the reports directory: 1 to 64 characters of lowercase
 * letters, digits, dots, underscores, or hyphens, starting with a letter or a
 * digit. The ledger tools write reports under the same rule.
 */
const ENGAGEMENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

/**
 * The security panel's read-only owner. Every call reads the ledger the store
 * service holds open, so a record the ledger tools write while the Host runs
 * appears at the next call.
 */
export class CinlanSecurityRange extends TypertRemoteService {
  /** The ledger database every listing reads. */
  static inject = ['securityStore']

  /** Schema for {@link Config}. */
  static Config: z<Config> = z.object({
    maxEngagements: z.number().step(1).min(1).default(500),
    maxReportBytes: z.number().step(1).min(1).default(1_048_576),
  })

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved listing limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'securityRange')
  }

  /**
   * List the engagements the ledger holds, newest first.
   * @returns the summaries, at most `maxEngagements` of them.
   * @throws {RemoteError} `security-range/read-failed` when the ledger could not be read.
   */
  @Remote
  async listEngagements(): Promise<readonly EngagementSummary[]> {
    const store = this.ctx.securityStore
    const max = this.config.maxEngagements
    const pageSize = Math.min(max, store.config.maxPageSize)
    const summaries: EngagementSummary[] = []
    let cursor: LedgerCursor | undefined
    let capped = false
    try {
      for (;;) {
        const page = await store.listEngagements(cursor === undefined ? { limit: pageSize } : { limit: pageSize, cursor })
        summaries.push(...page.items.map(toSummary))
        if (page.nextCursor === undefined) break
        if (summaries.length >= max) {
          capped = true
          break
        }
        cursor = page.nextCursor
      }
    } catch (error) {
      throw this.failure(error)
    }
    if (capped) this.ctx.logger.warn('cinlan-security-range: the engagement list is capped at %d engagements', max)
    return summaries.slice(0, max)
  }

  /**
   * List the assets of one engagement by target and kind.
   * @param engagementId - the engagement to read.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listAssets(engagementId: string, options?: PageOptions): Promise<LedgerPage<AssetRecord>> {
    try {
      return await this.ctx.securityStore.listAssets(engagementId, options ?? {})
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * List the findings of one engagement, newest first.
   * @param engagementId - the engagement to read.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listFindings(engagementId: string, options?: PageOptions): Promise<LedgerPage<FindingRecord>> {
    try {
      return await this.ctx.securityStore.listFindings(engagementId, options ?? {})
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * List the evidence of one engagement, newest first.
   * @param engagementId - the engagement to read.
   * @param options - audit state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listEvidence(engagementId: string, options?: EvidencePageOptions): Promise<LedgerPage<EvidenceRecord>> {
    try {
      return await this.ctx.securityStore.listEvidence(engagementId, options ?? {})
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * List the residual unknowns of one engagement, newest first.
   * @param engagementId - the engagement to read.
   * @param options - lifecycle state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listResidualUnknowns(engagementId: string, options?: ResidualPageOptions): Promise<LedgerPage<ResidualUnknownRecord>> {
    try {
      return await this.ctx.securityStore.listResidualUnknowns(engagementId, options ?? {})
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * List the score hits of one engagement, oldest first.
   * @param engagementId - the engagement to read.
   * @param options - audit state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listScoreHits(engagementId: string, options?: ScoreHitPageOptions): Promise<LedgerPage<ScoreHitRecord>> {
    try {
      return await this.ctx.securityStore.listScoreHits(engagementId, options ?? {})
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * Read the machine-score board of one engagement, as the score service computes it.
   * @param engagementId - the engagement to read.
   * @returns the board, which never carries the operator's human score.
   * @throws {RemoteError} `security-range/score-unavailable` when the composition mounts no score service,
   * `security-range/unknown-engagement` when the engagement is not in the ledger, `security-range/invalid-request`
   * when the board is larger than the configured bound, and `security-range/read-failed` otherwise.
   */
  @Remote
  async getScoreBoard(engagementId: string): Promise<ScoreBoard> {
    const score = this.ctx.get('securityScore')
    if (score === undefined) {
      throw new RemoteError('security-range/score-unavailable', 'the security score service is not mounted in this composition', { engagementId })
    }
    try {
      return await score.board(engagementId)
    } catch (error) {
      throw this.failure(error, engagementId)
    }
  }

  /**
   * List the POC records the ledger holds, newest first.
   * @param options - the engagement, fingerprint, and kind to list, the page size, and the continuation cursor.
   * @returns one bounded page.
   * @throws {RemoteError} `security-range/unknown-engagement` when the named engagement is not in the ledger,
   * `security-range/invalid-request` for an unusable listing request, and `security-range/read-failed` otherwise.
   */
  @Remote
  async listPocs(options?: PocPageOptions): Promise<LedgerPage<PocRecord>> {
    try {
      return await this.ctx.securityStore.listPocs(options ?? {})
    } catch (error) {
      throw this.failure(error, options?.engagementId)
    }
  }

  /**
   * Read the Markdown report the ledger exported for one engagement.
   *
   * The file is `$CLH_HOME/security/reports/<engagementId>/report.md`, the
   * path `security_report_export` writes. The read never leaves that
   * directory: an id that is not a plain directory name is refused before the
   * path is built, and a file larger than `maxReportBytes` answers its
   * beginning, cut at a character boundary, with `truncated` set.
   * @param engagementId - the engagement whose report to read.
   * @returns the report path, the file size, whether the text was cut, and the report text.
   * @throws {RemoteError} `security-range/invalid-request` when the id is not a report directory name,
   * `security-range/report-missing` when the engagement has no exported report, and
   * `security-range/read-failed` when the file could not be read.
   */
  @Remote
  async getReport(engagementId: string): Promise<ReportView> {
    if (!ENGAGEMENT_ID.test(engagementId)) {
      throw new RemoteError('security-range/invalid-request', 'the engagement id does not name a report directory', {
        detail: 'the engagement id must be 1 to 64 characters of lowercase letters, digits, dots, underscores, or hyphens',
      })
    }
    const path = clhHomePath('security', 'reports', engagementId, 'report.md')
    let handle: FileHandle
    try {
      handle = await open(path, 'r')
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'ENOENT') {
        throw new RemoteError('security-range/report-missing', 'the engagement has no exported report', { engagementId })
      }
      throw new RemoteError('security-range/read-failed', 'the report file could not be read', {
        detail: error instanceof Error ? error.message : String(error),
      })
    }
    try {
      const { size } = await handle.stat()
      const max = this.config.maxReportBytes
      const truncated = size > max
      // One byte past the bound, so the cut can see whether it would split a character.
      const buffer = Buffer.alloc(Math.min(size, max + 1))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      const kept = truncated ? cutAtBoundary(buffer, Math.min(bytesRead, max)) : buffer.subarray(0, bytesRead)
      return { path, bytes: size, truncated, markdown: kept.toString('utf8') }
    } catch (error) {
      throw new RemoteError('security-range/read-failed', 'the report file could not be read', {
        detail: error instanceof Error ? error.message : String(error),
      })
    } finally {
      await handle.close()
    }
  }

  /**
   * Map one store failure to the namespace's own Remote error.
   * @param error - the failure the store threw.
   * @param engagementId - the engagement the call named, when it named one.
   * @returns the Remote error the call fails with.
   */
  private failure(error: unknown, engagementId?: string): RemoteError {
    const detail = error instanceof Error ? error.message : String(error)
    const code = (error as { code?: unknown } | null)?.code
    if (code === 'SECURITY_STORE_ENGAGEMENT_UNKNOWN' && engagementId !== undefined) {
      return new RemoteError('security-range/unknown-engagement', 'the engagement is not in the ledger', { engagementId })
    }
    if (code === 'SECURITY_STORE_CURSOR_INVALID' || code === 'SECURITY_STORE_INVALID' || code === 'SECURITY_STORE_POC_INVALID'
      || code === 'SECURITY_SCORE_BOARD_TOO_LARGE') {
      return new RemoteError('security-range/invalid-request', 'the listing request is not usable', { detail })
    }
    return new RemoteError('security-range/read-failed', 'the security ledger could not be read', { detail })
  }
}

/**
 * Decode the first `end` bytes of a UTF-8 buffer, never splitting a character.
 * @param bytes - the encoded text.
 * @param end - the largest byte count the caller may keep.
 * @returns the decoded prefix.
 */
function cutAtBoundary(bytes: Buffer, end: number): string {
  let cut = Math.min(end, bytes.length)
  // A continuation byte starts with 0b10; cutting there would split the character it belongs to.
  while (cut > 0 && ((bytes[cut] ?? 0) & 0xc0) === 0x80) cut -= 1
  return bytes.subarray(0, cut).toString('utf8')
}

/**
 * Drop the fields only the ledger tools read, so the listing keeps the wire type the panel has always read.
 * @param engagement - the stored record.
 * @returns the summary.
 */
function toSummary(engagement: EngagementRecord): WireEngagementSummary {
  return { id: engagement.id, name: engagement.name, status: engagement.status, createdAt: engagement.createdAt }
}

export default CinlanSecurityRange
