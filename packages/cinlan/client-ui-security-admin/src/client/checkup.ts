/**
 * The configuration checkup model: what the settings page read, folded into
 * the steps an operator walks, the checklist items, their four states,
 * the place each item is configured, and the per-backend matrix. The module
 * owns no copy and no seat: every line it produces is a dictionary key with
 * the values its placeholders take.
 */

import type {
  BackendConfigView, BackendView, EgressConfigView, EgressVerification, GrantListingView, PreflightReport, ToolkitConfigView,
} from '@cinlan/clh-cinlan-security-admin/types'
import type { CinlanSecurityAdminKey } from './locales.ts'

/** One read the card performed: its value, the failure it answered, or undefined when the session may not call it. */
export type Maybe<T> = { readonly value: T } | { readonly error: string } | undefined

/** What one checklist item concluded: declared, absent, not applicable to this deployment, or in need of attention. */
export type CheckupState = 'configured' | 'missing' | 'not-applicable' | 'attention'

/** One localized line: a dictionary key and the values its placeholders take. */
export interface Line {
  /** The dictionary key of the line. */
  readonly key: CinlanSecurityAdminKey
  /** The values the key's placeholders take. */
  readonly params?: Readonly<Record<string, string | number>>
}

/** One checklist item: what it concluded, what it read, where it is configured, and what to do next. */
export interface CheckupItem {
  /** Identity of the item inside its section. */
  readonly id: string
  /** The item's name. */
  readonly title: Line
  /** The backend the item belongs to, when the section groups its items per backend. */
  readonly group?: string
  /** What the item concluded. */
  readonly state: CheckupState
  /** The evidence, one line per fact. */
  readonly details: readonly Line[]
  /** The sentence a service answered with, when the item repeats one; it is data, not copy. */
  readonly evidence?: string
  /** Where an operator configures the item. */
  readonly where: Line
  /** What to do next, for an item that is not in order. */
  readonly next?: Line
  /** Whether the settings page writes the item; a declaration of cordis.yml is changed there only. */
  readonly writable: boolean
}

/** Which item one check of a preflight report is. */
export type CheckName = PreflightReport['checks'][number]['check']

/** One cell of the per-backend matrix. */
export interface MatrixCell {
  /** Which item the cell reports. */
  readonly check: CheckName
  /** What the item concluded. */
  readonly state: CheckupState
  /** The sentence the probe answered with; empty when the report carries no such item. */
  readonly detail: string
  /** What to do next, for a cell that is not in order. */
  readonly next?: Line
}

/** One backend's row of the matrix. */
export interface MatrixGroup {
  /** Id of the backend the row describes. */
  readonly backendId: string
  /** Display name of the backend. */
  readonly label: string
  /** Where the backend runs a command. */
  readonly kind: string
  /** Epoch milliseconds of the report the row was folded from. */
  readonly checkedAt: number
  /** One cell per check, in the fixed order of a report. */
  readonly cells: readonly MatrixCell[]
}

/** Everything the card reads, as the reads answered. */
export interface CheckupReads {
  /** The readiness report of every declared backend. */
  readonly reports: Maybe<readonly PreflightReport[]>
  /** Every declared execution backend. */
  readonly backends: Maybe<readonly BackendView[]>
  /** The grant records, every file that carries none, and the authorization mode in force. */
  readonly grants: Maybe<GrantListingView>
  /** The egress record of every backend, without probing. */
  readonly egress: Maybe<readonly EgressVerification[]>
  /** The declared tools and the probe limits. */
  readonly toolkitConfig: Maybe<ToolkitConfigView>
  /** The declared egress probe endpoints and the verification lifetime. */
  readonly egressConfig: Maybe<EgressConfigView>
  /** The limits the backend registry applies to every run. */
  readonly backendConfig: Maybe<BackendConfigView>
}

/** The one action a checkup step offers. */
export type CheckupStepAction = 'copy-backends' | 'copy-tools' | 'open-grants' | 'probe'

/** Whether the last step of the checkup starts a first probe or repeats an earlier one; the label of its button depends on it. */
export type ProbeStepKind = 'start' | 'again'

/** One step of the checkup wizard: what it is about, what the reads say about it, and the one action it offers. */
export interface CheckupStep {
  /** Identity of the step. */
  readonly id: string
  /** The step's name. */
  readonly title: Line
  /** The one plain sentence that says what the step is and where it is done. */
  readonly body: Line
  /** What the step's items concluded, the most severe of them. */
  readonly state: CheckupState
  /** The step's one action. */
  readonly action: CheckupStepAction
  /** Whether the probe step starts a first probe or repeats an earlier one; absent for a step that does not probe. */
  readonly probe?: ProbeStepKind
}

