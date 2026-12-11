/**
 * Host service behind the `securityAdmin` Remote namespace: the settings
 * page's reads and writes of the security-research services.
 *
 * The service registers no tool, no prompt section, and no session entry, so
 * nothing here is model-visible: a browser calls these methods, and the
 * session log records none of them. It owns no rule of its own. Every method
 * forwards to the service that owns the data — `securityScope` for the grant
 * store, `securityBackend`, `securityEgress`, and `securityToolkit` for the
 * execution facts, and `securityScore` for the score points and the human
 * score — and reports a missing owner as `security-admin/service-unavailable`
 * instead of failing at load, so a composition that mounts only part of the
 * security tree still loads this service.
 *
 * `saveGrant()`, `removeGrant()`, `saveScorePoint()`, and `recordHumanScore()`
 * are the repository's only write path to those records.
 * `describeSessionPreset(sessionId)` is a read of one session's stored log
 * through the official session-persistence channel; it changes nothing, and
 * no method here switches a session's preset.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-admin
 */

import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { brandString } from '@cinlan/clh-brand'
import { Remote, RemoteError, TypertRemoteService } from '@cinlan/clh-typert-protocol'
import type {} from '@cinlan/clh-session'
import type { SessionId } from '@cinlan/clh-session/types'
import type {} from '@cinlan/clh-session-persistence'
import type { SessionPersistenceSnapshot } from '@cinlan/clh-session-persistence'
import type {} from '@cinlan/clh-agent-preset-registry'
import type {} from '@cinlan/clh-cinlan-security-scope'
import type {} from '@cinlan/clh-cinlan-security-backend'
import type {} from '@cinlan/clh-cinlan-security-egress'
import type {} from '@cinlan/clh-cinlan-security-toolkit'
import type {} from '@cinlan/clh-cinlan-security-score'
import type { Grant } from '@cinlan/clh-cinlan-security-scope/types'
import type { BackendView } from '@cinlan/clh-cinlan-security-backend/types'
import type { EgressVerification } from '@cinlan/clh-cinlan-security-egress/types'
import type { PreflightReport } from '@cinlan/clh-cinlan-security-toolkit/types'
import type { HumanScoreView, HumanScoreWrite, ScorePointSave, ScoreRule } from '@cinlan/clh-cinlan-security-score/types'
import type {
  BackendConfigView, EgressConfigView, GrantListingView, PreflightOptions, PresetSelection, SessionPresetView,
  ToolkitConfigView, ToolkitView,
} from './types.ts'

export type * from './types.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Host owner of the `securityAdmin` Remote namespace. */
    securityAdmin: CinlanSecurityAdmin
  }
}

/** The stable codes of a refusal the owning service raised for an unusable request. */
const INVALID_CODES: ReadonlySet<string> = new Set([
  'SECURITY_SCOPE_GRANT_INVALID',
  'SECURITY_SCORE_CONFIG_INVALID',
  'SECURITY_SCORE_HUMAN_INVALID',
  'SECURITY_SCORE_INVALID_ARGS',
])

/**
 * Events one `describeSessionPreset()` read asks the stored log for at a time.
 * The window bounds one page of the explicit asynchronous read; the answer
 * itself is bounded by `maxPresetSelections`.
 */
const LOG_READ_WINDOW = 512

/** What one call named, so a refusal can repeat it. */
interface Named {
  /** The grant the call named. */
  readonly grantId?: string
  /** The backend the call named. */
  readonly backendId?: string
}

/** Limits this package applies while reading. */
export interface Config {
  /** Maximum number of preset selections one `describeSessionPreset()` answer carries; the most recent ones win. */
  readonly maxPresetSelections: number
}

/**
 * The settings page's Host owner. The grant store is the only service it
 * requires; every other service is read through `ctx.get()` at call time.
 */
export class CinlanSecurityAdmin extends TypertRemoteService {
  /** The grant store this service reads and writes. */
  static inject = ['securityScope']

