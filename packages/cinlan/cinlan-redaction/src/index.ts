/**
 * Host service behind the `redaction` Remote namespace and the request
 * rewriting of outbound model calls. While redaction is enabled, every model
 * request that passes `ctx.llm.stream()` has the text of its system prompt,
 * conversation messages, and tool definitions replaced by placeholders before
 * the adapter sees it, the model's replies have those placeholders replaced by
 * the values again, and each rewritten or hit-bearing request leaves a record in
 * the Session log. The Session log and the interface keep the values the caller
 * wrote; only the placeholder key, the daily summaries, and the rule archives
 * are files, and none of them holds a redacted value.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-redaction
 */

import { performance } from 'node:perf_hooks'
import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { brandString } from '@cinlan/clh-brand'
import { clhHomePath } from '@cinlan/clh-home-paths'
import type {} from '@cinlan/clh-llm'
import type { GenerateOptions, StreamChunk } from '@cinlan/clh-llm'
import type {} from '@cinlan/clh-session'
import type { Session, SessionEvent, SessionId } from '@cinlan/clh-session'
import type {} from '@cinlan/clh-session-persistence'
import type SettingsForms from '@cinlan/clh-settings'
import type {} from '@cinlan/clh-config-editor'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import { compileOptions, RedactionEngine, RedactionRuleError, rulesFingerprint, settingsEnabled } from './engine.ts'
import { buildRecord, commitRecord, findRecord, listRecords, RedactionHome } from './records.ts'
import { RedactionRefusal, restoreStream, rewriteRequest } from './rewriter.ts'
import { CONFIG_SCHEMA, PERSONAL_KIND_NAMES, readSettings, SETTING_FIELDS, type Config } from './settings.ts'
import { PlaceholderStore } from './store.ts'
import type {} from './types.ts'
import type {
  RedactionDescribe, RedactionPreview, RedactionRequestRecord, RedactionRequestSummary, RedactionSettingChange,
  RedactionSettings, RedactionUpdateResult,
} from './types.ts'

export type * from './types.ts'
export { CONFIG_SCHEMA }
export { RedactionRuleError } from './engine.ts'
export { RedactionRefusal } from './rewriter.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the `redaction` Remote namespace and of outbound request redaction. */
    redaction: CinlanRedaction
  }
}

/** Most records one list answers. */
const MAX_LISTED_RECORDS = 500

/** Default number of records one list answers. */
const DEFAULT_LISTED_RECORDS = 50

/** Events one stored-log page reads. */
const LOG_READ_WINDOW = 512

/** Turn and step the Session log names last for one Session. */
interface Position {
  turn: number | null
  step: number | null
}

/**
 * The redaction Host service. It registers its request listener only while at
 * least one finder is enabled, reads the settings in force at each request, and
 * refuses a request it cannot rewrite instead of sending it as written.
 */
export class CinlanRedaction extends TypertRemoteService {
  /** The model runtime whose requests this service rewrites. */
  static inject = ['llm']

  /** Loader schema of the service configuration. */
  static Config = CONFIG_SCHEMA

  /** Default number of records one list answers. */
  static readonly defaultListedRecords = DEFAULT_LISTED_RECORDS

  /** uid of the fiber that mounted this service; it names the profile entry of its settings form. */
  private readonly ownerUid: number | null
  private readonly home: RedactionHome
  private readonly store: PlaceholderStore
  private readonly positions = new Map<SessionId, Position>()
  private compiled: { readonly fingerprint: string; readonly engine: RedactionEngine } | undefined