/** The whole checkup: the steps, the declaration items, the authorization items, the probe items, and the matrix. */
export interface CheckupModel {
  /**
   * The steps an operator walks to bring the deployment into order: four under `strict` authorization, where a grant is
   * required, and three under `open`, where it is not.
   */
  readonly steps: readonly CheckupStep[]
  /**
   * Whether authorization is `open`, so a grant only marks a scope and every authorization item is shown as it stands.
   * False when the mode could not be read, so an unreadable answer never weakens what the checklist reports.
   */
  readonly openAuthorization: boolean
  /** What cordis.yml declares. */
  readonly declarations: readonly CheckupItem[]
  /** What the grant store authorizes, and where it names a backend the deployment does not declare. */
  readonly grants: readonly CheckupItem[]
  /** What the last probe proved about each backend's connection and egress, one item per check. */
  readonly probes: readonly CheckupItem[]
  /** Every check of every backend, one row per backend. */
  readonly matrix: readonly MatrixGroup[]
}

/** Every check of a preflight report, in the order a report carries them. */
export const CHECK_ORDER: readonly CheckName[] = [
  'connectivity', 'host-key', 'jump-chain', 'hop-trust', 'egress', 'proxy-pool', 'toolchain', 'resources', 'helper',
]

/** The checks the checklist repeats with their place of configuration; the matrix carries all of them. */
const PROBE_CHECKS: readonly CheckName[] = ['connectivity', 'host-key', 'jump-chain', 'egress']

/** The dictionary key of one check's name. */
export const CHECK_KEY: Record<CheckName, CinlanSecurityAdminKey> = {
  'connectivity': 'checkup.check.connectivity',
  'host-key': 'checkup.check.host-key',
  'jump-chain': 'checkup.check.jump-chain',
  'hop-trust': 'checkup.check.hop-trust',
  'egress': 'checkup.check.egress',
  'proxy-pool': 'checkup.check.proxy-pool',
  'toolchain': 'checkup.check.toolchain',
  'resources': 'checkup.check.resources',
  'helper': 'checkup.check.helper',
}

/** Where one check is configured. */
const WHERE_OF_CHECK: Record<CheckName, CinlanSecurityAdminKey> = {
  'connectivity': 'checkup.where.ssh',
  'host-key': 'checkup.where.ssh',
  'jump-chain': 'checkup.where.ssh',
  'hop-trust': 'checkup.where.ssh',
  'egress': 'checkup.where.egressProbe',
  'proxy-pool': 'checkup.where.proxy',
  'toolchain': 'checkup.where.tools',
  'resources': 'checkup.where.concurrency',
  'helper': 'checkup.where.helper',
}

/** What one probe status means for the checklist. */
const STATE_OF_STATUS: Record<PreflightReport['status'], CheckupState> = {
  'ok': 'configured',
  'need-config': 'missing',
  'blocked': 'attention',
  'unknown': 'attention',
}

/** The line one unread read contributes, or undefined when the read answered. */
function unread<T>(read: Maybe<T>): Line | undefined {
  if (read === undefined) return { key: 'checkup.detail.denied' }
  if ('error' in read) return { key: 'checkup.detail.unread', params: { message: read.error } }
  return undefined
}

/**
 * The value one read answered.
 * @param read - the read.
 * @returns the value, or undefined when the read was not permitted or failed.
 */
export function valueOf<T>(read: Maybe<T>): T | undefined {
  return read !== undefined && 'value' in read ? read.value : undefined
}

/** How much attention one state asks for; the worst state of a group is the group's own. An item that cannot apply asks for none. */
const SEVERITY: Record<CheckupState, number> = { 'configured': 0, 'not-applicable': 0, 'missing': 2, 'attention': 3 }

/**
 * The most severe state of a group of items.
 * @param states - the states of the group's items.
 * @returns the state that asks for the most attention, or `configured` for an empty group.
 */
function worstOf(states: readonly CheckupState[]): CheckupState {
  return states.reduce<CheckupState>(
    (worst, state) => SEVERITY[state] > SEVERITY[worst] ? state : worst,
    'configured',
  )
}

/** The next step of a probe-derived item that is not in order. */
function nextOfState(state: CheckupState): Line | undefined {
  if (state === 'missing') return { key: 'checkup.next.configure' }
  if (state === 'attention') return { key: 'checkup.next.probe' }
  return undefined
}

