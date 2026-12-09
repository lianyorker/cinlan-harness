/**
 * Host service behind the POC knowledge base: the reusable proof-of-concept
 * records bound to a fingerprint, the three-layer read-only search over them,
 * and the evidence-gated backfill that records how a record actually behaved.
 *
 * The service owns no storage of its own — every record lives in the ledger
 * database `ctx.securityStore` owns — and it registers no tool and no
 * `tools/pre-execute` listener: only the session entry offers the model
 * `security_poc_record`, `security_poc_search`, and `security_poc_backfill`.
 *
 * The three layers are the local library, the deployment's playbook corpus, and
 * this machine's nuclei templates. Every layer is read only: the service
 * searches, indexes, and reports, and it never runs a template, a script, or a
 * command. `security_exec` remains the only execution entry.
 *
 * Every free-text field a record carries is redacted in the operation that
 * writes, through the redaction the evidence ledger publishes, so a stored
 * record holds the placeholders the engagement discipline fixes and never a
 * host, an account, or a credential. The fingerprint is the one field stored as
 * written, because a search matches it exactly; a fingerprint that still looks
 * like a credential is refused instead of being stored.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-poc-kb
 */

import { isAbsolute } from 'node:path'
import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { compileRedactRules, redactValue } from '@cinlan/clh-cinlan-security-evidence/redact'
import type { CompiledRedactRule, RedactRule } from '@cinlan/clh-cinlan-security-evidence/redact'
import type {} from '@cinlan/clh-cinlan-security-store'
import type {
  PocRecord, PocSearchHit as LibrarySearchHit, PocUseResult,
} from '@cinlan/clh-cinlan-security-store/types'
import {
  containsAll, describe, matchTerms, nucleiEntries, NUCLEI_EXTENSIONS, playbookEntries, PLAYBOOK_EXTENSIONS, scanCorpus,
  snippetAround,
} from './corpus.ts'
import type { NucleiEntry, PlaybookEntry } from './corpus.ts'
import { SecurityPocKbError } from './errors.ts'
import { assertFts5 } from './fts-probe.ts'
import type { Fts5Mode } from './fts-probe.ts'
import type {
  LayerNote, PocLayerHit, PocLibraryHit, PocSearchInput, PocSearchResult, PocUseWrite, PocWrite,
} from './types.ts'
import { backfillArgsError, pocArgsError, searchArgsError } from './validate.ts'

export type * from './types.ts'
export type { SecurityPocKbErrorCode } from './errors.ts'
export type { NucleiHeader } from './nuclei.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the POC library, the three-layer search, and the evidence-gated backfill. */
    securityPocKb: CinlanSecurityPocKb
  }
}

/** The corpora, the bounds, and the full-text capability this package runs with. */
export interface Config {
  /** Playbook files or directories to index, read only; every path must be absolute. */
  readonly playbookPaths: readonly string[]
  /** Nuclei template directory or file to index, read only; it must be absolute when it is set. */
  readonly nucleiTemplatesPath?: string
  /** Most files one corpus scan reads, and most directories it enters. */
  readonly maxPlaybookFiles: number
  /** Most bytes one corpus scan reads from one file. */
  readonly maxCorpusFileBytes: number
  /** Most hits one search returns, and the most each layer may contribute. */
  readonly maxResults: number
  /** Milliseconds a corpus index is reused before it is rebuilt. */
  readonly corpusTtlMs: number
  /** How the FTS5 capability is decided: `probe` asks the driver, `unavailable` declares it missing; any other text is refused at load. */
  readonly fts5: string
  /** Extra redaction rules the deployment declares; the built-in rules always run and cannot be switched off. */
  readonly redactPatterns: readonly RedactRule[]
}

/** The Config as the composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  playbookPaths?: readonly string[]
  nucleiTemplatesPath?: string
  maxPlaybookFiles?: number
  maxCorpusFileBytes?: number
  maxResults?: number
  corpusTtlMs?: number
  fts5?: string
  redactPatterns?: readonly RedactRule[]
}

/** The corpus index one service instance caches, and the notes the index carries. */
interface CorpusIndex {
  /** Milliseconds since the epoch at which the index was built. */
  readonly builtAt: number
  /** The indexed playbook files. */
  readonly playbook: readonly PlaybookEntry[]
  /** The indexed nuclei templates. */
  readonly nuclei: readonly NucleiEntry[]
  /** Layers that produced no index at all. */
  readonly skipped: readonly LayerNote[]
  /** Layers that were read but cut by a bound, or whose files could not all be read. */
  readonly truncated: readonly LayerNote[]
}