  /**
   * @param ctx - Host context carrying the model runtime.
   * @param config - resolved service configuration.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'redaction')
    this.ownerUid = ctx.fiber.uid
    const logger = ctx.logger('redaction')
    this.home = new RedactionHome(clhHomePath('redaction'), config.retentionDays, (message, error) => { logger.warn(message, error) })
    this.store = new PlaceholderStore(this.home.keyPath, config.restoreCapacity)
    ctx.on('session/event', (session: Session, event: SessionEvent) => {
      if (event.type === 'turn/start') this.positions.set(session.id, { turn: event.data.turn, step: null })
      else if (event.type === 'step/start') {
        const prior = this.positions.get(session.id)
        const step = prior?.turn === event.data.turn ? prior.step ?? event.data.step : event.data.step
        this.positions.set(session.id, { turn: event.data.turn, step })
      }
    })
    ctx.on('session/disposed', (session: Session) => { this.positions.delete(session.id) })
    ctx.on('llm/stream', (options, next) => this.requests(options, next), { prepend: true, global: true })
    void this.home.open()
  }

  /** Id of the profile entry that mounts this service; the Settings namespace of its settings form. */
  private get entryId(): string | undefined {
    return this.ctx.get('configEditor')?.entries().find(entry => entry.fiber?.uid === this.ownerUid)?.options.id
  }

  /** Let a request through unchanged while redaction is disabled; the settings in force decide per request. */
  private requests(
    options: GenerateOptions, next: (replacement?: GenerateOptions) => AsyncIterable<StreamChunk>,
  ): AsyncIterable<StreamChunk> {
    return settingsEnabled(readSettings(this.config)) ? this.dispatch(options, next) : next()
  }

  /**
   * Rewrite one request, record what was found, and restore the reply; any failure refuses the request.
   *
   * A rewritten request reaches the adapter through `next(replacement)`, so it is dispatched
   * under the call the loop prepared for the request the listener received: no second exact-model
   * resolution, and every other `llm/stream` listener and the Session log keep the request as
   * written. The record below is what lets the sent text be rebuilt from the Session log.
   */
  private async* dispatch(
    options: GenerateOptions, next: (replacement?: GenerateOptions) => AsyncIterable<StreamChunk>,
  ): AsyncIterable<StreamChunk> {
    const started = performance.now()
    let rewritten: ReturnType<typeof rewriteRequest>
    try {
      rewritten = rewriteRequest(options, this.engine(), this.config.excerptTotalChars)
    } catch (error) {
      throw this.refusal(error)
    }
    if (rewritten.hits.length === 0) {
      yield* next()
      return
    }
    const position = this.positionOf(options.sessionId)
    const record = buildRecord({
      time: Date.now(),
      turn: position.turn,
      step: position.step,
      provider: options.provider,
      model: options.model,
      purpose: options.purpose,
      fingerprint: this.compiled?.fingerprint ?? '',
      replaced: rewritten.replaced,
      warned: rewritten.warned,
      blocked: rewritten.hits.filter(hit => hit.action === 'block').reduce((sum, hit) => sum + hit.count, 0),
      tookMs: Math.round(performance.now() - started),
      hits: rewritten.hits,
      excerpts: rewritten.excerpts,
    })
    const session = options.sessionId === undefined ? undefined : this.ctx.get('sessions')?.get(options.sessionId)
    if (session !== undefined) {
      try {
        commitRecord(session, record)
      } catch (error) {
        throw new RedactionRefusal('REDACTION_RECORD_FAILED', `redaction: the record of the request could not enter the Session log; ${this.detail(error)}`)
      }
    }
    void this.home.archive(record.fingerprint, this.settings)
    void this.home.add(record)
    if (rewritten.blocked) throw new RedactionRefusal('REDACTION_BLOCKED', 'redaction: a value in this request is configured to block the request')
    if (rewritten.request === options) {
      yield* next()
      return
    }
    yield* restoreStream(next(rewritten.request), this.store)
  }

  /** Turn a masking failure into the refusal of the request. */
  private refusal(error: unknown): HarnessError {
    if (error instanceof RedactionRuleError) return new RedactionRefusal('REDACTION_RULE_INVALID', error.message)
    if (error instanceof HarnessError) return error
    return new RedactionRefusal('REDACTION_FAILED', `redaction: the engine failed; the request was refused; ${this.detail(error)}`)
  }

  /** Message of an error without its stack. */
  private detail(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }

  /** The engine of the rule set in force, compiled again whenever the settings change its fingerprint. */
  private engine(): RedactionEngine {
    const settings = this.settings
    const fingerprint = rulesFingerprint(settings)
    const prior = this.compiled
    if (prior !== undefined && prior.fingerprint === fingerprint) return prior.engine
    const engine = new RedactionEngine(compileOptions(settings), this.store, this.config.cacheEntries, fingerprint)
    this.compiled = { fingerprint, engine }
    return engine
  }

  /** The settings in force for the next request. */
  private get settings(): RedactionSettings {
    return readSettings(this.config)
  }

  /** Turn and step of one Session; a Session this process has not seen is seeded from its log once. */
  private positionOf(sessionId: SessionId | undefined): Position {
    if (sessionId === undefined) return { turn: null, step: null }
    const tracked = this.positions.get(sessionId)
    if (tracked !== undefined) return tracked
    const position: Position = { turn: null, step: null }
    const session = this.ctx.get('sessions')?.get(sessionId)
    if (session !== undefined) {
      // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
      const events = session.snapshotEvents()
      for (let index = events.length - 1; index >= 0 && (position.turn === null || position.step === null); index--) {
        const event = events[index]
        if (event?.type === 'turn/start' && position.turn === null) position.turn = event.data.turn
        else if (event?.type === 'step/start' && position.step === null) { position.step = event.data.step; position.turn = event.data.turn }
      }
    }
    return position
  }

  // ---- the `redaction` Remote namespace ----

  /**
   * Read the settings in force, their revision and fingerprint, and the summaries of the last seven days.
   * @returns the description the Settings page shows.
   * @throws {RemoteError} `redaction/service-unavailable` when the composition mounts no Settings service or the
   * service has no profile entry, and `redaction/failed` when a summary file could not be read.
   */
  @Remote
  async describe(): Promise<RedactionDescribe> {
    const settings = this.settings
    let summary
    try {
      summary = await this.home.summary()
    } catch (error) {
      throw new RemoteError('redaction/failed', 'the daily summaries could not be read', { detail: this.detail(error) })
    }
    return {
      settings,
      revision: this.descriptor().revision,
      enabled: settingsEnabled(settings),
      fingerprint: rulesFingerprint(settings),
      placeholderKeyReady: this.store.persistent,
      summary,
    }
  }

  /** The settings form descriptor of this service's profile entry. */
  private descriptor(): { readonly revision: number } {
    const settings = this.ctx.get('settings')
    if (settings === undefined || this.entryId === undefined) throw this.unavailableSettings()
    const descriptor = settings.describe().find(row => row.ns === this.entryId)
    if (descriptor === undefined) throw this.unavailableSettings()
    return descriptor
  }