/**
 * Whether one check cannot apply to one backend: a local backend has no host
 * key, no jump chain, and no hop; a backend that declares no helper or no
 * proxy pool needs none; and egress is not applicable to a record that says so.
 * @param view - the backend's declaration, or undefined when the backends could not be read.
 * @param check - the check to judge.
 * @param egress - the egress records of the backend, or undefined when they could not be read.
 * @returns whether the check is not applicable to the backend.
 */
function notApplicable(
  view: BackendView | undefined, check: CheckName, egress: readonly EgressVerification[] | undefined,
): boolean {
  if (view === undefined) return false
  if (view.kind === 'local' && (check === 'host-key' || check === 'jump-chain' || check === 'hop-trust')) return true
  if (check === 'helper' && view.helper === undefined) return true
  if (check === 'proxy-pool' && view.proxy === undefined) return true
  if (check === 'egress' && egress !== undefined) {
    const records = egress.filter(record => record.backendId === view.id)
    return records.length > 0 && records.every(record => record.status === 'not-applicable')
  }
  return false
}

/**
 * Fold one check of one report into a matrix cell.
 * @param report - the report of the backend.
 * @param view - the backend's declaration, or undefined when the backends could not be read.
 * @param egress - the egress records of the backend, or undefined when they could not be read.
 * @param check - the check to fold.
 * @returns the cell.
 */
function cellOf(
  report: PreflightReport, view: BackendView | undefined, egress: readonly EgressVerification[] | undefined, check: CheckName,
): MatrixCell {
  const found = report.checks.find(entry => entry.check === check)
  const detail = found?.detail ?? ''
  if (notApplicable(view, check, egress)) return { check, state: 'not-applicable', detail }
  if (found === undefined) return { check, state: 'attention', detail, next: { key: 'checkup.next.probe' } }
  const state = STATE_OF_STATUS[found.status]
  const next = nextOfState(state)
  return { check, state, detail, ...next === undefined ? {} : { next } }
}

/**
 * The title of the probe step: under `strict` authorization it is the fourth step and always repeats a probe;
 * under `open` it is the third and last one, and it starts the first probe of a machine that has none.
 * @param openAuthorization - whether authorization is `open`.
 * @param probed - whether at least one report of an earlier probe exists.
 * @returns the dictionary key of the step's name.
 */
function probeStepTitle(openAuthorization: boolean, probed: boolean): CinlanSecurityAdminKey {
  if (!openAuthorization) return 'checkup.step.probe.title'
  return probed ? 'checkup.step.reprobe.title.open' : 'checkup.step.probe.title.open'
}

/**
 * Fold the reads into the checklist items and the matrix.
 * @param reads - every read the card performed.
 * @returns the model the card renders.
 */
