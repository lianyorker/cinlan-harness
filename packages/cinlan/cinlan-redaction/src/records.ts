/**
 * Files under `<Harness home>/redaction`: the per-day request summaries and
 * the archived rule sets. Neither holds a redacted value. Session records are
 * not files: they are the `plugin:cinlan-redaction/request` records of the
 * Session log, which this module lists and validates.
 *
 * @module @cinlan/clh-cinlan-redaction/src/records
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { appendPluginRecord, pluginRecordOf, type Session, type SessionEvent } from '@cinlan/clh-session'
import { SUMMARY_DAYS } from './settings.ts'
import type { RedactionDaySummary, RedactionFieldExcerpt, RedactionRequestHit, RedactionRequestRecord, RedactionRequestSummary, RedactionSettings } from './types.ts'

/** Name of the Session record of one request. */
export const REQUEST_RECORD = 'plugin:cinlan-redaction/request'

/** Local day of one time. */
function dayOf(time: number): string {
  const date = new Date(time)
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function emptyDay(day: string): RedactionDaySummary {
  return { day, requests: 0, replaced: 0, warned: 0, blocked: 0, byKind: {}, byHour: new Array<number>(24).fill(0) }
}

/**
 * Build the Session record of one rewritten request.
 * @param input - what the request carried and what rewriting found.
 * @returns the record; it holds no redacted value.
 */
export function buildRecord(input: {
  readonly time: number
  readonly turn: number | null
  readonly step: number | null
  readonly provider: string
  readonly model: string
  readonly purpose: string | undefined
  readonly fingerprint: string
  readonly replaced: number
  readonly warned: number
  readonly blocked: number
  readonly tookMs: number
  readonly hits: readonly RedactionRequestHit[]
  readonly excerpts: readonly RedactionFieldExcerpt[]
}): RedactionRequestRecord {
  return {
    v: 1,
    id: randomUUID(),
    time: new Date(input.time).toISOString(),
    turn: input.turn,
    step: input.step,
    provider: input.provider,
    model: input.model,
    ...input.purpose === undefined ? {} : { purpose: input.purpose },
    fingerprint: input.fingerprint,
    values: new Set(input.hits.map(hit => hit.placeholder)).size,
    replaced: input.replaced,
    warned: input.warned,
    blocked: input.blocked,
    tookMs: input.tookMs,
    hits: input.hits,
    ...input.excerpts.length === 0 ? {} : { excerpts: input.excerpts },
  }
}

/**
 * Commit one request record to a Session log.
 * @param session - Session the request belongs to.
 * @param record - the record.
 * @returns the sequence number of the committed record.
 */
export function commitRecord(session: Session, record: RedactionRequestRecord): number {
  return appendPluginRecord(session, REQUEST_RECORD, record)
}

function record(value: unknown): value is RedactionRequestRecord {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>
  return data['v'] === 1 && typeof data['id'] === 'string' && typeof data['time'] === 'string'
    && typeof data['provider'] === 'string' && typeof data['model'] === 'string' && typeof data['fingerprint'] === 'string'
    && typeof data['replaced'] === 'number' && typeof data['warned'] === 'number' && typeof data['blocked'] === 'number'
    && typeof data['tookMs'] === 'number' && Array.isArray(data['hits'])
}

/**
 * Read the request records of a Session log, newest first.
 * @param events - the events of one Session.
 * @param limit - most records to return.
 * @returns the records without their hit details.
 */
export function listRecords(events: readonly SessionEvent[], limit: number): RedactionRequestSummary[] {
  const out: RedactionRequestSummary[] = []
  for (let index = events.length - 1; index >= 0 && out.length < limit; index--) {
    const event = events[index]
    const plugin = event === undefined ? undefined : pluginRecordOf(event)
    if (plugin === undefined || plugin.type !== REQUEST_RECORD || !record(plugin.data)) continue
    out.push(summarize(plugin.data))
  }
  return out
}

/**
 * Read one request record of a Session log.
 * @param events - the events of one Session.
 * @param requestId - identifier of the record.
 * @returns the record, or undefined when the log holds none with that id.
 */
export function findRecord(events: readonly SessionEvent[], requestId: string): RedactionRequestRecord | undefined {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]
    const plugin = event === undefined ? undefined : pluginRecordOf(event)
    if (plugin === undefined || plugin.type !== REQUEST_RECORD || !record(plugin.data)) continue
    if (plugin.data.id === requestId) return plugin.data
  }
  return undefined
}

/**
 * Drop the hit details of one record.
 * @param record - the complete record.
 * @returns the record without its hit details.
 */
export function summarize(record: RedactionRequestRecord): RedactionRequestSummary {
  const { hits: _hits, ...summary } = record
  return summary
}

