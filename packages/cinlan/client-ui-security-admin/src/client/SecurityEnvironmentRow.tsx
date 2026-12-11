/**
 * The Environment row of a security-research Session: how many execution hosts
 * are declared, what their egress records prove, what the grant store holds
 * and which authorization mode is in force, and how many of the declared tools the last probe found. A fact the
 * session may not read, a read that failed, and a deployment that declares
 * nothing each show their own state; no fact is ever guessed.
 */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type {
  BackendView, EgressVerification, GrantListingView, ToolkitView,
} from '@cinlan/clh-cinlan-security-admin/types'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the global `useRemoteAccess` seat this row gates its reads with.
import type {} from '@cinlan/clh-api-remote-access/client'
import type { SecurityRowInjected } from './definition.ts'
import type { NS, CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** Full props of the security-research Environment row. */
export type SecurityEnvironmentRowProps =
  PropsRuntime<'conversation.session.panel.environment.row'>
  & InjectFace<SecurityRowInjected>
  & PropsLocale<typeof NS>

/** One read's outcome. */
type Outcome<T> =
  | { readonly kind: 'value'; readonly value: T }
  | { readonly kind: 'denied' }
  | { readonly kind: 'failed' }

/** The four facts the row shows. */
interface RowFacts {
  readonly backends: Outcome<readonly BackendView[]>
  readonly egress: Outcome<readonly EgressVerification[]>
  readonly grants: Outcome<GrantListingView>
  readonly toolkit: Outcome<readonly ToolkitView[]>
}

/** What one backend's egress record proved. */
type EgressStatus = EgressVerification['status']

/** The dictionary key of one egress status. */
const EGRESS_KEY: Record<EgressStatus, CinlanSecurityAdminKey> = {
  'verified': 'egress.verified',
  'mismatch': 'egress.mismatch',
  'unknown': 'egress.unknown',
  'need-config': 'egress.need-config',
  'not-applicable': 'egress.not-applicable',
}

/** The severity order the row summarizes egress records with; the first match wins. */
const EGRESS_WORST: readonly EgressStatus[] = ['mismatch', 'need-config', 'unknown', 'verified', 'not-applicable']

/** Read one fact when the session may read it, and classify every other outcome. */
function settle<T>(allowed: boolean, load: () => Promise<T>): Promise<Outcome<T>> {
  if (!allowed) return Promise.resolve({ kind: 'denied' })
  return load().then((value): Outcome<T> => ({ kind: 'value', value }), (): Outcome<T> => ({ kind: 'failed' }))
}

/**
 * Render the security-research Environment row.
 * @param props - the four reads, the access seat, and the namespace-bound `t` seat.
 * @returns the row, or null until the first answers arrive.
 */
export function SecurityEnvironmentRow({
  listBackends, describeEgress, listGrants, describeToolkit, useRemoteAccess, t,
}: SecurityEnvironmentRowProps): ReactNode {
  const canBackends = useRemoteAccess('securityAdmin/listBackends')
  const canEgress = useRemoteAccess('securityAdmin/describeEgress')
  const canGrants = useRemoteAccess('securityAdmin/listGrants')
  const canToolkit = useRemoteAccess('securityAdmin/describeToolkit')
  const [facts, setFacts] = useState<RowFacts | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      settle(canBackends, listBackends),
      settle(canEgress, describeEgress),
      settle(canGrants, listGrants),
      settle(canToolkit, describeToolkit),
    ]).then(([backends, egress, grants, toolkit]) => {
      if (!cancelled) setFacts({ backends, egress, grants, toolkit })
    })
    return () => { cancelled = true }
  }, [canBackends, canEgress, canGrants, canToolkit, listBackends, describeEgress, listGrants, describeToolkit])

  if (facts === undefined) return null
  const factsText: string[] = []
  if (facts.backends.kind === 'denied') factsText.push(t('row.denied'))
  else if (facts.backends.kind === 'failed') factsText.push(t('row.failed'))
  else if (facts.backends.value.length === 0) factsText.push(t('row.unconfigured'))
  else factsText.push(t('row.backends', { count: facts.backends.value.length }))

  if (facts.egress.kind === 'denied') factsText.push(t('row.denied'))
  else if (facts.egress.kind === 'failed') factsText.push(t('row.failed'))
  else if (facts.egress.value.length === 0) factsText.push(t('row.unconfigured'))
  else {
    const worst = EGRESS_WORST.find(status => facts.egress.kind === 'value' && facts.egress.value.some(record => record.status === status))
    factsText.push(worst === undefined ? t('row.unconfigured') : t('row.egress', { status: t(EGRESS_KEY[worst]) }))
  }

  if (facts.grants.kind === 'denied') factsText.push(t('row.denied'))
  else if (facts.grants.kind === 'failed') factsText.push(t('row.failed'))
  // Under open authorization no grant stops a call, so the row names the mode instead of counting records.
  else if (facts.grants.value.authorization === 'open') factsText.push(t('row.grants.open'))
  else factsText.push(t('row.grants', { count: facts.grants.value.grants.length }))

  if (facts.toolkit.kind === 'denied') factsText.push(t('row.denied'))
  else if (facts.toolkit.kind === 'failed') factsText.push(t('row.failed'))
  else {
    const toolchains = facts.toolkit.value.flatMap(view => view.toolchain === null ? [] : [view.toolchain])
    const total = toolchains.reduce((sum, toolchain) => sum + toolchain.tools.length, 0)
    const present = toolchains.reduce((sum, toolchain) => sum + toolchain.tools.filter(tool => tool.state === 'present').length, 0)
    factsText.push(total === 0 ? t('row.unconfigured') : t('row.tools', { present, total }))
  }

  return (
    <div className={css.row} data-session-panel-row="">
      <span data-row-part="body">
        <span data-row-part="content">
          <span className={css.rowLabel}>{t('row.label')}</span>
          <span className={css.rowFacts}>{factsText.join(' · ')}</span>
        </span>
      </span>
    </div>
  )
}