/**
 * The POC knowledge base's owner. Every method validates its own arguments in
 * the operation that writes, so a caller that bypasses the tools cannot record
 * a POC the tools would refuse.
 */
export class CinlanSecurityPocKb extends Service {
  /** The ledger database this service reads and writes. */
  static inject = ['securityStore']

  /** Schema for {@link Config}. */
  static Config = z.object({
    playbookPaths: z.array(z.string()).default([]),
    nucleiTemplatesPath: z.string(),
    maxPlaybookFiles: z.number().step(1).min(1).default(2000),
    maxCorpusFileBytes: z.number().step(1).min(1).default(1_048_576),
    maxResults: z.number().step(1).min(1).default(50),
    corpusTtlMs: z.number().step(1).min(0).default(600_000),
    fts5: z.string().default('probe'),
    redactPatterns: z.array(z.object({
      pattern: z.string().required(),
      placeholder: z.string().required(),
    })).default([]),
  }) as z<ConfigInput, Config>

  /** The corpus index this instance built, or undefined until the first search builds it. */
  private corpus: CorpusIndex | undefined

  /** The deployment redaction rules, compiled once for this instance; the built-in rules always run. */
  private readonly rules: readonly CompiledRedactRule[]

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved corpora, bounds, and full-text capability.
   * @throws {SecurityPocKbError} `SECURITY_POC_FTS_UNAVAILABLE` when this runtime cannot create the FTS5 index the
   * library search runs on, and `SECURITY_POC_INVALID_ARGS` when a configured path is not absolute or the full-text
   * mode is unknown.
   */
  constructor(ctx: Context, readonly config: Config) {
    super(ctx, 'securityPocKb')
    this.rules = compileRedactRules(config.redactPatterns)
    assertFts5(assertCorpusConfig(config))
  }

  /**
   * Record one POC record in the local library, redacting every free-text field
   * first. The title, the body, every tag, and the source are stored as the
   * redaction left them; the fingerprint is stored as written so a search can
   * match it exactly, and a fingerprint that still looks like a credential is
   * refused.
   * @param input - the engagement when the record is scoped to one, the title, body, kind, fingerprint, and the fields the call carries.
   * @returns the stored record.
   * @throws {SecurityPocKbError} `SECURITY_POC_INVALID_ARGS` when an argument is unusable or the fingerprint looks like a
   * credential, and the store's own failures when the engagement is unknown or the body is larger than the store accepts.
   */
  async recordPoc(input: PocWrite): Promise<PocRecord> {
    const invalid = pocArgsError(input)
    if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')
    // The fingerprint is stored as written, because a search matches it exactly; one that still looks like a credential is refused.
    if (redactValue(input.fingerprint, this.rules).withheld) {
      throw new SecurityPocKbError(
        'Tool "security_poc_record" cannot record the POC: "fingerprint" still looks like a credential after redaction. '
        + 'A fingerprint is the product, version, or banner the record is bound to and is stored exactly as written so a search can match it; '
        + 'call it again with a fingerprint that carries no credential.',
        'SECURITY_POC_INVALID_ARGS',
      )
    }
    const record = await this.ctx.securityStore.recordPoc({
      title: this.redact('title', input.title),
      body: this.redact('body', input.body),
      kind: input.kind,
      fingerprint: input.fingerprint,
      createdAt: new Date().toISOString(),
      ...input.engagementId === undefined ? {} : { engagementId: input.engagementId },
      ...input.tags === undefined ? {} : { tags: input.tags.map(tag => this.redact('tags', tag)) },
      ...input.source === undefined ? {} : { source: this.redact('source', input.source) },
    })
    this.ctx.logger.info(
      'cinlan-security-poc-kb: tool=security_poc_record poc="%s" kind=%s fingerprint="%s" target="%s" engagement="%s" grant="%s"',
      record.id, record.kind, input.fingerprint, input.target, input.engagementId ?? '-', input.grantId ?? '-',
    )
    return record
  }