/** The summary of one day with one record counted in. */
function withRecord(summary: RedactionDaySummary, record: RedactionRequestRecord): RedactionDaySummary {
  const hour = new Date(record.time).getHours()
  const byHour = [...summary.byHour]
  byHour[hour] = (byHour[hour] ?? 0) + record.replaced
  const byKind = { ...summary.byKind }
  for (const hit of record.hits) byKind[hit.kind] = (byKind[hit.kind] ?? 0) + hit.count
  return {
    day: summary.day, requests: summary.requests + 1, replaced: summary.replaced + record.replaced,
    warned: summary.warned + record.warned, blocked: summary.blocked + record.blocked, byKind, byHour,
  }
}

/** Whether a stored day summary is usable. */
function validDay(value: unknown): value is RedactionDaySummary {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>
  return typeof data['day'] === 'string' && typeof data['requests'] === 'number' && typeof data['replaced'] === 'number'
    && typeof data['warned'] === 'number' && typeof data['blocked'] === 'number'
    && typeof data['byKind'] === 'object' && data['byKind'] !== null && Array.isArray(data['byHour'])
}

/** The files under the redaction directory and the writes queued onto them. */
export class RedactionHome {
  private readonly days = new Map<string, RedactionDaySummary>()
  private readonly archived = new Set<string>()
  private queue: Promise<void> = Promise.resolve()

  /**
   * @param directory - `<Harness home>/redaction`.
   * @param retentionDays - days a summary file is kept.
   * @param warn - receiver of a write failure.
   */
  constructor(
    readonly directory: string,
    private readonly retentionDays: number,
    private readonly warn: (message: string, error: unknown) => void,
  ) {}

  /** Path of the placeholder key. */
  get keyPath(): string {
    return join(this.directory, 'placeholder-key')
  }

  /** Create the directory and drop summary files older than the retention. */
  async open(): Promise<void> {
    await this.enqueue(async () => {
      await mkdir(this.directory, { recursive: true, mode: 0o700 })
      const daily = join(this.directory, 'daily')
      await mkdir(daily, { recursive: true, mode: 0o700 })
      const cutoff = Date.now() - this.retentionDays * 86_400_000
      for (const name of await readdir(daily)) {
        const time = Date.parse(`${name.replace(/\.json$/u, '')}T00:00:00`)
        if (Number.isNaN(time) || time >= cutoff) continue
        await rm(join(daily, name), { force: true })
      }
    })
  }

  /** Run one file operation after those already queued; a failure reaches the warn receiver only. */
  private enqueue(operation: () => Promise<void>): Promise<void> {
    const run = this.queue.then(operation).catch((error: unknown) => {
      this.warn('redaction: a summary or rule archive file could not be written', error)
    })
    this.queue = run
    return run
  }

  private async write(path: string, value: unknown): Promise<void> {
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  }

  /**
   * Count one record into the summary of its day and store the summary.
   * @param record - the record to count.
   * @returns when the summary is stored.
   */
  add(record: RedactionRequestRecord): Promise<void> {
    return this.enqueue(async () => {
      const day = dayOf(Date.parse(record.time))
      const summary = withRecord(this.days.get(day) ?? await this.readDay(day) ?? emptyDay(day), record)
      this.days.set(day, summary)
      await this.write(join(this.directory, 'daily', `${day}.json`), summary)
    })
  }

  private async readDay(day: string): Promise<RedactionDaySummary | undefined> {
    try {
      const stored: unknown = JSON.parse(await readFile(join(this.directory, 'daily', `${day}.json`), 'utf8'))
      return validDay(stored) ? stored : undefined
    } catch (error) {
      // A summary that was never written is the ordinary first request of a day.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  /**
   * Store the rule set of one fingerprint once, so an old record can be read against the rules that produced it.
   * @param fingerprint - rule fingerprint.
   * @param settings - settings the fingerprint was computed from.
   * @returns when the archive is stored, or immediately when this process stored it already.
   */
  async archive(fingerprint: string, settings: RedactionSettings): Promise<void> {
    if (this.archived.has(fingerprint)) return
    this.archived.add(fingerprint)
    const directory = join(this.directory, 'rules')
    await this.enqueue(async () => {
      await mkdir(directory, { recursive: true, mode: 0o700 })
      await this.write(join(directory, `${fingerprint}.json`), { v: 1, fingerprint, settings })
    })
  }

  /**
   * Read the stored summaries of the last seven days.
   * @returns one entry per day that has a summary file, oldest first.
   */
  async summary(): Promise<RedactionDaySummary[]> {
    const out: RedactionDaySummary[] = []
    for (let back = SUMMARY_DAYS - 1; back >= 0; back--) {
      const day = dayOf(Date.now() - back * 86_400_000)
      const summary = this.days.get(day) ?? await this.readDay(day)
      if (summary !== undefined) out.push(summary)
    }
    return out
  }
}
