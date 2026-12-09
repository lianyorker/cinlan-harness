/**
 * The knowledge-base card: the read-only POC library the main panel's
 * namespace lists. The card writes nothing and shows that the library cannot
 * be read while no panel mounts that namespace.
 */

import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { LedgerPage, PocRecord } from '@cinlan/clh-cinlan-security-range/types'
import { Button } from '@cinlan/clh-client-ui-primitives/client'
import { Card } from './Card.tsx'
import { useRead } from './useRead.ts'
import type { KnowledgeCardProps } from './slots.ts'
import css from './SecurityAdmin.module.css'

/**
 * Render the knowledge-base card.
 * @param props - the knowledge-base read and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function KnowledgeCard({ listPocs, t }: KnowledgeCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const load = useCallback(async (): Promise<LedgerPage<PocRecord> | undefined> =>
    listPocs === undefined ? undefined : await listPocs(), [listPocs])
  const state = useRead(load, refreshToken)
  const page = state.value
  const items = page?.items ?? []

  return (
    <Card
      title={t('knowledge.title')}
      hint={t('knowledge.hint')}
      actions={listPocs === undefined ? undefined : (
        <Button size="sm" variant="ghost" disabled={state.phase === 'loading'} onClick={() => { setRefreshToken(token => token + 1) }}>
          {t('card.refresh')}
        </Button>
      )}
    >
      {listPocs === undefined && <p className={css.denied}>{t('knowledge.unavailable')}</p>}
      {listPocs !== undefined && state.phase === 'error' && (
        <p className={css.error} role="alert">{t('card.error', { message: state.error ?? '' })}</p>
      )}
      {listPocs !== undefined && state.phase !== 'error' && items.length === 0 && (
        <p className={css.empty}>{state.phase === 'loading' ? t('card.loading') : t('knowledge.empty')}</p>
      )}
      {items.length > 0 && (
        <table className={css.table} aria-label={t('knowledge.aria')}>
          <thead>
            <tr>
              <th scope="col">{t('knowledge.column.title')}</th>
              <th scope="col">{t('knowledge.column.kind')}</th>
              <th scope="col">{t('knowledge.column.fingerprint')}</th>
              <th scope="col">{t('knowledge.column.worked')}</th>
              <th scope="col">{t('knowledge.column.failed')}</th>
              <th scope="col">{t('knowledge.column.lastUsed')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map(poc => (
              <tr key={poc.id}>
                <td>{poc.title}</td>
                <td>{poc.kind}</td>
                <td>{poc.fingerprint ?? '-'}</td>
                <td>{poc.workedCount}</td>
                <td>{poc.failedCount}</td>
                <td>{poc.lastUsedAt ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page?.nextCursor !== undefined && <p className={css.hint}>{t('knowledge.more')}</p>}
    </Card>
  )
}
