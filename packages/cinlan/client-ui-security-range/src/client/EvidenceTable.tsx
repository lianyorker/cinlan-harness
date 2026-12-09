/**
 * Evidence tab body of the security research panel: the read-only evidence
 * table of the selected engagement, filtered by audit state. The table lists
 * the operation and the metadata of every row and never the parameters or the
 * result an evidence row carries.
 */

import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { EvidenceRecord, EvidenceStatus } from '@cinlan/clh-cinlan-security-range/types'
import { StatusFilter, type StatusFilterOption } from './StatusFilter.tsx'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { EvidenceTableProps } from './slots.ts'

/**
 * Render the evidence table of one engagement.
 * @param props - the engagement to read, the refresh generation, the injected listing call, and the namespace-bound `t` seat.
 * @returns the filter row and the table, or the state that replaces the table.
 */
export function EvidenceTable({ engagementId, refreshToken, listEvidence, t }: EvidenceTableProps): ReactNode {
  const [status, setStatus] = useState<EvidenceStatus | undefined>(undefined)
  const load = useCallback(async () => {
    const page = await listEvidence(engagementId, status === undefined ? {} : { status })
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listEvidence, engagementId, status])
  const state = useListing<EvidenceRecord>(load, refreshToken)
  const options = useMemo<readonly StatusFilterOption<EvidenceStatus>[]>(() => [
    { value: undefined, label: t('filter.all') },
    { value: 'active', label: t('evidence.filter.active') },
    { value: 'contradicted', label: t('evidence.filter.contradicted') },
  ], [t])

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('evidence.error', { message: state.error ?? '' })}</p>
  return (
    <>
      <StatusFilter options={options} value={status} onChange={setStatus} label={t('filter.aria')} />
      {state.items.length === 0
        ? <p className={css.empty}>{state.phase === 'loading' ? t('evidence.loading') : t('evidence.empty')}</p>
        : (
          <table className={css.table} aria-label={t('evidence.aria')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellId}>{t('column.id')}</th>
                <th scope="col" className={css.cellTitle}>{t('column.operation')}</th>
                <th scope="col" className={css.cellKind}>{t('column.confidence')}</th>
                <th scope="col" className={css.cellKind}>{t('column.source')}</th>
                <th scope="col" className={css.cellKind}>{t('column.status')}</th>
                <th scope="col" className={css.cellSeen}>{t('column.created')}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map(row => (
                <tr key={row.id}>
                  <td className={css.cellId}>{row.id}</td>
                  <td className={css.cellTitle}>{row.operation}</td>
                  <td className={css.cellKind}>{row.confidence}</td>
                  <td className={css.cellKind}>{row.source}</td>
                  <td className={css.cellKind}>{row.status}</td>
                  <td className={css.cellSeen}>{row.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
