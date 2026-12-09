/**
 * Knowledge-base tab body of the security research panel: the read-only POC
 * library, narrowed to one fingerprint while the filter field holds one. The
 * library is not scoped to the selected engagement, so the table lists every
 * record the ledger holds.
 */

import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { PocRecord } from '@cinlan/clh-cinlan-security-range/types'
import { Input } from '@cinlan/clh-client-ui-primitives/client'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { PocTableProps } from './slots.ts'

/**
 * Render the knowledge-base table.
 * @param props - the selected engagement, the refresh generation, the injected listing call, and the namespace-bound `t` seat.
 * @returns the filter field and the table, or the state that replaces the table.
 */
export function PocTable({ refreshToken, listPocs, t }: PocTableProps): ReactNode {
  const [fingerprint, setFingerprint] = useState('')
  const load = useCallback(async () => {
    const filter = fingerprint.trim()
    const page = await listPocs(filter === '' ? {} : { fingerprint: filter })
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listPocs, fingerprint])
  const state = useListing<PocRecord>(load, refreshToken)

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('pocs.error', { message: state.error ?? '' })}</p>
  return (
    <>
      <div className={css.filters}>
        <div className={css.filterInput}>
          <Input
            value={fingerprint}
            aria-label={t('pocs.fingerprint.label')}
            placeholder={t('pocs.fingerprint.placeholder')}
            onChange={(event) => { setFingerprint(event.target.value) }}
          />
        </div>
      </div>
      {state.items.length === 0
        ? <p className={css.empty}>{state.phase === 'loading' ? t('pocs.loading') : t('pocs.empty')}</p>
        : (
          <table className={css.table} aria-label={t('pocs.aria')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellTitle}>{t('column.title')}</th>
                <th scope="col" className={css.cellKind}>{t('column.kind')}</th>
                <th scope="col" className={css.cellPorts}>{t('column.fingerprint')}</th>
                <th scope="col" className={css.cellKind}>{t('column.worked')}</th>
                <th scope="col" className={css.cellKind}>{t('column.failed')}</th>
                <th scope="col" className={css.cellSeen}>{t('column.lastUsed')}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map(poc => (
                <tr key={poc.id}>
                  <td className={css.cellTitle}>{poc.title}</td>
                  <td className={css.cellKind}>{poc.kind}</td>
                  <td className={css.cellPorts}>{poc.fingerprint ?? '-'}</td>
                  <td className={css.cellKind}>{poc.workedCount}</td>
                  <td className={css.cellKind}>{poc.failedCount}</td>
                  <td className={css.cellSeen}>{poc.lastUsedAt ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
