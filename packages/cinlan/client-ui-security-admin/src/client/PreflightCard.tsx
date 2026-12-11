/**
 * The configuration checkup card: the steps that bring a deployment into
 * order, and behind them the full evidence — what cordis.yml declares, what
 * the grant store holds, what the last probe proved about every backend,
 * and the place each item is configured. The card changes no configuration
 * itself: its steps copy a cordis.yml fragment, ask the authorization-scope
 * card to open its dialog, and force a new probe.
 */

import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { BackendView } from '@cinlan/clh-cinlan-security-admin/types'
import {
  Button, DisclosureRow, IconChecklistOutlineRegular, StateDot, useClipboardCopy,
} from '@cinlan/clh-client-ui-primitives/client'
import type { StateDotState } from '@cinlan/clh-client-ui-primitives/client'
// Type-only: the global useRemoteAccess seat this card gates its reads and actions with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Card } from './Card.tsx'
import { messageOf, useRead } from './useRead.ts'
import {
  buildCheckup, CHECK_KEY, valueOf, type CheckupItem, type CheckupReads, type CheckupState, type CheckupStep, type Line, type Maybe,
} from './checkup.ts'
import { BACKEND_SNIPPET, PRESET_PATCH_FILE, TOOLS_SNIPPET } from './presets.ts'
import type { PreflightCardProps } from './slots.ts'
import type { CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** The namespace-bound translate seat this card renders through. */
type Translate = PreflightCardProps['t']

/** The dictionary key of one checkup state. */
const STATE_KEY: Record<CheckupState, CinlanSecurityAdminKey> = {
  'configured': 'checkup.state.configured',
  'missing': 'checkup.state.missing',
  'not-applicable': 'checkup.state.not-applicable',
  'attention': 'checkup.state.attention',
}

/** The dot one checkup state shows. */
const DOT_OF_STATE: Record<CheckupState, StateDotState> = {
  'configured': 'done',
  'missing': 'warning',
  'not-applicable': 'idle',
  'attention': 'error',
}

/** The dictionary key of one hop's role. */
const ROLE_KEY: Record<BackendView['hops'][number]['role'], CinlanSecurityAdminKey> = {
  'jump': 'checkup.backend.role.jump',
  'final': 'checkup.backend.role.final',
}

/** The dictionary key of where one hop comes from. */
const SOURCE_KEY: Record<BackendView['hops'][number]['source'], CinlanSecurityAdminKey> = {
  'config': 'checkup.backend.source.config',
  'manual': 'checkup.backend.source.manual',
}

/** The dictionary key of one helper state. */
const HELPER_KEY: Record<NonNullable<BackendView['helper']>['state'], CinlanSecurityAdminKey> = {
  'ready': 'checkup.helper.ready',
  'mismatch': 'checkup.helper.mismatch',
  'unavailable': 'checkup.helper.unavailable',
  'unknown': 'checkup.helper.unknown',
}

/**
 * Read one value the session may read, answering the failure instead of rejecting the whole card.
 * @param permitted - whether the session may call the read.
 * @param read - the read.
 * @returns the value, the failure, or undefined when the session may not call it.
 */
async function maybe<T>(permitted: boolean, read: () => Promise<T>): Promise<Maybe<T>> {
  if (!permitted) return undefined
  try {
    return { value: await read() }
  } catch (error) {
    // One failed read must not hide the sections that did answer, so the failure becomes this read's own answer.
    return { error: messageOf(error) }
  }
}

/**
 * Render one checklist item.
 * @param props.item - the item to render.
 * @param props.t - the namespace-bound translate seat.
 * @returns the item element.
 */
function Item({ item, t }: { readonly item: CheckupItem; readonly t: Translate }): ReactNode {
  const line = (entry: Line): string => t(entry.key, entry.params)
  return (
    <li className={css.item} data-state={item.state}>
      <div className={css.itemText}>
        <span className={css.itemTitle}>
          <span>{line(item.title)}</span>
          {' · '}
          <span className={css.state} data-state={item.state}>{t(STATE_KEY[item.state])}</span>
        </span>
        {item.details.map((entry, index) => <span key={index} className={css.meta}>{line(entry)}</span>)}
        {item.evidence !== undefined && <span className={css.meta}>{item.evidence}</span>}
        <span className={css.meta}>{t('checkup.where', { where: line(item.where) })}</span>
        <span className={css.meta}>{item.writable ? t('checkup.writable') : t('checkup.readOnly')}</span>
        {item.next !== undefined && <span className={css.next}>{t('checkup.next', { next: line(item.next) })}</span>}
      </div>
    </li>
  )
}

/**
 * Render the declaration and connection facts of one backend.
 * @param props.backend - the backend's resolved view.
 * @param props.packageLimit - the package-level concurrency limit the registry applies.
 * @param props.t - the namespace-bound translate seat.
 * @returns the facts element.
 */
function BackendFacts({ backend, packageLimit, t }: {
  readonly backend: BackendView
  readonly packageLimit: number | undefined
  readonly t: Translate
}): ReactNode {
  const pool = backend.proxy
  return (
    <li className={css.item}>
      <div className={css.itemText}>
        <span className={css.itemTitle}>{t('checkup.backend.title', { label: backend.label, id: backend.id })}</span>
        <span className={css.meta}>{t('checkup.backend.kind', { kind: backend.kind })}</span>
        <span className={css.meta}>{t('checkup.backend.chain', { chain: backend.chain })}</span>
        <span className={css.meta}>{t('checkup.backend.trust', { trust: backend.trust })}</span>
        <span className={css.meta}>
          {backend.concurrency === null
            ? t('checkup.backend.concurrency.package', { limit: packageLimit ?? 0 })
            : t('checkup.backend.concurrency', { limit: backend.concurrency })}
        </span>
        {backend.ssh !== undefined && (
          <>
            <span className={css.meta}>{t('checkup.backend.ssh', { alias: backend.ssh.alias, target: backend.ssh.target })}</span>
            {backend.ssh.identityFile !== undefined && (
              <span className={css.meta}>{t('checkup.backend.ssh.identity', { file: backend.ssh.identityFile })}</span>
            )}
            {backend.ssh.proxyJump !== undefined && (
              <span className={css.meta}>{t('checkup.backend.ssh.proxyJump', { jump: backend.ssh.proxyJump })}</span>
            )}
          </>
        )}
        <span className={css.meta}>{t('checkup.backend.hops', { count: backend.hops.length })}</span>
        {backend.hops.map(hop => (
          <span key={[hop.role, hop.destination].join(':')} className={css.meta}>
            {t('checkup.backend.hop', {
              role: t(ROLE_KEY[hop.role]),
              destination: hop.destination,
              policy: hop.hostKeyPolicy,
              pin: hop.pin === undefined ? t('checkup.backend.hop.pin.none') : t('checkup.backend.hop.pin', { pin: hop.pin }),
              source: t(SOURCE_KEY[hop.source]),
            })}
          </span>
        ))}
        {backend.helper === undefined
          ? <span className={css.meta}>{t('checkup.backend.helper.none')}</span>
          : (
            <span className={css.meta}>
              {t('checkup.backend.helper', {
                state: t(HELPER_KEY[backend.helper.state]),
                launch: backend.helper.launch,
                hash: backend.helper.helperHash,
                capabilities: backend.helper.capabilities.join(', '),
              })}
            </span>
          )}
        {pool === undefined
          ? <span className={css.meta}>{t('checkup.backend.proxy.none')}</span>
          : (
            <>
              <span className={css.meta}>
                {t('checkup.backend.proxy', {
                  entries: pool.entries.length,
                  program: pool.wrapper.program,
                  args: pool.wrapper.args.join(' '),
                })}
              </span>
              {pool.confPath !== undefined && (
                <span className={css.meta}>{t('checkup.backend.proxy.confPath', { path: pool.confPath })}</span>
              )}
              {pool.entries.map(entry => (
                <span key={entry.id} className={css.meta}>
                  {t('checkup.backend.proxy.entry', { id: entry.id, endpoint: entry.endpoint, label: entry.label ?? '' })}
                </span>
              ))}
              {Object.entries(pool.stageEntries ?? {}).map(([action, entry]) => (
                <span key={action} className={css.meta}>{t('checkup.backend.proxy.stage', { action, entry })}</span>
              ))}
            </>
          )}
      </div>
    </li>
  )
}

/**
 * Render the configuration checkup card.
 * @param props - the reads and actions of the checkup, the access seat, the dialog request, and the namespace-bound translate seat.
 * @returns the card element.
 */
export function PreflightCard({
  preflight, listBackends, listGrants, describeEgress, describeToolkitConfig, describeEgressConfig, describeBackendConfig,
  invalidateEgress, verifyEgress, requestGrantDialog, useRemoteAccess, t,
}: PreflightCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const [probing, setProbing] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [actionError, setActionError] = useState<string | undefined>(undefined)
  const canPreflight = useRemoteAccess('securityAdmin/preflight')
  const canBackends = useRemoteAccess('securityAdmin/listBackends')
  const canGrants = useRemoteAccess('securityAdmin/listGrants')
  const canSaveGrant = useRemoteAccess('securityAdmin/saveGrant')
  const canEgress = useRemoteAccess('securityAdmin/describeEgress')
  const canToolkitConfig = useRemoteAccess('securityAdmin/describeToolkitConfig')
  const canEgressConfig = useRemoteAccess('securityAdmin/describeEgressConfig')
  const canBackendConfig = useRemoteAccess('securityAdmin/describeBackendConfig')
  const canInvalidateEgress = useRemoteAccess('securityAdmin/invalidateEgress')
  const canVerifyEgress = useRemoteAccess('securityAdmin/verifyEgress')
  const note = t('checkup.step.snippet.note', { file: PRESET_PATCH_FILE })
  const backendCopy = useClipboardCopy(note + '\n' + BACKEND_SNIPPET)
  const toolsCopy = useClipboardCopy(note + '\n' + TOOLS_SNIPPET)

  const load = useCallback(async (): Promise<CheckupReads> => ({
    reports: await maybe(canPreflight, () => preflight()),
    backends: await maybe(canBackends, listBackends),
    grants: await maybe(canGrants, listGrants),
    egress: await maybe(canEgress, describeEgress),
    toolkitConfig: await maybe(canToolkitConfig, describeToolkitConfig),
    egressConfig: await maybe(canEgressConfig, describeEgressConfig),
    backendConfig: await maybe(canBackendConfig, describeBackendConfig),
  }), [
    canPreflight, preflight, canBackends, listBackends, canGrants, listGrants, canEgress, describeEgress,
    canToolkitConfig, describeToolkitConfig, canEgressConfig, describeEgressConfig, canBackendConfig, describeBackendConfig,
  ])
  const state = useRead(load, refreshToken)
  const reads = state.value
  const model = reads === undefined ? undefined : buildCheckup(reads)
  const backends = valueOf(reads?.backends) ?? []
  const packageLimit = valueOf(reads?.backendConfig)?.maxConcurrentPerBackend
  const probeTtl = valueOf(reads?.toolkitConfig)?.probeTtlMs
  const verifyTtl = valueOf(reads?.egressConfig)?.verifyTtlMs
  const groups = model === undefined
    ? []
    : [...new Set(model.probes.map(item => item.group).filter((group): group is string => group !== undefined))]

  const reprobe = (): void => {
    setProbing(true)
    setActionError(undefined)
    // One forced call probes the toolchain of every backend again and verifies egress again.
    void preflight(true).then(
      () => {
        setProbing(false)
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        setProbing(false)
        setActionError(t('checkup.reprobeFailed', { message: messageOf(error) }))
      },
    )
  }

  const reverify = (): void => {
    setVerifying(true)
    setActionError(undefined)
    // The cached record goes first, so the verification that follows probes again.
    void invalidateEgress().then(() => verifyEgress()).then(
      () => {
        setVerifying(false)
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        setVerifying(false)
        setActionError(t('checkup.reverifyFailed', { message: messageOf(error) }))
      },
    )
  }

  const renderItems = (items: readonly CheckupItem[]): ReactNode => (
    <ul className={css.list}>
      {items.map(item => <Item key={item.id} item={item} t={t} />)}
    </ul>
  )

  const lineOf = (entry: Line): string => t(entry.key, entry.params)

  const actionOf = (step: CheckupStep): ReactNode => {
    switch (step.action) {
      case 'copy-backends':
        return (
          <Button size="sm" variant="primary" onClick={backendCopy.onCopy}>
            {backendCopy.copied ? t('checkup.step.copied') : t('checkup.step.copy')}
          </Button>
        )
      case 'copy-tools':
        return (
          <Button size="sm" variant="primary" onClick={toolsCopy.onCopy}>
            {toolsCopy.copied ? t('checkup.step.copied') : t('checkup.step.copy')}
          </Button>
        )
      case 'open-grants':
        // The authorization-scope card is registered by its own gate, and its dialog writes only with the write seat.
        return canGrants && canSaveGrant
          ? (
            <Button size="sm" variant="primary" onClick={() => { requestGrantDialog() }}>
              {t('checkup.step.openGrants')}
            </Button>
          )
          : <p className={css.denied}>{t('checkup.step.grantsDenied')}</p>
      case 'probe':
        return canPreflight
          ? (
            <Button size="sm" variant="primary" disabled={probing || verifying} onClick={reprobe}>
              {probing ? t('checkup.reprobing') : t(step.probe === 'start' ? 'checkup.startProbe' : 'checkup.reprobe')}
            </Button>
          )
          : <p className={css.denied}>{t('checkup.step.probeDenied')}</p>
    }
  }

  return (
    <Card
      title={t('checkup.title')}
      hint={t(model?.openAuthorization === true ? 'checkup.hint.open' : 'checkup.hint')}
      actions={(
        <>
          {canInvalidateEgress && canVerifyEgress && (
            <Button size="sm" variant="outline" disabled={verifying || probing} onClick={reverify}>
              {verifying ? t('checkup.reverifying') : t('checkup.reverify')}
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={state.phase === 'loading'} onClick={() => { setRefreshToken(token => token + 1) }}>
            {t('card.refresh')}
          </Button>
        </>
      )}
    >
      {state.phase === 'loading' && reads === undefined && <p className={css.empty}>{t('card.loading')}</p>}
      {actionError !== undefined && <p className={css.error} role="alert">{actionError}</p>}
      {model !== undefined && (
        <>
          <ol className={css.steps} aria-label={t('checkup.steps.aria')}>
            {model.steps.map(step => (
              <li key={step.id} className={css.step}>
                <div className={css.stepHead}>
                  <StateDot state={DOT_OF_STATE[step.state]} />
                  <span className={css.itemTitle}>{lineOf(step.title)}</span>
                  <span className={css.state} data-state={step.state}>{t(STATE_KEY[step.state])}</span>
                </div>
                <p className={css.meta}>{lineOf(step.body)}</p>
                {actionOf(step)}
              </li>
            ))}
          </ol>
          <DisclosureRow
            icon={<IconChecklistOutlineRegular size={16} />}
            title={t('checkup.details')}
            open={detailsOpen}
            expandable
            onToggle={() => { setDetailsOpen(open => !open) }}
          >
            <div className={css.details}>
              <p className={css.meta}>
                {t('checkup.cache', { probeTtl: probeTtl ?? '', verifyTtl: verifyTtl ?? '' })}
              </p>
              <h5 className={css.subTitle}>{t('checkup.section.declarations')}</h5>
              <ul className={css.list} aria-label={t('checkup.aria')}>
                {model.declarations.map(item => <Item key={item.id} item={item} t={t} />)}
              </ul>
              <h5 className={css.subTitle}>{t('checkup.section.grants')}</h5>
              {renderItems(model.grants)}
              <h5 className={css.subTitle}>{t('checkup.section.probes')}</h5>
              {model.probes.length === 0 && <p className={css.empty}>{t('checkup.probes.empty')}</p>}
              {groups.length === 0 && renderItems(model.probes)}
              {groups.map(group => (
                <div key={group}>
                  <p className={css.group}>{group}</p>
                  {renderItems(model.probes.filter(item => item.group === group))}
                </div>
              ))}
              <h5 className={css.subTitle}>{t('checkup.section.matrix')}</h5>
              {model.matrix.length === 0 && <p className={css.empty}>{t('checkup.matrix.empty')}</p>}
              {model.matrix.map(group => (
                <table key={group.backendId} className={css.table} aria-label={t('checkup.matrix.aria', { backend: group.backendId })}>
                  <caption className={css.group}>
                    {t('checkup.matrix.backend', { id: group.backendId, label: group.label, kind: group.kind })}
                    {' · '}
                    {t('checkup.checkedAt', { time: new Date(group.checkedAt).toISOString() })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('checkup.matrix.check')}</th>
                      <th scope="col">{t('checkup.matrix.state')}</th>
                      <th scope="col">{t('checkup.matrix.detail')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.cells.map(cell => (
                      <tr key={cell.check}>
                        <th scope="row">{t(CHECK_KEY[cell.check])}</th>
                        <td><span className={css.state} data-state={cell.state}>{t(STATE_KEY[cell.state])}</span></td>
                        <td>
                          {cell.detail}
                          {cell.next !== undefined && (
                            <span className={css.next}>{t('checkup.next', { next: t(cell.next.key, cell.next.params) })}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
              <h5 className={css.subTitle}>{t('checkup.section.backends')}</h5>
              {backends.length === 0
                ? <p className={css.empty}>{t('checkup.backends.empty')}</p>
                : (
                  <ul className={css.list}>
                    {backends.map(backend => (
                      <BackendFacts key={backend.id} backend={backend} packageLimit={packageLimit} t={t} />
                    ))}
                  </ul>
                )}
            </div>
          </DisclosureRow>
        </>
      )}
    </Card>
  )
}