  /**
   * Search the three layers and report what each one answered.
   *
   * The local library is read first: the records bound to the fingerprint, then
   * the records the query matches, then the most recently updated records when
   * the call carries no query. The playbook corpus and the nuclei index follow,
   * each matched by the same terms as text. A layer that cannot be read is
   * skipped and named in `skipped`; a layer a bound cut is named in
   * `truncated`. Nothing here contacts a target and nothing here runs a
   * template.
   * @param input - the fingerprint, the query, the kind, and the maximum number of hits.
   * @returns the hits in layer order, with the notes of the layers that could not answer in full.
   * @throws {SecurityPocKbError} `SECURITY_POC_INVALID_ARGS` when an argument is unusable.
   */
  async search(input: PocSearchInput): Promise<PocSearchResult> {
    const invalid = searchArgsError(input, this.config.maxResults)
    if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')
    const limit = input.limit ?? this.config.maxResults
    const results: PocLayerHit[] = []
    const skipped: LayerNote[] = []
    const truncated: LayerNote[] = []
    try {
      const hits = await this.ctx.securityStore.searchPocs({
        limit,
        ...input.fingerprint === undefined ? {} : { fingerprint: input.fingerprint },
        ...input.query === undefined ? {} : { query: input.query },
        ...input.kind === undefined ? {} : { kind: input.kind },
      })
      for (const hit of hits) {
        if (results.length >= limit) break
        results.push(libraryHit(hit))
      }
    } catch (error: unknown) {
      skipped.push({ layer: 'library', reason: `the local POC library could not be read (${describe(error)})` })
    }
    const terms = matchTerms(input)
    const corpus = await this.index()
    skipped.push(...corpus.skipped)
    truncated.push(...corpus.truncated)
    for (const entry of corpus.playbook) {
      if (results.length >= limit) break
      if (!containsAll(`${entry.title}\n${entry.text}`, terms)) continue
      results.push({
        layer: 'playbook',
        path: entry.path,
        title: entry.title,
        snippet: snippetAround(entry.text, terms),
        truncated: entry.truncated,
      })
    }
    for (const entry of corpus.nuclei) {
      if (results.length >= limit) break
      const header = entry.header
      if (!containsAll([header.id, header.name, header.severity ?? '', ...header.tags].join('\n'), terms)) continue
      results.push({
        layer: 'nuclei',
        id: header.id,
        name: header.name,
        tags: [...header.tags],
        path: entry.path,
        ...header.severity === undefined ? {} : { severity: header.severity },
      })
    }
    return { results, skipped, truncated }
  }

  /**
   * Record one use of one POC record: the append-only row, the counters it
   * moves, and the evidence gate the ledger applies.
   * @param input - the POC, the engagement, the target, the outcome, the evidence ids, and the fields the call carries.
   * @returns the appended row and the POC record as this call left it.
   * @throws {SecurityPocKbError} `SECURITY_POC_INVALID_ARGS` when an argument is unusable, and the store's own
   * failures when the POC or the engagement is unknown or the evidence gate refuses the use.
   */
  async backfill(input: PocUseWrite): Promise<PocUseResult> {
    const invalid = backfillArgsError(input)
    if (invalid !== undefined) throw new SecurityPocKbError(invalid, 'SECURITY_POC_INVALID_ARGS')
    return this.ctx.securityStore.recordPocUse({ ...input, createdAt: new Date().toISOString() })
  }

  /** Drop the cached corpus index, so the next search reads the corpora again. */
  invalidateCorpus(): void {
    this.corpus = undefined
  }

  /**
   * Redact one free-text field before it is stored, and log what redaction did to it.
   * @param field - the field the value belongs to, named in the log line.
   * @param value - the text the caller wants to store.
   * @returns the text to store: the redacted value, or the withheld placeholder when a credential shape survived redaction.
   */
  private redact(field: string, value: string): string {
    const redacted = redactValue(value, this.rules)
    if (redacted.withheld) {
      this.ctx.logger.warn(
        'cinlan-security-poc-kb: the "%s" of a record still looked like a credential after redaction and was withheld', field)
    } else if (redacted.redacted) {
      this.ctx.logger.info('cinlan-security-poc-kb: the "%s" of a record was redacted before it was stored', field)
    }
    return redacted.text
  }

