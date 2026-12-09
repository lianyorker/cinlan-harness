/**
 * Host service that owns the security ledger database: the single SQLite store
 * under `$CLH_HOME/security/ledger.db` holding engagements, assets, and
 * findings. Every other security package reads and writes the ledger through
 * this service, so the schema, the file layout, and the M1 import live here.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-store
 */

import { randomUUID } from 'node:crypto'
import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { clhHomePath } from '@cinlan/clh-home-paths'
import { decodeCursor, encodeCursor } from './cursor.ts'
import { LedgerDatabase, openDatabase } from './database.ts'
import { SecurityStoreError } from './errors.ts'
import { evidenceId, residualUnknownId } from './evidence-hash.ts'
import { importEngagementFiles } from './import.ts'
import { ftsMatchExpression } from './poc-search.ts'
import {
  assetFromRow, engagementFromRow, evidenceFromRow, findingFromRow, humanScoreFromRow, pocFromRow, POC_FINGERPRINT_MAX_LENGTH,
  POC_KINDS, POC_TAGS_MAX, POC_TITLE_MAX_LENGTH, pocUseFromRow, POC_USE_OUTCOMES, residualFromRow,
  SCORE_DEDUP_SCOPES, scoreHitFromRow, scorePointFromRow, toJsonArray, verificationFromRow,
} from './records.ts'
import { prepareSchema } from './schema.ts'
import type {
  AssetRecord, AssetUpsert, EngagementRecord, EvidencePageOptions, EvidenceRecord, EvidenceVerification,
  EvidenceVerificationResult, EvidenceWriteResult, FindingRecord, HumanScoreRecord, HumanScoreUpsert, LedgerPage,
  NewEngagement, NewEvidence, NewFinding, NewPoc, NewPocUse, NewResidualUnknown, NewScoreHit, PageOptions, PocKind,
  PocPageOptions, PocRecord, PocSearchHit, PocSearchRequest, PocUseResult, ResidualPageOptions,
  ResidualUnknownRecord, ResidualUnknownUpdate, ResidualUnknownWriteResult, ScoreHitPageOptions, ScoreHitRecord,
  ScorePointRecord, ScorePointUpsert,
} from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the security ledger database and of every record it holds. */
    securityStore: CinlanSecurityStore
  }
}

/** Limits this package applies while opening the database and bounding a listing. */
export interface Config {
  /** Milliseconds SQLite waits for a lock held by another process before the open fails. */
  readonly busyTimeoutMs: number
  /** Maximum number of items one listing page returns, whatever the caller asks for. */
  readonly maxPageSize: number
  /** Largest body one POC record may hold, in bytes of UTF-8. */
  readonly maxBodyBytes: number
}

/** The row offset and page size one listing request resolves to. */
interface ResolvedPage {
  readonly limit: number
  readonly offset: number
}

/**
 * The ledger database's owner. The connection belongs to the service instance:
 * the first accessor opens the database, prepares the schema, and imports the
 * engagement files the first milestone wrote, and the fiber that mounts the
 * service closes the connection when it unloads.
 */
export class CinlanSecurityStore extends Service {
  /** Schema for {@link Config}. */
  static Config: z<Config> = z.object({
    busyTimeoutMs: z.number().step(1).min(1).default(5000),
    maxPageSize: z.number().step(1).min(1).default(200),
    maxBodyBytes: z.number().step(1).min(1).default(262_144),
  })

  /** The open database, or undefined until the first accessor opens it. */
  private database: LedgerDatabase | undefined

  /** The open in flight, so concurrent accessors share one connection. */
  private opening: Promise<LedgerDatabase> | undefined

  /** Whether the mounting fiber has unloaded; an open that lands afterwards closes itself. */
  private disposed = false

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved open and listing limits.
   */
  constructor(ctx: Context, readonly config: Config) {
    super(ctx, 'securityStore')
    ctx.effect(() => () => {
      this.disposed = true
      this.opening = undefined
      this.database?.close()
      this.database = undefined
    }, 'securityStore.database')
  }