  /**
   * Edit settings fields of the plugin's profile entry. The edits hold for the next request; an edit that names an
   * unknown field or an unusable rule, or that carries a revision another write already moved past, changes nothing.
   * @param changes - field paths with their next values; a `null` value removes an array element or resets a field.
   * @param revision - revision `describe()` answered.
   * @returns the settings in force after the edits.
   * @throws {RemoteError} `redaction/invalid-request` for an unknown field or an unusable rule,
   * `redaction/revision-conflict` when the settings changed since they were read, and
   * `redaction/service-unavailable` when the edits cannot be persisted in this composition.
   */
  @Remote
  async update(changes: readonly RedactionSettingChange[], revision: number): Promise<RedactionUpdateResult> {
    const settings = this.ctx.get('settings')
    if (settings === undefined || this.entryId === undefined) throw this.unavailableSettings()
    for (const change of changes) {
      if (change.path.length === 0 || !SETTING_FIELDS.has(change.path[0] ?? '')) {
        throw new RemoteError('redaction/invalid-request', 'an edit names a field that is not a redaction setting', { detail: change.path.join('.') })
      }
      if (change.path[0] === 'kinds' && (change.path.length !== 2 || !PERSONAL_KIND_NAMES.includes(change.path[1] ?? ''))) {
        throw new RemoteError('redaction/invalid-request', 'an edit names a personal-data kind that does not exist', { detail: change.path.join('.') })
      }
      const listField = change.path[0] === 'words' || change.path[0] === 'rules' || change.path[0] === 'allow'
      if (change.path[0] !== 'kinds' && !listField && change.path.length !== 1) {
        throw new RemoteError('redaction/invalid-request', 'an edit names a path below a field that holds one value', { detail: change.path.join('.') })
      }
    }
    const before = this.settings
    try {
      await settings.mutate(this.entryId, changes.map(change => change.value === null
        ? { op: 'unset', path: change.path }
        : { op: 'set', path: change.path, value: change.value }), revision)
    } catch (error) {
      throw this.writeFailure(error)
    }
    let detail: string | undefined
    try {
      compileOptions(this.settings)
    } catch (error) {
      detail = this.detail(error)
    }
    if (detail !== undefined) {
      // The edits are stored already: put their fields back, so the rule set in force stays usable.
      const undone = await this.restore(before, changes, settings, this.entryId)
      if (!undone) throw new RemoteError('redaction/failed', 'the edits produce an unusable rule set and could not be undone', { detail })
      throw new RemoteError('redaction/invalid-request', 'the edits produce an unusable rule set', { detail })
    }
    const after = this.settings
    return {
      settings: after,
      revision: this.descriptor().revision,
      fingerprint: rulesFingerprint(after),
      enabled: settingsEnabled(after),
    }
  }

  /**
   * Put back every field the edits changed, to the value in force before them.
   * @param before - settings in force before the edits.
   * @param changes - the edits to undo.
   * @param settings - Settings service holding the plugin's profile entry.
   * @param entryId - id of the plugin's profile entry.
   * @returns whether every field is back; a failed undo leaves the listener refusing requests.
   */
  private async restore(
    before: RedactionSettings, changes: readonly RedactionSettingChange[], settings: Pick<SettingsForms, 'mutate'>, entryId: string,
  ): Promise<boolean> {
    const fields: Readonly<Record<string, unknown>> = {
      secrets: before.secrets, personal: before.personal, kinds: before.kinds, words: before.words, wordsAnyCase: before.wordsAnyCase,
      wordsWhole: before.wordsWhole, rules: before.rules, allow: before.allow, actions: before.actions,
    }
    const touched = new Set(changes.map(change => change.path[0] === 'kinds' ? `kinds.${change.path[1] ?? ''}` : change.path[0] ?? ''))
    const ops = [...touched].map((touchedPath) => {
      const dot = touchedPath.indexOf('.')
      return dot < 0
        ? { op: 'set' as const, path: [touchedPath], value: fields[touchedPath] }
        : { op: 'set' as const, path: ['kinds', touchedPath.slice(dot + 1)], value: ({ ...before.kinds })[touchedPath.slice(dot + 1)] ?? false }
    })
    try {
      await settings.mutate(entryId, ops)
      return true
    } catch (error) {
      this.ctx.logger('redaction').warn(`redaction: an unusable settings edit could not be undone; ${this.detail(error)}`)
      return false
    }
  }

  /** Map a failed settings write to the namespace's Remote error. */
  private writeFailure(error: unknown): RemoteError {
    const code = (error as { code?: unknown } | null)?.code
    if (code === 'SETTINGS_CONFLICT') {
      const conflict = error as { expected: number; actual: number }
      return new RemoteError('redaction/revision-conflict', 'the settings changed since they were read', { expected: conflict.expected, actual: conflict.actual })
    }
    if (code === 'NO_SETTINGS') return this.unavailableSettings()
    return new RemoteError('redaction/invalid-request', 'the settings could not be written', { detail: this.detail(error) })
  }

  /** The error for a composition that cannot persist settings edits. */
  private unavailableSettings(): RemoteError {
    return new RemoteError('redaction/service-unavailable', 'the Settings service or the profile entry of the redaction service is not mounted', { service: 'settings' })
  }