  /**
   * The corpus index of this instance: the cached one while it is younger than
   * the configured lifetime, and a freshly scanned one otherwise.
   * @returns the index and the notes its scan produced.
   */
  private async index(): Promise<CorpusIndex> {
    const cached = this.corpus
    if (cached !== undefined && Date.now() - cached.builtAt < this.config.corpusTtlMs) return cached
    const skipped: LayerNote[] = []
    const truncated: LayerNote[] = []
    const bounds = { maxFiles: this.config.maxPlaybookFiles, maxFileBytes: this.config.maxCorpusFileBytes }
    let playbook: readonly PlaybookEntry[] = []
    let nuclei: readonly NucleiEntry[] = []
    if (this.config.playbookPaths.length === 0) {
      skipped.push({ layer: 'playbook', reason: 'no playbook path is configured, so no playbook corpus is indexed' })
    } else {
      const scan = await scanCorpus(this.config.playbookPaths, { ...bounds, extensions: PLAYBOOK_EXTENSIONS })
      if (scan.files.length === 0 && scan.unreadable.length > 0) {
        skipped.push({ layer: 'playbook', reason: scan.unreadable.join('; ') })
      } else {
        playbook = playbookEntries(scan)
        if (scan.truncated) {
          truncated.push({
            layer: 'playbook',
            reason: `the playbook corpus was cut at ${String(this.config.maxPlaybookFiles)} files or directories`,
          })
        }
        if (scan.unreadable.length > 0) truncated.push({ layer: 'playbook', reason: scan.unreadable.join('; ') })
      }
    }
    const templates = this.config.nucleiTemplatesPath
    if (templates === undefined) {
      skipped.push({ layer: 'nuclei', reason: 'no nuclei templates path is configured, so no template index is built' })
    } else {
      const scan = await scanCorpus([templates], { ...bounds, extensions: NUCLEI_EXTENSIONS })
      if (scan.files.length === 0 && scan.unreadable.length > 0) {
        skipped.push({ layer: 'nuclei', reason: scan.unreadable.join('; ') })
      } else {
        nuclei = nucleiEntries(scan)
        if (scan.truncated) {
          truncated.push({
            layer: 'nuclei',
            reason: `the nuclei index was cut at ${String(this.config.maxPlaybookFiles)} files or directories`,
          })
        }
        if (scan.unreadable.length > 0) truncated.push({ layer: 'nuclei', reason: scan.unreadable.join('; ') })
      }
    }
    const built: CorpusIndex = { builtAt: Date.now(), playbook, nuclei, skipped, truncated }
    this.corpus = built
    return built
  }
}

/**
 * Refuse a configuration the corpora cannot be read under.
 * @param config - the resolved configuration.
 * @returns the full-text mode, proven to be one this package runs.
 * @throws {SecurityPocKbError} `SECURITY_POC_INVALID_ARGS` when a corpus path is relative or the full-text mode is unknown.
 */
function assertCorpusConfig(config: Config): Fts5Mode {
  const paths = [...config.playbookPaths, ...config.nucleiTemplatesPath === undefined ? [] : [config.nucleiTemplatesPath]]
  for (const path of paths) {
    if (!isAbsolute(path)) {
      throw new SecurityPocKbError(
        `The POC knowledge base corpus path "${path}" is not absolute. Configure an absolute path, so the index does not depend on the working directory the Harness was started from.`,
        'SECURITY_POC_INVALID_ARGS',
      )
    }
  }
  if (config.fts5 !== 'probe' && config.fts5 !== 'unavailable') {
    throw new SecurityPocKbError(
      `The POC knowledge base "fts5" mode must be "probe" or "unavailable"; "${config.fts5}" is neither.`,
      'SECURITY_POC_INVALID_ARGS',
    )
  }
  return config.fts5
}

/**
 * Convert one library hit into the search result the model reads.
 * @param hit - the hit the ledger returned.
 * @returns the hit of the library layer.
 */
function libraryHit(hit: LibrarySearchHit): PocLibraryHit {
  const record = hit.record
  return {
    layer: 'library',
    match: hit.match,
    pocId: record.id,
    title: record.title,
    body: record.body,
    kind: record.kind,
    tags: [...record.tags],
    reliability: {
      workedCount: record.workedCount,
      failedCount: record.failedCount,
      ...record.lastUsedAt === undefined ? {} : { lastUsedAt: record.lastUsedAt },
    },
    updatedAt: record.updatedAt,
    ...record.engagementId === undefined ? {} : { engagementId: record.engagementId },
    ...record.fingerprint === undefined ? {} : { fingerprint: record.fingerprint },
    ...record.source === undefined ? {} : { source: record.source },
  }
}

export default CinlanSecurityPocKb