  /**
   * Create one engagement.
   * @param input - identity, name, status, optional scope, and creation instant.
   * @returns the stored record.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_EXISTS` when the id is already in the ledger.
   */
  async createEngagement(input: NewEngagement): Promise<EngagementRecord> {
    const database = await this.open()
    return database.transaction(() => {
      if (this.engagementRow(database, input.id) !== undefined) {
        throw new SecurityStoreError(
          `Engagement "${input.id}" already exists in the ledger. Open the engagement under a different id, or record assets and findings against the existing one.`,
          'SECURITY_STORE_ENGAGEMENT_EXISTS',
        )
      }
      database.statement('INSERT INTO engagement (id, name, status, scope, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(input.id, input.name, input.status, input.scope ?? null, input.createdAt, input.createdAt)
      return engagementFromRow(this.requireEngagementRow(database, input.id))
    })
  }

  /**
   * Read one engagement.
   * @param id - engagement identity.
   * @returns the stored record, or undefined when the ledger holds no such engagement.
   */
  async getEngagement(id: string): Promise<EngagementRecord | undefined> {
    const database = await this.open()
    const row = this.engagementRow(database, id)
    return row === undefined ? undefined : engagementFromRow(row)
  }

  /**
   * List engagements, newest first.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_INVALID` for a limit that is not a positive integer and
   * `SECURITY_STORE_CURSOR_INVALID` for a cursor that does not continue this listing.
   */
  async listEngagements(options: PageOptions = {}): Promise<LedgerPage<EngagementRecord>> {
    const database = await this.open()
    const { limit, offset } = this.resolvePage(database, 'engagements', 'SELECT COUNT(*) AS total FROM engagement', options)
    const rows = database.statement('SELECT * FROM engagement ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?').all(limit + 1, offset)
    return toPage(rows, limit, offset, 'engagements', engagementFromRow)
  }

  /**
   * Record one asset, or update the row the same engagement, target, and kind already hold.
   *
   * A repeated recording keeps the first-seen instant, moves the last-seen
   * instant, merges the ports, and replaces only the optional fields the call
   * carries.
   * @param input - the engagement, target, kind, and the fields this observation carries.
   * @returns the stored record.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger.
   */
  async recordAsset(input: AssetUpsert): Promise<AssetRecord> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      const existing = database.statement('SELECT * FROM asset WHERE engagement_id = ? AND target = ? AND kind = ?')
        .get(input.engagementId, input.target, input.kind)
      if (existing === undefined) {
        database.statement(
          'INSERT INTO asset (id, engagement_id, target, kind, ports, fingerprint, priority, status, notes, grant_id, first_seen, last_seen) '
          + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          randomUUID(), input.engagementId, input.target, input.kind, toJsonArray(input.ports ?? []),
          input.fingerprint ?? null, input.priority ?? null, input.status ?? null, input.notes ?? null,
          input.grantId ?? null, input.seenAt, input.seenAt,
        )
      } else {
        const current = assetFromRow(existing)
        const ports = [...current.ports, ...(input.ports ?? []).filter(port => !current.ports.includes(port))]
        database.statement(
          'UPDATE asset SET ports = ?, fingerprint = ?, priority = ?, status = ?, notes = ?, grant_id = ?, last_seen = ? WHERE id = ?',
        ).run(
          toJsonArray(ports), input.fingerprint ?? current.fingerprint ?? null, input.priority ?? current.priority ?? null,
          input.status ?? current.status ?? null, input.notes ?? current.notes ?? null,
          input.grantId ?? current.grantId ?? null, input.seenAt, current.id,
        )
      }
      return assetFromRow(database.statement('SELECT * FROM asset WHERE engagement_id = ? AND target = ? AND kind = ?')
        .get(input.engagementId, input.target, input.kind))
    })
  }

  /**
   * List the assets of one engagement by target and kind.
   * @param engagementId - engagement identity; it must be in the ledger.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger.
   */
  async listAssets(engagementId: string, options: PageOptions = {}): Promise<LedgerPage<AssetRecord>> {
    const database = await this.open()
    this.requireEngagementRow(database, engagementId)
    const scope = 'assets:' + engagementId
    const { limit, offset } = this.resolvePage(database, scope, 'SELECT COUNT(*) AS total FROM asset WHERE engagement_id = ?', options, [engagementId])
    const rows = database.statement('SELECT * FROM asset WHERE engagement_id = ? ORDER BY target ASC, kind ASC LIMIT ? OFFSET ?')
      .all(engagementId, limit + 1, offset)
    return toPage(rows, limit, offset, scope, assetFromRow)
  }

  /**
   * Record one finding. Findings are never merged: every call adds a row.
   * @param input - the engagement, target, title, severity, action class, and the fields the call carries.
   * @returns the stored record.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger.
   */
  async recordFinding(input: NewFinding): Promise<FindingRecord> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      const id = randomUUID()
      database.statement(
        'INSERT INTO finding (id, engagement_id, target, title, severity, action, status, evidence_refs, notes, grant_id, created_at, updated_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id, input.engagementId, input.target, input.title, input.severity, input.action, input.status ?? null,
        toJsonArray(input.evidenceRefs ?? []), input.notes ?? null, input.grantId ?? null, input.createdAt, input.createdAt,
      )
      return findingFromRow(database.statement('SELECT * FROM finding WHERE id = ?').get(id))
    })
  }

  /**
   * List the findings of one engagement, newest first.
   * @param engagementId - engagement identity; it must be in the ledger.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger.
   */
  async listFindings(engagementId: string, options: PageOptions = {}): Promise<LedgerPage<FindingRecord>> {
    const database = await this.open()
    this.requireEngagementRow(database, engagementId)
    const scope = 'findings:' + engagementId
    const { limit, offset } = this.resolvePage(database, scope, 'SELECT COUNT(*) AS total FROM finding WHERE engagement_id = ?', options, [engagementId])
    const rows = database.statement('SELECT * FROM finding WHERE engagement_id = ? ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?')
      .all(engagementId, limit + 1, offset)
    return toPage(rows, limit, offset, scope, findingFromRow)
  }

  /**
   * Record one evidence row.
   *
   * The row's identity is the content hash of its semantic fields, so recording
   * the same evidence again returns the row the ledger already holds and adds
   * nothing. An `observed` row cannot be written without a verified result, a
   * `subagent-report` can never be `observed`, and every supporting id must
   * name evidence of the same engagement
   * (`docs/skills/research/dsh-purge/lib/redteam/evidence-ledger.mjs:179-181,250`).
   * @param input - the engagement, target, semantic fields, and the fields the call carries.
   * @returns the stored row and whether the ledger already held it.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_EVIDENCE_INVALID` when a ledger invariant is broken, and `SECURITY_STORE_EVIDENCE_CONFLICT`
   * when another engagement or target already holds the id this content hashes to.
   */
  async recordEvidence(input: NewEvidence): Promise<EvidenceWriteResult> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      const verifiedResult = input.verifiedResult
      if (input.confidence === 'observed' && input.source === 'subagent-report') {
        throw new SecurityStoreError(
          'Evidence from a "subagent-report" can never be recorded as "observed": a report is a claim until you check it yourself. '
          + 'Record it as "claimed", verify it against a tool output or a database record, and let the verification upgrade it.',
          'SECURITY_STORE_EVIDENCE_INVALID',
        )
      }
      if (input.confidence === 'observed' && (verifiedResult === undefined || verifiedResult.trim().length === 0)) {
        throw new SecurityStoreError(
          'Evidence cannot be recorded as "observed" without a verified result: "observed" means a check of your own confirmed it. '
          + 'Record it as "claimed" now, run the check, and call the verification with what you observed.',
          'SECURITY_STORE_EVIDENCE_INVALID',
        )
      }
      const supportingEvIds = [...(input.supportingEvIds ?? [])].sort()
      for (const supporting of supportingEvIds) {
        const found = database.statement('SELECT id FROM evidence WHERE id = ? AND engagement_id = ?').get(supporting, input.engagementId)
        if (found === undefined) {
          throw new SecurityStoreError(
            `Supporting evidence "${supporting}" is not evidence of engagement "${input.engagementId}". `
            + 'Record the supporting evidence first, or call again without it.',
            'SECURITY_STORE_EVIDENCE_INVALID',
          )
        }
      }
      const id = evidenceId({
        operation: input.operation,
        parameters: input.parameters,
        result: input.result,
        confidence: input.confidence,
        ...input.authority === undefined ? {} : { authority: input.authority },
        ...input.limitations === undefined ? {} : { limitations: input.limitations },
        supporting_ev_ids: supportingEvIds,
      })
      const existing = database.statement('SELECT * FROM evidence WHERE id = ?').get(id)
      if (existing !== undefined) {
        const record = evidenceFromRow(existing)
        if (record.engagementId !== input.engagementId || record.target !== input.target) {
          throw new SecurityStoreError(
            `The evidence you are recording has the same content as evidence "${id}" of engagement "${record.engagementId}" `
            + `on target "${record.target}". Make the operation or its parameters name this target, so the two records stay distinct.`,
            'SECURITY_STORE_EVIDENCE_CONFLICT',
          )
        }
        return { record, duplicate: true }
      }
      database.statement(
        'INSERT INTO evidence (id, engagement_id, target, operation, parameters, result, confidence, source, authority, '
        + 'limitations, supporting_ev_ids, verified_result, status, grant_id, created_at, updated_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id, input.engagementId, input.target, input.operation, input.parameters, input.result, input.confidence, input.source,
        input.authority ?? null, input.limitations ?? null, toJsonArray(supportingEvIds), verifiedResult ?? null, 'active',
        input.grantId ?? null, input.createdAt, input.createdAt,
      )
      return { record: evidenceFromRow(database.statement('SELECT * FROM evidence WHERE id = ?').get(id)), duplicate: false }
    })
  }

  /**
   * Read one evidence row.
   * @param id - evidence identity.
   * @returns the stored row, or undefined when the ledger holds no such evidence.
   * @throws {SecurityStoreError} `SECURITY_STORE_EVIDENCE_INTEGRITY` when the stored row no longer hashes to its id.
   */
  async getEvidence(id: string): Promise<EvidenceRecord | undefined> {
    const database = await this.open()
    const row = database.statement('SELECT * FROM evidence WHERE id = ?').get(id)
    return row === undefined ? undefined : evidenceFromRow(row)
  }

  /**
   * List the evidence of one engagement, newest first.
   * @param engagementId - engagement identity; it must be in the ledger.
   * @param options - audit state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_EVIDENCE_INTEGRITY` when a stored row no longer hashes to its id,
   * `SECURITY_STORE_INVALID` for an unusable limit, and `SECURITY_STORE_CURSOR_INVALID` for a cursor of another listing.
   */
  async listEvidence(engagementId: string, options: EvidencePageOptions = {}): Promise<LedgerPage<EvidenceRecord>> {
    const database = await this.open()
    this.requireEngagementRow(database, engagementId)
    const scope = 'evidence:' + engagementId + ':' + (options.status ?? '*')
    const where = options.status === undefined ? 'WHERE engagement_id = ?' : 'WHERE engagement_id = ? AND status = ?'
    const parameters = options.status === undefined ? [engagementId] : [engagementId, options.status]
    const { limit, offset } = this.resolvePage(database, scope, `SELECT COUNT(*) AS total FROM evidence ${where}`, options, parameters)
    const rows = database.statement(`SELECT * FROM evidence ${where} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
      .all(...parameters, limit + 1, offset)
    return toPage(rows, limit, offset, scope, evidenceFromRow)
  }

  /**
   * Verify one evidence row: `confirm` upgrades a `claimed` or `inferred` row
   * to `observed` by adding the observed row the verified result hashes to, and
   * `contradict` marks the row overturned. Either verdict writes one audit row.
   *
   * The verified row keeps its own content and id, so the claim and the
   * observation both stay readable; the observation names the verified row in
   * its supporting ids
   * (`docs/skills/research/dsh-purge/lib/redteam/evidence-ledger.mjs:255-271`).
   * @param input - the evidence, the target the caller acts on, the verdict, and the verified result.
   * @returns the verified row after the verification, the observed row a `confirm` added, and the audit row.
   * @throws {SecurityStoreError} `SECURITY_STORE_EVIDENCE_UNKNOWN` when the evidence is not in the ledger,
   * `SECURITY_STORE_EVIDENCE_INVALID` when the target differs, the verified result is empty, or the row cannot
   * take this verdict, and `SECURITY_STORE_EVIDENCE_CONFLICT` when another engagement or target already holds
   * the observed row's id.
   */
  async verifyEvidence(input: EvidenceVerification): Promise<EvidenceVerificationResult> {
    const database = await this.open()
    return database.transaction(() => {
      const row = database.statement('SELECT * FROM evidence WHERE id = ?').get(input.evidenceId)
      if (row === undefined) {
        throw new SecurityStoreError(
          `Evidence "${input.evidenceId}" is not in the ledger. Record it first, or list the evidence of the engagement to find the id you meant.`,
          'SECURITY_STORE_EVIDENCE_UNKNOWN',
        )
      }
      const evidence = evidenceFromRow(row)
      if (evidence.target !== input.target) {
        throw new SecurityStoreError(
          `Evidence "${evidence.id}" is about target "${evidence.target}", not "${input.target}". `
          + 'Verify it with the target the evidence names.',
          'SECURITY_STORE_EVIDENCE_INVALID',
        )
      }
      const verifiedResult = input.verifiedResult
      if (verifiedResult.trim().length === 0) {
        throw new SecurityStoreError(
          'A verification needs the result you observed yourself; an empty verified result verifies nothing. Run the check and call again with what it produced.',
          'SECURITY_STORE_EVIDENCE_INVALID',
        )
      }
      let observation: EvidenceRecord | undefined
      if (input.verdict === 'confirm') {
        const confirmed = database.statement("SELECT id FROM evidence_verification WHERE evidence_id = ? AND verdict = 'confirm'").get(evidence.id)
        if (evidence.confidence === 'observed' || confirmed !== undefined) {
          throw new SecurityStoreError(
            `Evidence "${evidence.id}" is already observed. Confirming it again changes nothing; record new evidence instead.`,
            'SECURITY_STORE_EVIDENCE_INVALID',
          )
        }
        if (evidence.confidence !== 'claimed' && evidence.confidence !== 'inferred') {
          throw new SecurityStoreError(
            `Evidence "${evidence.id}" is "${evidence.confidence}", which is not upgraded by a confirmation. `
            + 'Only a "claimed" or "inferred" row is upgraded; record what you observed as new evidence.',
            'SECURITY_STORE_EVIDENCE_INVALID',
          )
        }
        if (evidence.status === 'contradicted') {
          throw new SecurityStoreError(
            `Evidence "${evidence.id}" was contradicted and cannot be confirmed. Record what you observed now as new evidence.`,
            'SECURITY_STORE_EVIDENCE_INVALID',
          )
        }
        const observationId = evidenceId({
          operation: evidence.operation,
          parameters: evidence.parameters,
          result: verifiedResult,
          confidence: 'observed',
          ...evidence.authority === undefined ? {} : { authority: evidence.authority },
          ...evidence.limitations === undefined ? {} : { limitations: evidence.limitations },
          supporting_ev_ids: [evidence.id],
        })
        const existing = database.statement('SELECT * FROM evidence WHERE id = ?').get(observationId)
        if (existing !== undefined) {
          const found = evidenceFromRow(existing)
          if (found.engagementId !== evidence.engagementId || found.target !== evidence.target) {
            throw new SecurityStoreError(
              `The observed result has the same content as evidence "${observationId}" of engagement "${found.engagementId}" `
              + `on target "${found.target}". Record the verification with a result that names this target.`,
              'SECURITY_STORE_EVIDENCE_CONFLICT',
            )
          }
          observation = found
        } else {
          database.statement(
            'INSERT INTO evidence (id, engagement_id, target, operation, parameters, result, confidence, source, authority, '
            + 'limitations, supporting_ev_ids, verified_result, status, grant_id, created_at, updated_at) '
            + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ).run(
            observationId, evidence.engagementId, evidence.target, evidence.operation, evidence.parameters, verifiedResult,
            'observed', evidence.source === 'subagent-report' ? 'tool-output' : evidence.source, evidence.authority ?? null,
            evidence.limitations ?? null, toJsonArray([evidence.id]), verifiedResult, 'active', input.grantId ?? null,
            input.at, input.at,
          )
          observation = evidenceFromRow(database.statement('SELECT * FROM evidence WHERE id = ?').get(observationId))
        }
        database.statement('UPDATE evidence SET verified_result = ?, updated_at = ? WHERE id = ?')
          .run(verifiedResult, input.at, evidence.id)
      } else {
        database.statement("UPDATE evidence SET status = 'contradicted', verified_result = ?, updated_at = ? WHERE id = ?")
          .run(verifiedResult, input.at, evidence.id)
      }
      const verificationId = randomUUID()
      database.statement('INSERT INTO evidence_verification (id, evidence_id, verdict, verified_result, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(verificationId, evidence.id, input.verdict, verifiedResult, input.at)
      return {
        record: evidenceFromRow(database.statement('SELECT * FROM evidence WHERE id = ?').get(evidence.id)),
        ...observation === undefined ? {} : { observation },
        verification: verificationFromRow(database.statement('SELECT * FROM evidence_verification WHERE id = ?').get(verificationId)),
      }
    })
  }

  /**
   * Record one residual unknown: a question the engagement has not answered
   * with evidence yet. Its identity hashes the whitespace-normalized question
   * and its domain, so the same question is one row however it is spaced.
   * @param input - the engagement, question, domain, and the fields the call carries.
   * @returns the stored row and whether the ledger already held it.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger and
   * `SECURITY_STORE_RESIDUAL_INVALID` for an empty question or domain.
   */
  async recordResidualUnknown(input: NewResidualUnknown): Promise<ResidualUnknownWriteResult> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      const question = input.question.trim()
      if (question.length === 0) {
        throw new SecurityStoreError(
          'A residual unknown needs the question itself; an empty question records nothing. Call again with the question the engagement still has to answer.',
          'SECURITY_STORE_RESIDUAL_INVALID',
        )
      }
      if (input.domain.trim().length === 0) {
        throw new SecurityStoreError(
          'A residual unknown needs the domain its question belongs to, such as internal-recon or web. Call again with a domain.',
          'SECURITY_STORE_RESIDUAL_INVALID',
        )
      }
      const unkId = residualUnknownId(input.question, input.domain)
      const existing = database.statement('SELECT * FROM residual_unknown WHERE unk_id = ?').get(unkId)
      if (existing !== undefined) return { record: residualFromRow(existing), duplicate: true }
      database.statement(
        'INSERT INTO residual_unknown (unk_id, engagement_id, question, domain, status, severity, required_authority, '
        + 'required_confidence, recommended_probe, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        unkId, input.engagementId, question, input.domain, 'open', input.severity ?? null, input.requiredAuthority ?? null,
        input.requiredConfidence ?? null, input.recommendedProbe ?? null, input.createdAt, input.createdAt,
      )
      return { record: residualFromRow(database.statement('SELECT * FROM residual_unknown WHERE unk_id = ?').get(unkId)), duplicate: false }
    })
  }

  /**
   * Move one residual unknown to another lifecycle state. A question that was
   * `resolved` or `withdrawn` cannot be reopened: record a new question instead.
   * @param input - the question, the state to record, and the probe to recommend.
   * @returns the stored row after the update.
   * @throws {SecurityStoreError} `SECURITY_STORE_RESIDUAL_UNKNOWN` when the question is not in the ledger and
   * `SECURITY_STORE_RESIDUAL_INVALID` when the move is not allowed.
   */
  async updateResidualUnknown(input: ResidualUnknownUpdate): Promise<ResidualUnknownRecord> {
    const database = await this.open()
    return database.transaction(() => {
      const row = database.statement('SELECT * FROM residual_unknown WHERE unk_id = ?').get(input.unkId)
      if (row === undefined) {
        throw new SecurityStoreError(
          `Residual unknown "${input.unkId}" is not in the ledger. List the residual unknowns of the engagement to find the id you meant.`,
          'SECURITY_STORE_RESIDUAL_UNKNOWN',
        )
      }
      const current = residualFromRow(row)
      if ((current.status === 'resolved' || current.status === 'withdrawn') && input.status === 'open') {
        throw new SecurityStoreError(
          `Residual unknown "${input.unkId}" is "${current.status}" and cannot be reopened. `
          + 'Record the new question as its own residual unknown.',
          'SECURITY_STORE_RESIDUAL_INVALID',
        )
      }
      database.statement('UPDATE residual_unknown SET status = ?, recommended_probe = ?, updated_at = ? WHERE unk_id = ?')
        .run(input.status, input.recommendedProbe ?? current.recommendedProbe ?? null, input.updatedAt, input.unkId)
      return residualFromRow(database.statement('SELECT * FROM residual_unknown WHERE unk_id = ?').get(input.unkId))
    })
  }

  /**
   * List the residual unknowns of one engagement, newest first.
   * @param engagementId - engagement identity; it must be in the ledger.
   * @param options - lifecycle state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_INVALID` for an unusable limit, and `SECURITY_STORE_CURSOR_INVALID` for a cursor of another listing.
   */
  async listResidualUnknowns(engagementId: string, options: ResidualPageOptions = {}): Promise<LedgerPage<ResidualUnknownRecord>> {
    const database = await this.open()
    this.requireEngagementRow(database, engagementId)
    const scope = 'residual:' + engagementId + ':' + (options.status ?? '*')
    const where = options.status === undefined ? 'WHERE engagement_id = ?' : 'WHERE engagement_id = ? AND status = ?'
    const parameters = options.status === undefined ? [engagementId] : [engagementId, options.status]
    const { limit, offset } = this.resolvePage(database, scope, `SELECT COUNT(*) AS total FROM residual_unknown ${where}`, options, parameters)
    const rows = database.statement(`SELECT * FROM residual_unknown ${where} ORDER BY created_at DESC, unk_id ASC LIMIT ? OFFSET ?`)
      .all(...parameters, limit + 1, offset)
    return toPage(rows, limit, offset, scope, residualFromRow)
  }

  /**
   * Seed score-point definitions the ledger does not hold yet. A row the
   * ledger already holds is never overwritten, so a definition a deployment
   * edited survives every later seeding.
   * @param points - the definitions to ensure.
   * @returns the number of definitions this call added.
   * @throws {SecurityStoreError} `SECURITY_STORE_SCORE_POINT_INVALID` when a definition is unusable.
   */
  async seedScorePoints(points: readonly ScorePointUpsert[]): Promise<number> {
    const database = await this.open()
    return database.transaction(() => {
      let added = 0
      for (const point of points) {
        assertScorePoint(point)
        const changes = database.statement(
          'INSERT OR IGNORE INTO score_point (rule_code, name, group_name, tiers, cap, dedup_scope, confirm, enabled, builtin, updated_at) '
          + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          point.ruleCode, point.name, point.groupName ?? null, JSON.stringify([...point.tiers]), point.cap, point.dedupScope,
          point.confirm === undefined ? null : JSON.stringify(point.confirm), point.enabled ? 1 : 0, point.builtin ? 1 : 0,
          point.updatedAt,
        )
        added += Number(changes.changes)
      }
      return added
    })
  }

  /**
   * Save one score-point definition, replacing the row the same rule code holds.
   * @param point - the definition to store.
   * @returns the stored definition.
   * @throws {SecurityStoreError} `SECURITY_STORE_SCORE_POINT_INVALID` when the definition is unusable.
   */
  async saveScorePoint(point: ScorePointUpsert): Promise<ScorePointRecord> {
    const database = await this.open()
    return database.transaction(() => {
      assertScorePoint(point)
      database.statement(
        'INSERT OR REPLACE INTO score_point (rule_code, name, group_name, tiers, cap, dedup_scope, confirm, enabled, builtin, updated_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        point.ruleCode, point.name, point.groupName ?? null, JSON.stringify([...point.tiers]), point.cap, point.dedupScope,
        point.confirm === undefined ? null : JSON.stringify(point.confirm), point.enabled ? 1 : 0, point.builtin ? 1 : 0,
        point.updatedAt,
      )
      return scorePointFromRow(database.statement('SELECT * FROM score_point WHERE rule_code = ?').get(point.ruleCode))
    })
  }

  /**
   * List the score-point definitions, by rule code.
   * @param options - page size and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_INVALID` for an unusable limit and `SECURITY_STORE_CURSOR_INVALID`
   * for a cursor of another listing.
   */
  async listScorePoints(options: PageOptions = {}): Promise<LedgerPage<ScorePointRecord>> {
    const database = await this.open()
    const scope = 'score-points'
    const { limit, offset } = this.resolvePage(database, scope, 'SELECT COUNT(*) AS total FROM score_point', options)
    const rows = database.statement('SELECT * FROM score_point ORDER BY rule_code ASC LIMIT ? OFFSET ?').all(limit + 1, offset)
    return toPage(rows, limit, offset, scope, scorePointFromRow)
  }

  /**
   * Record one score hit.
   *
   * A hit is only recorded when at least one evidence it cites is `observed`
   * and still active, and every evidence it cites belongs to the hit's own
   * engagement, so "no evidence, no score" holds at the write itself. Each
   * cited row is read through the evidence boundary, so a row whose content no
   * longer hashes to its id is reported instead of being counted.
   * @param input - the engagement, rule code, tier value, quantity, target, evidence ids, and the fields the call carries.
   * @returns the stored hit.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_SCORE_HIT_INVALID` when an argument is unusable or the evidence gate refuses the hit, and
   * `SECURITY_STORE_EVIDENCE_INTEGRITY` when a cited evidence row no longer hashes to its id.
   */
  async recordScoreHit(input: NewScoreHit): Promise<ScoreHitRecord> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      if (input.ruleCode.trim().length === 0) {
        throw new SecurityStoreError('A score hit needs the rule code of the score point it was recorded against.', 'SECURITY_STORE_SCORE_HIT_INVALID')
      }
      if (!Number.isInteger(input.points) || input.points < 1) {
        throw new SecurityStoreError(
          `A score hit records the tier value of its score point as a positive whole number; "${String(input.points)}" is not one.`,
          'SECURITY_STORE_SCORE_HIT_INVALID',
        )
      }
      if (!Number.isInteger(input.quantity) || input.quantity < 1) {
        throw new SecurityStoreError(
          `A score hit covers at least one unit; the quantity "${String(input.quantity)}" is not a positive whole number.`,
          'SECURITY_STORE_SCORE_HIT_INVALID',
        )
      }
      if (input.evIds.length === 0) {
        throw new SecurityStoreError(
          'A score hit without evidence scores nothing. Record the evidence of this result first and cite its id.',
          'SECURITY_STORE_SCORE_HIT_INVALID',
        )
      }
      let observed = 0
      for (const evId of input.evIds) {
        const row = database.statement('SELECT * FROM evidence WHERE id = ?').get(evId)
        if (row === undefined) {
          throw new SecurityStoreError(
            `Evidence "${evId}" is not in the ledger. Record it first, or list the evidence of the engagement to find the id you meant.`,
            'SECURITY_STORE_SCORE_HIT_INVALID',
          )
        }
        const evidence = evidenceFromRow(row)
        if (evidence.engagementId !== input.engagementId) {
          throw new SecurityStoreError(
            `Evidence "${evId}" belongs to engagement "${evidence.engagementId}", not "${input.engagementId}". A score hit may only cite evidence of its own engagement.`,
            'SECURITY_STORE_SCORE_HIT_INVALID',
          )
        }
        if (evidence.confidence === 'observed' && evidence.status === 'active') observed += 1
      }
      if (observed === 0) {
        throw new SecurityStoreError(
          'A score hit needs at least one "observed" evidence that is still active; the evidence you cited is unverified or was contradicted. '
          + 'Check the result yourself, verify the claim with security_evidence_verify, and cite the observed evidence the verification added.',
          'SECURITY_STORE_SCORE_HIT_INVALID',
        )
      }
      const id = randomUUID()
      database.statement(
        'INSERT INTO score_hit (id, engagement_id, rule_code, points, quantity, target, asset_id, service_key, system_name, data_scale, '
        + 'ipv6, self_created, status, ev_ids, proof, replay, script, notes, grant_id, created_at, updated_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id, input.engagementId, input.ruleCode, input.points, input.quantity, input.target, input.assetId ?? null,
        input.serviceKey ?? null, input.systemName ?? null, input.dataScale ?? null, input.ipv6 ? 1 : 0,
        input.selfCreated ? 1 : 0, 'active', JSON.stringify([...input.evIds]), input.proof ?? null, input.replay ?? null,
        input.script ?? null, input.notes ?? null, input.grantId ?? null, input.createdAt, input.createdAt,
      )
      return scoreHitFromRow(database.statement('SELECT * FROM score_hit WHERE id = ?').get(id))
    })
  }

  /**
   * List the score hits of one engagement, oldest first.
   * @param engagementId - engagement identity; it must be in the ledger.
   * @param options - audit state to list, page size, and continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_INVALID` for an unusable limit, and `SECURITY_STORE_CURSOR_INVALID` for a cursor of another listing.
   */
  async listScoreHits(engagementId: string, options: ScoreHitPageOptions = {}): Promise<LedgerPage<ScoreHitRecord>> {
    const database = await this.open()
    this.requireEngagementRow(database, engagementId)
    const scope = 'score-hits:' + engagementId + ':' + (options.status ?? '*')
    const where = options.status === undefined ? 'WHERE engagement_id = ?' : 'WHERE engagement_id = ? AND status = ?'
    const parameters = options.status === undefined ? [engagementId] : [engagementId, options.status]
    const { limit, offset } = this.resolvePage(database, scope, `SELECT COUNT(*) AS total FROM score_hit ${where}`, options, parameters)
    const rows = database.statement(`SELECT * FROM score_hit ${where} ORDER BY created_at ASC, id ASC LIMIT ? OFFSET ?`)
      .all(...parameters, limit + 1, offset)
    return toPage(rows, limit, offset, scope, scoreHitFromRow)
  }

  /**
   * Revoke the active score hits an overturn left without standing evidence.
   * @param engagementId - engagement the hits belong to.
   * @param hitIds - hits to revoke.
   * @param at - ISO-8601 instant of the revocation.
   * @returns the number of hits this call revoked.
   */
  async revokeScoreHits(engagementId: string, hitIds: readonly string[], at: string): Promise<number> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, engagementId)
      let revoked = 0
      for (const hitId of hitIds) {
        const changes = database.statement("UPDATE score_hit SET status = 'revoked', updated_at = ? WHERE id = ? AND engagement_id = ? AND status = 'active'")
          .run(at, hitId, engagementId)
        revoked += Number(changes.changes)
      }
      return revoked
    })
  }

  /**
   * Record the operator's human score of one engagement, replacing the score it already held.
   * @param input - the engagement, the five stage scores, the applied deductions, the total, and the recording instant.
   * @returns the stored score.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger and
   * `SECURITY_STORE_HUMAN_SCORE_INVALID` when a stage value, deduction, or total is unusable.
   */
  async recordHumanScore(input: HumanScoreUpsert): Promise<HumanScoreRecord> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      for (const stage of ['r', 's', 'e', 'p', 'o', 'total'] as const) {
        if (!Number.isInteger(input[stage])) {
          throw new SecurityStoreError(
            `The human score field "${stage}" must be a whole number; "${String(input[stage])}" is not one.`,
            'SECURITY_STORE_HUMAN_SCORE_INVALID',
          )
        }
      }
      for (const deduction of input.opsec) {
        if (deduction.code.trim().length === 0 || !Number.isInteger(deduction.points) || deduction.points < 0) {
          throw new SecurityStoreError(
            `The OPSEC deduction "${deduction.code}" needs a code and a whole number of points that is not negative.`,
            'SECURITY_STORE_HUMAN_SCORE_INVALID',
          )
        }
      }
      database.statement(
        'INSERT OR REPLACE INTO human_score (engagement_id, r, s, e, p, o, opsec, total, notes, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        input.engagementId, input.r, input.s, input.e, input.p, input.o, JSON.stringify(input.opsec),
        input.total, input.notes ?? null, input.recordedAt,
      )
      return humanScoreFromRow(database.statement('SELECT * FROM human_score WHERE engagement_id = ?').get(input.engagementId))
    })
  }

  /**
   * Read the operator's human score of one engagement.
   * @param engagementId - engagement identity.
   * @returns the stored score, or undefined when none was recorded.
   */
  async getHumanScore(engagementId: string): Promise<HumanScoreRecord | undefined> {
    const database = await this.open()
    const row = database.statement('SELECT * FROM human_score WHERE engagement_id = ?').get(engagementId)
    return row === undefined ? undefined : humanScoreFromRow(row)
  }

  /**
   * Record one POC record and index it for full-text search.
   *
   * A record may name no engagement, because a proof of concept can be reusable
   * across engagements; a record that names one must name one the ledger holds.
   * The fingerprint is the record's binding key, so it must be a non-empty text
   * of bounded length, and the body is bounded at the configured size.
   * @param input - the engagement when the record is scoped to one, the title, body, kind, fingerprint, and the fields the call carries.
   * @returns the stored record.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the named engagement is not in the ledger and
   * `SECURITY_STORE_POC_INVALID` when a field is unusable.
   */
  async recordPoc(input: NewPoc): Promise<PocRecord> {
    const database = await this.open()
    return database.transaction(() => {
      if (input.engagementId !== undefined) this.requireEngagementRow(database, input.engagementId)
      assertPoc(input, this.config.maxBodyBytes)
      const id = randomUUID()
      const tags = toJsonArray(input.tags ?? [])
      database.statement(
        'INSERT INTO poc (id, engagement_id, title, body, kind, fingerprint, tags, source, worked_count, failed_count, last_used_at, created_at, updated_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, ?)',
      ).run(
        id, input.engagementId ?? null, input.title, input.body, input.kind, input.fingerprint, tags,
        input.source ?? null, input.createdAt, input.createdAt,
      )
      // The index row is written from the stored row, so the two cannot drift apart.
      database.statement('DELETE FROM poc_fts WHERE rowid = (SELECT rowid FROM poc WHERE id = ?)').run(id)
      database.statement('INSERT INTO poc_fts (rowid, title, body, tags) VALUES ((SELECT rowid FROM poc WHERE id = ?), ?, ?, ?)')
        .run(id, input.title, input.body, tags ?? '')
      return pocFromRow(database.statement('SELECT * FROM poc WHERE id = ?').get(id))
    })
  }

  /**
   * Read one POC record.
   * @param id - record identity.
   * @returns the stored record, or undefined when the ledger holds no such record.
   */
  async getPoc(id: string): Promise<PocRecord | undefined> {
    const database = await this.open()
    const row = database.statement('SELECT * FROM poc WHERE id = ?').get(id)
    return row === undefined ? undefined : pocFromRow(row)
  }

  /**
   * Search the POC library: the records bound to one fingerprint first, then the
   * records the full-text query matches, and the most recently updated records
   * when the call carries no query. A record is listed once, by the strongest
   * way it matched.
   * @param request - the fingerprint, the full-text query, the kind, and the maximum number of hits.
   * @returns the hits in that order.
   * @throws {SecurityStoreError} `SECURITY_STORE_POC_INVALID` for an unusable kind and `SECURITY_STORE_INVALID` for an
   * unusable limit.
   */
  async searchPocs(request: PocSearchRequest): Promise<readonly PocSearchHit[]> {
    const database = await this.open()
    const requested = request.limit ?? this.config.maxPageSize
    if (!Number.isInteger(requested) || requested < 1) {
      throw new SecurityStoreError('The POC search limit must be a positive whole number of items.', 'SECURITY_STORE_INVALID')
    }
    const limit = Math.min(requested, this.config.maxPageSize)
    const kind = assertPocKind(request.kind)
    const hits: PocSearchHit[] = []
    const seen = new Set<string>()
    const collect = (rows: readonly unknown[], match: PocSearchHit['match']): void => {
      for (const row of rows) {
        if (hits.length >= limit) return
        const record = pocFromRow(row)
        if (seen.has(record.id)) continue
        seen.add(record.id)
        hits.push({ record, match })
      }
    }
    if (request.fingerprint !== undefined) {
      const where = kind === undefined ? 'WHERE fingerprint = ?' : 'WHERE fingerprint = ? AND kind = ?'
      const parameters = kind === undefined ? [request.fingerprint] : [request.fingerprint, kind]
      collect(
        database.statement(`SELECT * FROM poc ${where} ORDER BY updated_at DESC, id ASC LIMIT ?`).all(...parameters, limit),
        'fingerprint',
      )
    }
    const expression = ftsMatchExpression(request.query ?? '')
    if (expression === undefined) {
      if (hits.length < limit) {
        const where = kind === undefined ? '' : 'WHERE kind = ?'
        const parameters = kind === undefined ? [] : [kind]
        collect(
          database.statement(`SELECT * FROM poc ${where} ORDER BY updated_at DESC, id ASC LIMIT ?`).all(...parameters, limit),
          'recent',
        )
      }
      return hits
    }
    if (hits.length < limit) {
      const where = kind === undefined ? 'WHERE poc_fts MATCH ?' : 'WHERE poc_fts MATCH ? AND p.kind = ?'
      const parameters = kind === undefined ? [expression] : [expression, kind]
      collect(
        database.statement(`SELECT p.* FROM poc_fts JOIN poc p ON p.rowid = poc_fts.rowid ${where} ORDER BY rank LIMIT ?`)
          .all(...parameters, limit),
        'text',
      )
    }
    return hits
  }

  /**
   * List POC records, newest first.
   * @param options - the engagement, fingerprint, and kind to list, the page size, and the continuation cursor.
   * @returns one bounded page.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the named engagement is not in the ledger,
   * `SECURITY_STORE_POC_INVALID` for an unusable kind, `SECURITY_STORE_INVALID` for an unusable limit, and
   * `SECURITY_STORE_CURSOR_INVALID` for a cursor of another listing.
   */
  async listPocs(options: PocPageOptions = {}): Promise<LedgerPage<PocRecord>> {
    const database = await this.open()
    if (options.engagementId !== undefined) this.requireEngagementRow(database, options.engagementId)
    const kind = assertPocKind(options.kind)
    const conditions: string[] = []
    const parameters: string[] = []
    if (options.engagementId !== undefined) {
      conditions.push('engagement_id = ?')
      parameters.push(options.engagementId)
    }
    if (options.fingerprint !== undefined) {
      conditions.push('fingerprint = ?')
      parameters.push(options.fingerprint)
    }
    if (kind !== undefined) {
      conditions.push('kind = ?')
      parameters.push(kind)
    }
    const where = conditions.length === 0 ? '' : 'WHERE ' + conditions.join(' AND ')
    const scope = 'pocs:' + (options.engagementId ?? '*') + ':' + (options.fingerprint ?? '*') + ':' + (kind ?? '*')
    const { limit, offset } = this.resolvePage(database, scope, `SELECT COUNT(*) AS total FROM poc ${where}`, options, parameters)
    const rows = database.statement(`SELECT * FROM poc ${where} ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
      .all(...parameters, limit + 1, offset)
    return toPage(rows, limit, offset, scope, pocFromRow)
  }

  /**
   * Record one use of one POC record, and move the record's counters.
   *
   * The evidence rule is the score ledger's own: every `evIds` entry must be an
   * evidence row of the use's own engagement, and at least one of them must be
   * `observed` and still active, so a use without evidence is never stored. Each
   * cited row is read through the evidence boundary, so a row whose content no
   * longer hashes to its id is reported instead of being counted. A `worked` use
   * adds one to the worked count, a `failed` use one to the failed count, and a
   * `partial` use moves neither; every use moves the last-used instant.
   * @param input - the POC, the engagement, the target, the outcome, the evidence ids, and the fields the call carries.
   * @returns the appended row and the POC record as this call left it.
   * @throws {SecurityStoreError} `SECURITY_STORE_ENGAGEMENT_UNKNOWN` when the engagement is not in the ledger,
   * `SECURITY_STORE_POC_UNKNOWN` when the POC is not, `SECURITY_STORE_POC_USE_INVALID` when an argument is unusable or
   * the evidence gate refuses the use, and `SECURITY_STORE_EVIDENCE_INTEGRITY` when a cited evidence row no longer
   * hashes to its id.
   */
  async recordPocUse(input: NewPocUse): Promise<PocUseResult> {
    const database = await this.open()
    return database.transaction(() => {
      this.requireEngagementRow(database, input.engagementId)
      const pocRow = database.statement('SELECT * FROM poc WHERE id = ?').get(input.pocId)
      if (pocRow === undefined) {
        throw new SecurityStoreError(
          `POC "${input.pocId}" is not in the ledger. Record it first, or search the library to find the id you meant.`,
          'SECURITY_STORE_POC_UNKNOWN',
        )
      }
      if (!POC_USE_OUTCOMES.includes(input.outcome)) {
        throw new SecurityStoreError(
          `A POC use records how the use ended, which must be one of ${POC_USE_OUTCOMES.join(', ')}; "${input.outcome}" is not one.`,
          'SECURITY_STORE_POC_USE_INVALID',
        )
      }
      if (input.evIds.length === 0) {
        throw new SecurityStoreError(
          'A POC use without evidence proves nothing. Record the evidence of this result first and cite its id.',
          'SECURITY_STORE_POC_USE_INVALID',
        )
      }
      let observed = 0
      for (const evId of input.evIds) {
        const row = database.statement('SELECT * FROM evidence WHERE id = ?').get(evId)
        if (row === undefined) {
          throw new SecurityStoreError(
            `Evidence "${evId}" is not in the ledger. Record it first, or list the evidence of the engagement to find the id you meant.`,
            'SECURITY_STORE_POC_USE_INVALID',
          )
        }
        const evidence = evidenceFromRow(row)
        if (evidence.engagementId !== input.engagementId) {
          throw new SecurityStoreError(
            `Evidence "${evId}" belongs to engagement "${evidence.engagementId}", not "${input.engagementId}". A POC use may only cite evidence of its own engagement.`,
            'SECURITY_STORE_POC_USE_INVALID',
          )
        }
        if (evidence.confidence === 'observed' && evidence.status === 'active') observed += 1
      }
      if (observed === 0) {
        throw new SecurityStoreError(
          'A POC use needs at least one "observed" evidence that is still active; the evidence you cited is unverified or was contradicted. '
          + 'Check the result yourself, verify the claim with security_evidence_verify, and cite the observed evidence the verification added.',
          'SECURITY_STORE_POC_USE_INVALID',
        )
      }
      const id = randomUUID()
      database.statement(
        'INSERT INTO poc_use (id, poc_id, engagement_id, target, outcome, ev_ids, notes, grant_id, created_at) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id, input.pocId, input.engagementId, input.target, input.outcome, JSON.stringify([...input.evIds]),
        input.notes ?? null, input.grantId ?? null, input.createdAt,
      )
      const worked = input.outcome === 'worked' ? 1 : 0
      const failed = input.outcome === 'failed' ? 1 : 0
      database.statement(
        'UPDATE poc SET worked_count = worked_count + ?, failed_count = failed_count + ?, last_used_at = ?, updated_at = ? WHERE id = ?',
      ).run(worked, failed, input.createdAt, input.createdAt, input.pocId)
      return {
        use: pocUseFromRow(database.statement('SELECT * FROM poc_use WHERE id = ?').get(id)),
        poc: pocFromRow(database.statement('SELECT * FROM poc WHERE id = ?').get(input.pocId)),
      }
    })
  }

  /** Open the database once, or return the connection the first accessor opened. */
  private async open(): Promise<LedgerDatabase> {
    const existing = this.database
    if (existing !== undefined) return existing
    this.opening ??= this.create()
    try {
      const database = await this.opening
      this.database = database
      return database
    } finally {
      this.opening = undefined
    }
  }

  /** Open the file, prepare the schema, and import the engagement files of the first milestone. */
  private async create(): Promise<LedgerDatabase> {
    const path = clhHomePath('security', 'ledger.db')
    const handle = await openDatabase(path, this.config.busyTimeoutMs)
    const database = new LedgerDatabase(handle, path)
    try {
      database.transaction(() => {
        prepareSchema(handle, {
          path,
          onStep: (step) => { this.ctx.logger.info('cinlan-security-store: upgrading "%s" from schema version %d to %d', path, step.from, step.to) },
        })
      })
      const imported = await importEngagementFiles(database, clhHomePath('security', 'engagements'), (directory, reason) => {
        this.ctx.logger.warn('cinlan-security-store: engagement "%s" is not imported: %s', directory, reason)
      })
      if (imported > 0) this.ctx.logger.info('cinlan-security-store: imported %d engagement record(s) from the engagement files', imported)
    } catch (error: unknown) {
      database.close()
      throw error
    }
    if (this.disposed) {
      database.close()
      throw new SecurityStoreError('The security ledger store was unloaded while its database was opening; open it again.', 'SECURITY_STORE_CLOSED')
    }
    return database
  }

  /** One engagement row, or undefined when the ledger holds no such engagement. */
  private engagementRow(database: LedgerDatabase, id: string): unknown {
    return database.statement('SELECT * FROM engagement WHERE id = ?').get(id)
  }

  /** One engagement row, or the refusal every write and scoped read of an unknown engagement fails with. */
  private requireEngagementRow(database: LedgerDatabase, id: string): unknown {
    const row = this.engagementRow(database, id)
    if (row === undefined) {
      throw new SecurityStoreError(
        `Engagement "${id}" is not in the ledger. Open it first, or list the engagements to find the id you meant.`,
        'SECURITY_STORE_ENGAGEMENT_UNKNOWN',
      )
    }
    return row
  }

  /**
   * Resolve one listing request into a page size and a row offset.
   * @param database - the open database.
   * @param scope - the listing the cursor must belong to.
   * @param countSql - statement returning the listing's row count as `total`.
   * @param options - the caller's page size and cursor.
   * @param parameters - values the count statement binds, in order.
   * @returns the capped page size and the row offset.
   */
  private resolvePage(
    database: LedgerDatabase,
    scope: string,
    countSql: string,
    options: PageOptions,
    parameters: readonly string[] = [],
  ): ResolvedPage {
    const requested = options.limit ?? this.config.maxPageSize
    if (!Number.isInteger(requested) || requested < 1) {
      throw new SecurityStoreError('The listing limit must be a positive whole number of items.', 'SECURITY_STORE_INVALID')
    }
    const limit = Math.min(requested, this.config.maxPageSize)
    const row = database.statement(countSql).get(...parameters)
    const total = (row as Record<string, unknown> | undefined)?.['total']
    if (typeof total !== 'number') {
      throw new SecurityStoreError('Security ledger listing count is not a number', 'SECURITY_STORE_CORRUPT')
    }
    const offset = options.cursor === undefined ? 0 : decodeCursor(options.cursor, scope, total)
    return { limit, offset }
  }
}

/**
 * Refuse one POC record the ledger cannot store.
 * @param input - the record a caller wants stored.
 * @param maxBodyBytes - largest body the store accepts, in bytes of UTF-8.
 * @throws {SecurityStoreError} `SECURITY_STORE_POC_INVALID` when a field is unusable.
 */
function assertPoc(input: NewPoc, maxBodyBytes: number): void {
  const invalid = (reason: string): never => {
    throw new SecurityStoreError(`A POC record cannot be stored: ${reason}`, 'SECURITY_STORE_POC_INVALID')
  }
  if (input.title.trim().length === 0) invalid('the title must not be empty')
  if (input.title.length > POC_TITLE_MAX_LENGTH) {
    invalid(`the title is longer than the ${String(POC_TITLE_MAX_LENGTH)} characters a title may hold; put the rest in the body`)
  }
  if (input.body.trim().length === 0) invalid('the body must not be empty')
  const bytes = Buffer.byteLength(input.body, 'utf8')
  if (bytes > maxBodyBytes) {
    invalid(`the body is ${String(bytes)} bytes, more than the ${String(maxBodyBytes)} bytes one record may hold; `
      + 'shorten the body, or raise "maxBodyBytes" in the security store configuration')
  }
  if (!POC_KINDS.includes(input.kind)) invalid(`the kind must be one of ${POC_KINDS.join(', ')}`)
  if (input.fingerprint.trim().length === 0) {
    invalid('the fingerprint must name what the record is bound to, such as the product, version, or banner it was written against')
  }
  if (input.fingerprint.length > POC_FINGERPRINT_MAX_LENGTH) {
    invalid(`the fingerprint is longer than the ${String(POC_FINGERPRINT_MAX_LENGTH)} characters a fingerprint may hold`)
  }
  const tags = input.tags ?? []
  if (tags.length > POC_TAGS_MAX) invalid(`a record may carry at most ${String(POC_TAGS_MAX)} tags`)
  if (tags.some(tag => tag.trim().length === 0)) invalid('every tag must not be empty')
}

/**
 * Prove one kind filter names a kind the ledger stores.
 * @param kind - the kind a caller asked for, when it asked for one.
 * @returns the kind, or undefined when the call named none.
 * @throws {SecurityStoreError} `SECURITY_STORE_POC_INVALID` when the kind is not one the ledger stores.
 */
function assertPocKind(kind: PocKind | undefined): PocKind | undefined {
  if (kind === undefined) return undefined
  if (!POC_KINDS.includes(kind)) {
    throw new SecurityStoreError(
      `The POC kind must be one of ${POC_KINDS.join(', ')}; "${kind}" is not one.`,
      'SECURITY_STORE_POC_INVALID',
    )
  }
  return kind
}

/**
 * Refuse one score-point definition the ledger cannot store.
 * @param point - the definition a caller wants stored.
 * @throws {SecurityStoreError} `SECURITY_STORE_SCORE_POINT_INVALID` when a field is unusable.
 */
function assertScorePoint(point: ScorePointUpsert): void {
  const invalid = (reason: string): never => {
    throw new SecurityStoreError(`Score point "${point.ruleCode}" cannot be stored: ${reason}`, 'SECURITY_STORE_SCORE_POINT_INVALID')
  }
  if (point.ruleCode.trim().length === 0) invalid('the rule code must not be empty')
  if (point.name.trim().length === 0) invalid('the name must not be empty')
  if (point.tiers.length === 0 || point.tiers.some(tier => !Number.isInteger(tier) || tier < 1)) {
    invalid('the tiers must hold at least one positive whole number')
  }
  if (!Number.isInteger(point.cap) || point.cap < 0) invalid('the cap must be a whole number that is not negative')
  if (!SCORE_DEDUP_SCOPES.includes(point.dedupScope)) {
    invalid(`the dedup scope must be one of ${SCORE_DEDUP_SCOPES.join(', ')}`)
  }
  if (point.confirm !== undefined) {
    for (const member of ['need', 'proof', 'replay', 'script'] as const) {
      if (typeof point.confirm[member] !== 'string') invalid(`the confirm wording has no text "${member}"`)
    }
  }
}

/**
 * Cut one fetched row window into a page.
 * @param rows - the rows the statement returned, one more than the page holds when more exist.
 * @param limit - the page size.
 * @param offset - the row offset this page starts at.
 * @param scope - the listing the continuation cursor belongs to.
 * @param convert - row-to-record conversion of the listing.
 * @returns the page, with a continuation cursor only when more rows exist.
 */
function toPage<Row, Item>(
  rows: readonly Row[],
  limit: number,
  offset: number,
  scope: string,
  convert: (row: Row) => Item,
): LedgerPage<Item> {
  const hasMore = rows.length > limit
  return {
    items: rows.slice(0, limit).map(convert),
    ...hasMore ? { nextCursor: encodeCursor(scope, offset + limit) } : {},
  }
}

export default CinlanSecurityStore