  /**
   * Rewrite one text with the settings in force, without recording a request.
   * @param text - text to rewrite.
   * @returns the rewritten text and one entry per distinct value.
   * @throws {RemoteError} `redaction/invalid-request` when the rule set is not usable.
   */
  @Remote
  preview(text: string): RedactionPreview {
    let outcome
    try {
      outcome = this.engine().mask(text)
    } catch (error) {
      throw new RemoteError('redaction/invalid-request', 'the rule set is not usable', { detail: this.detail(error) })
    }
    return { text: outcome.text, replaced: outcome.replaced, hits: outcome.hits.map(({ count: _count, ...hit }) => hit) }
  }

  /**
   * List the request records of one Session, newest first, without hit details.
   * @param sessionId - the Session whose records to list.
   * @param limit - most records to return; at most 500, and 50 when omitted.
   * @returns the records.
   * @throws {RemoteError} `redaction/service-unavailable` when a stored Session needs a persistence service the
   * composition does not mount, `redaction/unknown-session` when no Session has the id, and `redaction/failed`
   * when the stored log could not be read.
   */
  @Remote
  async listRequests(sessionId: string, limit?: number): Promise<readonly RedactionRequestSummary[]> {
    const events = await this.sessionEvents(sessionId)
    return listRecords(events, Math.min(Math.max(1, Math.trunc(limit ?? DEFAULT_LISTED_RECORDS)), MAX_LISTED_RECORDS))
  }

  /**
   * Read one request record of one Session with its hit details.
   * @param sessionId - the Session that holds the record.
   * @param requestId - identifier of the record.
   * @returns the record.
   * @throws {RemoteError} `redaction/unknown-session` when no Session has the id, `redaction/unknown-request`
   * when its log holds no record with the request id, `redaction/service-unavailable` for a stored Session
   * without a persistence service, and `redaction/failed` when the stored log could not be read.
   */
  @Remote
  async getRequest(sessionId: string, requestId: string): Promise<RedactionRequestRecord> {
    const record = findRecord(await this.sessionEvents(sessionId), requestId)
    if (record === undefined) throw new RemoteError('redaction/unknown-request', 'the Session holds no redaction record with that id', { requestId })
    return record
  }

  /** Read every event of a live or stored Session. */
  private async sessionEvents(sessionId: string): Promise<readonly SessionEvent[]> {
    const id = brandString<SessionId>(sessionId)
    const sessions = this.ctx.get('sessions')
    const live = sessions?.get(id)
    if (live !== undefined) {
      // oxlint-disable-next-line typescript/no-deprecated -- Existing Session history read; migration deferred.
      return live.snapshotEvents()
    }
    const persistence = this.ctx.get('sessionPersistence')
    if (persistence === undefined) {
      if (sessions === undefined) throw new RemoteError('redaction/service-unavailable', 'no Session store is mounted', { service: 'sessions' })
      throw new RemoteError('redaction/service-unavailable', 'a stored Session needs the session persistence service', { service: 'sessionPersistence' })
    }
    let stored
    try {
      stored = await persistence.stat(id)
    } catch (error) {
      throw new RemoteError('redaction/failed', 'the stored Session could not be read', { detail: this.detail(error) })
    }
    if (stored === undefined) throw new RemoteError('redaction/unknown-session', 'no Session has that id', { sessionId })
    try {
      const handle = await persistence.open(id, 'read')
      try {
        const events: SessionEvent[] = []
        for (let offset = 0; ; offset += LOG_READ_WINDOW) {
          const page = await handle.read(offset, LOG_READ_WINDOW)
          events.push(...page.events)
          if (page.events.length < LOG_READ_WINDOW) break
        }
        return events
      } finally {
        await handle.close()
      }
    } catch (error) {
      if (error instanceof RemoteError) throw error
      throw new RemoteError('redaction/failed', 'the stored Session could not be read', { detail: this.detail(error) })
    }
  }
}

export default CinlanRedaction
