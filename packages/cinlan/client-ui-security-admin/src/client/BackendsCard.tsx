/**
 * The execution-host and egress card: every declared backend with its resolved
 * connection facts and the egress record the policy service holds, plus the
 * control that verifies egress again. The card changes no configuration.
 */

import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { EgressVerification } from '@cinlan/clh-cinlan-security-admin/types'
import { Button } from '@cinlan/clh-client-ui-primitives/client'
// Type-only: the global `useRemoteAccess` seat this card gates its reads and its action with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Card } from './Card.tsx'
import { messageOf, useRead } from './useRead.ts'
import type { BackendsCardProps } from './slots.ts'
import type { CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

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

/** What the card reads: the backends and, when the session may read them, their egress records. */
interface Facts {
  readonly backends: Awaited<ReturnType<BackendsCardProps['listBackends']>>
  readonly egress: readonly EgressVerification[] | undefined
}

/**
 * Render the execution-host and egress card.
 * @param props - the backend and egress reads, the verify action, the access seat, and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function BackendsCard({ listBackends, describeEgress, verifyEgress, useRemoteAccess, t }: BackendsCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const [verifying, setVerifying] = useState(false)
  const [actionError, setActionError] = useState<string | undefined>(undefined)
  const canReadEgress = useRemoteAccess('securityAdmin/describeEgress')
  const canVerify = useRemoteAccess('securityAdmin/verifyEgress')
  const load = useCallback(async (): Promise<Facts> => ({
    backends: await listBackends(),
    egress: canReadEgress ? await describeEgress() : undefined,
  }), [listBackends, describeEgress, canReadEgress])
  const state = useRead(load, refreshToken)
  const backends = state.value?.backends ?? []

  const verify = (): void => {
    setVerifying(true)
    setActionError(undefined)
    void verifyEgress().then(
      () => {
        setVerifying(false)
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        setVerifying(false)
        setActionError(t('backends.verifyFailed', { message: messageOf(error) }))
      },
    )
  }

  return (
    <Card title={t('backends.title')} hint={t('backends.hint')}>
      {state.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: state.error ?? '' })}</p>}
      {state.phase !== 'error' && backends.length === 0 && (
        <p className={css.empty}>{state.phase === 'loading' ? t('card.loading') : t('backends.empty')}</p>
      )}
      {backends.length > 0 && (
        <ul className={css.list} aria-label={t('backends.aria')}>
          {backends.map((backend) => {
            const egress = state.value?.egress?.filter(record => record.backendId === backend.id) ?? []
            return (
              <li key={backend.id} className={css.item}>
                <div className={css.itemText}>
                  <span className={css.itemTitle}>{backend.label} ({backend.id})</span>
                  <span className={css.meta}>{t('backends.kind', { kind: backend.kind })}</span>
                  <span className={css.meta}>{t('backends.chain', { chain: backend.chain })}</span>
                  {!canReadEgress && <span className={css.denied}>{t('backends.egress.denied')}</span>}
                  {canReadEgress && egress.length === 0 && <span className={css.meta}>{t('backends.egress.none')}</span>}
                  {egress.map(record => (
                    <span key={record.entryId ?? record.backendId} className={css.meta}>
                      {t('backends.egress', { status: t(EGRESS_KEY[record.status]) })}
                      {' · '}
                      {record.checkedAt === null ? t('backends.egress.never') : t('backends.egress.checkedAt', { time: new Date(record.checkedAt).toISOString() })}
                      {' · '}
                      {record.detail}
                    </span>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {actionError !== undefined && <p className={css.error} role="alert">{actionError}</p>}
      {/* No refresh control: the hosts come from the deployment declaration and `verify` already reads the egress records again. */}
      {canVerify && (
        <div className={css.actions}>
          <Button size="sm" variant="outline" disabled={verifying} onClick={verify}>
            {verifying ? t('backends.verifying') : t('backends.verify')}
          </Button>
        </div>
      )}
    </Card>
  )
}