export function buildCheckup(reads: CheckupReads): CheckupModel {
  const backends = valueOf(reads.backends) ?? []
  const declared = backends.map(backend => backend.id)
  const reports = valueOf(reads.reports) ?? []
  const egress = valueOf(reads.egress)

  const declarations: CheckupItem[] = []
  const backendsProblem = unread(reads.backends)
  declarations.push({
    id: 'backends',
    title: { key: 'checkup.item.backends' },
    state: backendsProblem !== undefined ? 'attention' : backends.length > 0 ? 'configured' : 'missing',
    details: backendsProblem !== undefined
      ? [backendsProblem]
      : backends.length === 0
        ? [{ key: 'checkup.detail.backends.none' }]
        : [{ key: 'checkup.detail.backends', params: { count: backends.length, ids: declared.join(', ') } }],
    where: { key: 'checkup.where.backends' },
    ...backendsProblem !== undefined
      ? { next: { key: 'checkup.next.unread' } }
      : backends.length === 0 ? { next: { key: 'checkup.next.backends' } } : {},
    writable: false,
  })

  const toolsProblem = unread(reads.toolkitConfig)
  const tools = valueOf(reads.toolkitConfig)?.tools ?? []
  declarations.push({
    id: 'tools',
    title: { key: 'checkup.item.tools' },
    state: toolsProblem !== undefined ? 'attention' : tools.length > 0 ? 'configured' : 'missing',
    details: toolsProblem !== undefined
      ? [toolsProblem]
      : tools.length === 0
        ? [{ key: 'checkup.detail.tools.none' }]
        : tools.flatMap(tool => [
          { key: 'checkup.detail.tool' as const, params: { name: tool.name, requiredFor: tool.requiredFor.join(', ') } },
          tool.versionDeclared
            ? { key: 'checkup.detail.tool.version' as const, params: { name: tool.name } }
            : { key: 'checkup.detail.tool.version.none' as const, params: { name: tool.name } },
          tool.proxyDeclared
            ? { key: 'checkup.detail.tool.proxy' as const, params: { name: tool.name } }
            : { key: 'checkup.detail.tool.proxy.none' as const, params: { name: tool.name } },
        ]),
    where: { key: 'checkup.where.tools' },
    ...toolsProblem !== undefined
      ? { next: { key: 'checkup.next.unread' } }
      : tools.length === 0 ? { next: { key: 'checkup.next.tools' } } : {},
    writable: false,
  })

  const egressProblem = unread(reads.egressConfig)
  const egressConfig = valueOf(reads.egressConfig)
  const urls = egressConfig?.egressProbeUrls ?? []
  declarations.push({
    id: 'egress',
    title: { key: 'checkup.item.egress' },
    state: egressProblem !== undefined ? 'attention' : urls.length > 0 ? 'configured' : 'missing',
    details: egressProblem !== undefined
      ? [egressProblem]
      : [
        urls.length === 0
          ? { key: 'checkup.detail.egress.none' as const }
          : { key: 'checkup.detail.egress' as const, params: { urls: urls.join(', '), program: egressConfig?.probeProgram ?? '' } },
        egressConfig?.dnsProbe === null || egressConfig?.dnsProbe === undefined
          ? { key: 'checkup.detail.egress.dns.none' as const }
          : { key: 'checkup.detail.egress.dns' as const, params: { name: egressConfig.dnsProbe.name, argv: egressConfig.dnsProbe.argv.join(' ') } },
      ],
    where: { key: 'checkup.where.egress' },
    ...egressProblem !== undefined
      ? { next: { key: 'checkup.next.unread' } }
      : urls.length === 0 ? { next: { key: 'checkup.next.egress' } } : {},
    writable: false,
  })

  const concurrencyProblem = unread(reads.backendConfig)
  const backendConfig = valueOf(reads.backendConfig)
  declarations.push({
    id: 'concurrency',
    title: { key: 'checkup.item.concurrency' },
    state: concurrencyProblem !== undefined ? 'attention' : 'configured',
    details: concurrencyProblem !== undefined
      ? [concurrencyProblem]
      : [
        { key: 'checkup.detail.concurrency' as const, params: { limit: backendConfig?.maxConcurrentPerBackend ?? 0 } },
        ...backends.map(backend => backend.concurrency === null
          ? { key: 'checkup.detail.concurrency.package' as const, params: { id: backend.id, limit: backendConfig?.maxConcurrentPerBackend ?? 0 } }
          : { key: 'checkup.detail.concurrency.own' as const, params: { id: backend.id, limit: backend.concurrency } }),
      ],
    where: { key: 'checkup.where.concurrency' },
    ...concurrencyProblem !== undefined ? { next: { key: 'checkup.next.unread' } } : {},
    writable: false,
  })

  const grants: CheckupItem[] = []
  const grantsProblem = unread(reads.grants)
  const openAuthorization = valueOf(reads.grants)?.authorization === 'open'
  const records = valueOf(reads.grants)?.grants ?? []
  if (grantsProblem !== undefined) {
    grants.push({
      id: 'grants',
      title: { key: 'checkup.item.grants' },
      state: 'attention',
      details: [grantsProblem],
      where: { key: 'checkup.where.grants' },
      next: { key: 'checkup.next.unread' },
      writable: true,
    })
  } else if (records.length === 0 && openAuthorization) {
    grants.push({
      id: 'grants',
      title: { key: 'checkup.item.grants' },
      state: 'not-applicable',
      details: [{ key: 'checkup.detail.grants.none.open' }],
      where: { key: 'checkup.where.grants' },
      writable: true,
    })
  } else if (records.length === 0) {
    grants.push({
      id: 'grants',
      title: { key: 'checkup.item.grants' },
      state: 'missing',
      details: [{ key: 'checkup.detail.grants.none' }],
      where: { key: 'checkup.where.grants' },
      next: { key: 'checkup.next.grants' },
      writable: true,
    })
  } else {
    for (const grant of records) {
      const named = grant.backends ?? []
      const unknown = named.filter(id => !declared.includes(id))
      // A record without a window stays valid until it is removed, so it asks for an expiry.
      const longLived = grant.window === undefined
      const needsAttention = unknown.length > 0 || named.length === 0 || longLived
      // Under open authorization a grant marks a scope and stops nothing, so its facts are shown without a next step.
      const state: CheckupState = openAuthorization || !needsAttention ? 'configured' : 'attention'
      grants.push({
        id: `grant-${grant.id}`,
        title: { key: 'checkup.item.grant', params: { id: grant.id, name: grant.name } },
        state,
        details: [
          { key: 'checkup.detail.grant', params: { actions: grant.actions.join(', '), targets: grant.targets.join(', ') } },
          named.length === 0
            ? { key: openAuthorization ? 'checkup.detail.grant.backends.none.open' as const : 'checkup.detail.grant.backends.none' as const }
            : { key: 'checkup.detail.grant.backends' as const, params: { backends: named.join(', ') } },
          ...unknown.length === 0
            ? []
            : [{
              key: openAuthorization ? 'checkup.detail.grant.unknownBackend.open' as const : 'checkup.detail.grant.unknownBackend' as const,
              params: { ids: unknown.join(', ') },
            }],
          ...longLived ? [{ key: 'checkup.detail.grant.longLived' as const }] : [],
        ],
        where: { key: 'checkup.where.grants' },
        ...(openAuthorization ? {} : {
          next: { key: unknown.length > 0
            ? 'checkup.next.grant.unknownBackend'
            : named.length === 0 ? 'checkup.next.grant.backends' : 'checkup.next.grant.longLived' },
        }),
        writable: true,
      })
    }
  }

  const probes: CheckupItem[] = []
  const reportsProblem = unread(reads.reports)
  if (reportsProblem !== undefined) {
    probes.push({
      id: 'reports',
      title: { key: 'checkup.item.probes' },
      state: 'attention',
      details: [reportsProblem],
      where: { key: 'checkup.where.ssh' },
      next: { key: 'checkup.next.unread' },
      writable: false,
    })
  } else {
    for (const report of reports) {
      const view = backends.find(backend => backend.id === report.backendId)
      for (const check of PROBE_CHECKS) {
        const cell = cellOf(report, view, egress, check)
        probes.push({
          id: `${report.backendId}-${check}`,
          title: { key: CHECK_KEY[check] },
          group: report.backendId,
          state: cell.state,
          details: [],
          ...cell.detail === '' ? {} : { evidence: cell.detail },
          where: { key: WHERE_OF_CHECK[check] },
          ...cell.next === undefined ? {} : { next: cell.next },
          writable: false,
        })
      }
    }
  }

  const matrix: MatrixGroup[] = reportsProblem === undefined
    ? reports.map((report) => {
      const view = backends.find(backend => backend.id === report.backendId)
      return {
        backendId: report.backendId,
        label: view?.label ?? report.backendId,
        kind: view?.kind ?? '',
        checkedAt: report.checkedAt,
        cells: CHECK_ORDER.map(check => cellOf(report, view, egress, check)),
      }
    })
    : []

  const declarationOf = (id: string): CheckupState => declarations.find(item => item.id === id)?.state ?? 'attention'
  // Under open authorization a grant is no step at all, so the probe is the third step instead of the fourth.
  const steps: readonly CheckupStep[] = [
    {
      id: 'backends',
      title: { key: 'checkup.step.backends.title' },
      body: { key: 'checkup.step.backends.body', params: { count: backends.length } },
      state: declarationOf('backends'),
      action: 'copy-backends',
    },
    {
      id: 'tools',
      title: { key: 'checkup.step.tools.title' },
      body: { key: 'checkup.step.tools.body', params: { count: tools.length } },
      state: declarationOf('tools'),
      action: 'copy-tools',
    },
    ...openAuthorization ? [] : [{
      id: 'grants',
      title: { key: 'checkup.step.grants.title' },
      body: { key: 'checkup.step.grants.body', params: { count: records.length } },
      state: worstOf(grants.map(item => item.state)),
      action: 'open-grants',
    } satisfies CheckupStep],
    {
      id: 'probe',
      title: { key: probeStepTitle(openAuthorization, reports.length > 0) },
      body: { key: 'checkup.step.probe.body' },
      // A deployment that was never probed has no report to judge.
      state: probes.length === 0 ? 'missing' : worstOf(probes.map(item => item.state)),
      action: 'probe',
      probe: openAuthorization && reports.length === 0 ? 'start' : 'again',
    },
  ]

  return { steps, openAuthorization, declarations, grants, probes, matrix }
}