  /** Schema for {@link Config}. */
  static Config: z<Config> = z.object({
    maxPresetSelections: z.number().step(1).min(1).default(16),
  })

  /**
   * @param ctx - Host context carrying the grant store.
   * @param config - resolved read limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'securityAdmin')
  }

  /**
   * List the grants the store holds, the files that carry none, and the authorization mode in force.
   * @returns the validated records, every file the read skipped with its reason, and the authorization mode.
   * @throws {RemoteError} `security-admin/failed` when the store could not be listed.
   */
  @Remote
  async listGrants(): Promise<GrantListingView> {
    try {
      return { ...await this.ctx.securityScope.listGrants(), authorization: this.ctx.securityScope.authorization }
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Save one grant record, replacing the record of the same id. The owning
   * service validates the record and reads its directory back before it answers.
   * @param grant - the record to save.
   * @throws {RemoteError} `security-admin/invalid-request` when the id is not a record identity or the record is
   * invalid, and `security-admin/failed` when the record could not be written.
   */
  @Remote
  async saveGrant(grant: Grant): Promise<void> {
    try {
      await this.ctx.securityScope.saveGrant(grant)
    } catch (error) {
      throw this.failure(error, { grantId: grant.id })
    }
  }

  /**
   * Remove one grant record. The next authorization question no longer sees it.
   * @param id - the record identity to remove.
   * @throws {RemoteError} `security-admin/invalid-request` when the id is not a record identity,
   * `security-admin/grant-missing` when the store holds no record of that id, and `security-admin/failed`
   * when the file exists but could not be removed.
   */
  @Remote
  async removeGrant(id: string): Promise<void> {
    try {
      await this.ctx.securityScope.removeGrant(id)
    } catch (error) {
      throw this.failure(error, { grantId: id })
    }
  }

  /**
   * List every declared execution backend with its resolved connection facts.
   * @returns one view per declared backend, in registration order.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no backend service,
   * and `security-admin/failed` when a backend could not be read.
   */
  @Remote
  async listBackends(): Promise<readonly BackendView[]> {
    const backend = this.ctx.get('securityBackend')
    if (backend === undefined) throw this.unavailable('securityBackend')
    try {
      const views: BackendView[] = []
      for (const id of backend.ids()) views.push(await backend.describe(id))
      return views
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Read the limits the backend registry applies to every run. A backend's own
   * declaration and its resolved connection facts are `listBackends()`'s answer.
   * @returns the per-backend concurrency limit, the longest run budget, the bytes kept per output stream, and the
   * tunnel acceptance deadline.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no backend service.
   */
  @Remote
  describeBackendConfig(): BackendConfigView {
    const backend = this.ctx.get('securityBackend')
    if (backend === undefined) throw this.unavailable('securityBackend')
    return {
      maxConcurrentPerBackend: backend.config.maxConcurrentPerBackend,
      maxTimeoutMs: backend.config.maxTimeoutMs,
      maxOutputBytes: backend.config.maxOutputBytes,
      tunnelTimeoutMs: backend.config.tunnelTimeoutMs,
    }
  }

  /**
   * Read the egress record the policy service holds for every backend, without probing.
   * @returns one record per declared backend; a backend that was never verified answers `unknown`.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no egress service or
   * no backend service, and `security-admin/failed` when a record could not be read.
   */
  @Remote
  async describeEgress(): Promise<readonly EgressVerification[]> {
    const egress = this.ctx.get('securityEgress')
    if (egress === undefined) throw this.unavailable('securityEgress')
    const ids = this.backendIds()
    try {
      const records: EgressVerification[] = []
      for (const id of ids) records.push(await egress.describe(id))
      return records
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Read the probe endpoints, the probe program, and the verification lifetime
   * the egress policy runs with. The arguments of the probe program stay with
   * the deployment.
   * @returns the declared endpoints, the program that reads one machine's egress address, the DNS probe or null, and
   * the milliseconds a verification stays fresh.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no egress service.
   */
  @Remote
  describeEgressConfig(): EgressConfigView {
    const egress = this.ctx.get('securityEgress')
    if (egress === undefined) throw this.unavailable('securityEgress')
    const { egressProbeUrls, probeCommand, egressDnsProbe, verifyTtlMs } = egress.config
    return {
      egressProbeUrls: [...egressProbeUrls],
      probeProgram: probeCommand.program,
      dnsProbe: egressDnsProbe === undefined ? null : { name: egressDnsProbe.name, argv: [...egressDnsProbe.argv] },
      verifyTtlMs,
    }
  }

  /**
   * Verify the egress of one backend, or of every declared backend, and answer the records.
   * The call changes no configuration; it runs the probes the policy service owns.
   * @param backendId - the backend to verify; omission verifies every declared backend.
   * @returns the verification records, one per backend the call covered.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no egress service or
   * no backend service, `security-admin/unknown-backend` when the named backend is not declared, and
   * `security-admin/failed` when a verification could not be completed.
   */
  @Remote
  async verifyEgress(backendId?: string): Promise<readonly EgressVerification[]> {
    const egress = this.ctx.get('securityEgress')
    if (egress === undefined) throw this.unavailable('securityEgress')
    const ids = backendId === undefined ? this.backendIds() : [backendId]
    try {
      const records: EgressVerification[] = []
      for (const id of ids) records.push(await egress.verify(id))
      return records
    } catch (error) {
      throw this.failure(error, backendId === undefined ? {} : { backendId })
    }
  }

  /**
   * Read the toolchain findings the toolchain service holds for every backend, without probing.
   * @returns one view per declared backend; a backend that was never probed carries no findings.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no toolchain service
   * or no backend service.
   */
  @Remote
  describeToolkit(): readonly ToolkitView[] {
    const toolkit = this.ctx.get('securityToolkit')
    if (toolkit === undefined) throw this.unavailable('securityToolkit')
    return this.backendIds().map(backendId => ({ backendId, toolchain: toolkit.describe(backendId) ?? null }))
  }

  /**
   * Read the tool manifest and the probe limits the toolchain service runs with.
   * The commands that prove a tool stays with the deployment: the answer states
   * what is declared, which action classes it serves, and whether a version
   * command and tunnel proxy arguments are declared.
   * @returns one entry per declared tool, in declaration order, and the freshness and timeout of a probe.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no toolchain service.
   */
  @Remote
  describeToolkitConfig(): ToolkitConfigView {
    const toolkit = this.ctx.get('securityToolkit')
    if (toolkit === undefined) throw this.unavailable('securityToolkit')
    return {
      tools: toolkit.config.tools.map(tool => ({
        name: tool.name,
        requiredFor: [...tool.requiredFor],
        versionDeclared: tool.versionArgv !== undefined,
        proxyDeclared: tool.proxyArgs !== undefined,
      })),
      probeTtlMs: toolkit.config.probeTtlMs,
      probeTimeoutMs: toolkit.config.probeTimeoutMs,
    }
  }

  /**
   * Report the readiness of one backend, or of every declared backend, and answer the reports.
   * The call changes no configuration; it probes the declared tools and verifies egress.
   * @param backendId - the backend to check; omission checks every declared backend.
   * @param options - `force` to probe the toolchain and verify egress again although fresh findings and a fresh
   * record are cached; omission reuses what the toolchain service holds.
   * @returns the preflight reports, one per backend the call covered.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no toolchain service
   * or no backend service, `security-admin/unknown-backend` when the named backend is not declared, and
   * `security-admin/failed` when a check could not be completed.
   */
  @Remote
  async preflight(backendId?: string, options?: PreflightOptions): Promise<readonly PreflightReport[]> {
    const toolkit = this.ctx.get('securityToolkit')
    if (toolkit === undefined) throw this.unavailable('securityToolkit')
    const ids = backendId === undefined ? this.backendIds() : [backendId]
    const probeOptions = options?.force === true ? { force: true } : {}
    try {
      const reports: PreflightReport[] = []
      for (const id of ids) reports.push(await toolkit.preflight(id, probeOptions))
      return reports
    } catch (error) {
      throw this.failure(error, backendId === undefined ? {} : { backendId })
    }
  }

  /**
   * Drop the cached toolchain findings of every declared backend, so the next decision probes again.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no toolchain service
   * or no backend service.
   */
  @Remote
  invalidateToolkit(): void {
    const toolkit = this.ctx.get('securityToolkit')
    if (toolkit === undefined) throw this.unavailable('securityToolkit')
    for (const id of this.backendIds()) toolkit.invalidate(id)
  }

  /**
   * Drop the cached egress verification of one backend and of every pool entry
   * it declares, or of every declared backend, so the next decision verifies again.
   * @param backendId - the backend to drop; omission drops every declared backend.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no egress service or
   * no backend service, and `security-admin/unknown-backend` when the named backend is not declared.
   */
  @Remote
  invalidateEgress(backendId?: string): void {
    const egress = this.ctx.get('securityEgress')
    if (egress === undefined) throw this.unavailable('securityEgress')
    const declared = this.backendIds()
    if (backendId !== undefined && !declared.includes(backendId)) {
      throw new RemoteError('security-admin/unknown-backend', 'no registered backend has that id', { backendId })
    }
    for (const id of backendId === undefined ? declared : [backendId]) egress.invalidate(id)
  }

  /**
   * List the score points this deployment runs with.
   * @returns every score point, the ledger's order first.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no score service,
   * and `security-admin/failed` when the ledger could not be read.
   */
  @Remote
  async listScorePoints(): Promise<readonly ScoreRule[]> {
    const score = this.ctx.get('securityScore')
    if (score === undefined) throw this.unavailable('securityScore')
    try {
      return await score.listScorePoints()
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Save one score-point definition. A field the call omits keeps the value the ledger holds.
   * @param point - the definition to save.
   * @returns the stored definition.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no score service,
   * `security-admin/invalid-request` when the definition is unusable, and `security-admin/failed` otherwise.
   */
  @Remote
  async saveScorePoint(point: ScorePointSave): Promise<ScoreRule> {
    const score = this.ctx.get('securityScore')
    if (score === undefined) throw this.unavailable('securityScore')
    try {
      return await score.saveScorePoint(point)
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Read the operator's human score of one engagement.
   * @param engagementId - the engagement to read.
   * @returns the score with its grade, or null when none was recorded.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no score service,
   * and `security-admin/failed` when the ledger could not be read.
   */
  @Remote
  async getHumanScore(engagementId: string): Promise<HumanScoreView | null> {
    const score = this.ctx.get('securityScore')
    if (score === undefined) throw this.unavailable('securityScore')
    try {
      return await score.getHumanScore(engagementId) ?? null
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Record the operator's human score of one engagement. No model tool reaches this record.
   * @param engagementId - the engagement the score belongs to.
   * @param input - the five stage scores, the OPSEC violations that occurred, and notes.
   * @returns the stored score with the grade its total earns.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no score service,
   * `security-admin/invalid-request` for an unusable stage score or violation code, and `security-admin/failed`
   * when the ledger could not be written.
   */
  @Remote
  async recordHumanScore(engagementId: string, input: HumanScoreWrite): Promise<HumanScoreView> {
    const score = this.ctx.get('securityScore')
    if (score === undefined) throw this.unavailable('securityScore')
    try {
      return await score.recordHumanScore(engagementId, input)
    } catch (error) {
      throw this.failure(error)
    }
  }

  /**
   * Read what one session's stored log records about the preset it runs.
   *
   * The read is the official session-persistence read: a `read` handle pages
   * the stored log and nothing is written. The answer is the preset of the last
   * `agent-preset/selected` event, or the creation header's preset when the
   * session never selected one, the creation header's own preset, and the most
   * recent selections in sequence order. A session created under one preset
   * that later selected another therefore still reports the preset it was
   * created with. A session whose events are not stored cannot be read through this
   * channel, so a live session with no stored log is reported as a failure
   * rather than as an unknown session.
   * @param sessionId - the session to read.
   * @returns the current preset, the creation header's preset, and the recent selections.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no session persistence,
   * `security-admin/unknown-session` when no stored session has the id, and `security-admin/failed` when the log
   * could not be read or the session is live without a stored log.
   */
  @Remote
  async describeSessionPreset(sessionId: string): Promise<SessionPresetView> {
    const persistence = this.ctx.get('sessionPersistence')
    if (persistence === undefined) throw this.unavailable('sessionPersistence')
    const id = brandString<SessionId>(sessionId)
    let stored: SessionPersistenceSnapshot | undefined
    try {
      stored = await persistence.stat(id)
    /* v8 ignore next 3 -- stat rejects only when the storage backend cannot read its own metadata. */
    } catch (error) {
      throw this.failure(error)
    }
    if (stored === undefined) {
      if (this.ctx.get('sessions')?.get(id) !== undefined) {
        throw new RemoteError('security-admin/failed', 'the session is live but has no stored log to read', {
          detail: `session "${sessionId}" is not stored`,
        })
      }
      throw new RemoteError('security-admin/unknown-session', 'no stored session has that id', { sessionId })
    }
    const selections: PresetSelection[] = []
    try {
      const handle = await persistence.open(id, 'read')
      try {
        for (let offset = 0; ; offset += LOG_READ_WINDOW) {
          const { events } = await handle.read(offset, LOG_READ_WINDOW)
          for (const event of events) {
            if (event.type === 'agent-preset/selected') selections.push({ preset: event.data.agentPreset, seq: event.seq })
          }
          if (events.length < LOG_READ_WINDOW) break
        }
      } finally {
        await handle.close()
      }
    /* v8 ignore next 3 -- open and read reject only when the stored log cannot be read as a current-format record. */
    } catch (error) {
      throw this.failure(error)
    }
    const recent = selections.slice(-this.config.maxPresetSelections)
    return {
      current: recent.at(-1)?.preset ?? stored.header.agentPreset ?? '',
      header: stored.header.agentPreset ?? '',
      selections: recent,
    }
  }

  /**
   * The ids of every declared execution backend.
   * @returns the declared ids, in registration order.
   * @throws {RemoteError} `security-admin/service-unavailable` when the composition mounts no backend service.
   */
  private backendIds(): readonly string[] {
    const backend = this.ctx.get('securityBackend')
    if (backend === undefined) throw this.unavailable('securityBackend')
    return backend.ids()
  }

  /**
   * The error one method answers when the composition mounts no owner of its data.
   * @param service - the Cordis service key the method needs.
   * @returns the Remote error the call fails with.
   */
  private unavailable(service: string): RemoteError {
    return new RemoteError(
      'security-admin/service-unavailable',
      `the ${service} service is not mounted in this composition`,
      { service },
    )
  }

  /**
   * Map one owning service's failure to the namespace's own Remote error.
   * @param error - the failure the service threw.
   * @param named - the grant or backend the call named, when it named one.
   * @returns the Remote error the call fails with.
   */
  private failure(error: unknown, named: Named = {}): RemoteError {
    const detail = error instanceof Error ? error.message : String(error)
    const code = (error as { code?: unknown } | null)?.code
    if (code === 'SECURITY_SCOPE_GRANT_NOT_FOUND' && named.grantId !== undefined) {
      return new RemoteError('security-admin/grant-missing', 'the store holds no grant of that id', { grantId: named.grantId })
    }
    if (code === 'SECURITY_BACKEND_UNKNOWN' && named.backendId !== undefined) {
      return new RemoteError('security-admin/unknown-backend', 'no registered backend has that id', { backendId: named.backendId })
    }
    if (typeof code === 'string' && INVALID_CODES.has(code)) {
      return new RemoteError('security-admin/invalid-request', 'the request is not usable', { detail })
    }
    return new RemoteError('security-admin/failed', 'the security service could not complete the call', { detail })
  }
}

export default CinlanSecurityAdmin
