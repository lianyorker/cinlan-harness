/**
 * Residual-unknown tab body of the security research panel: the read-only
 * table of the questions one engagement has not answered with evidence yet,
 * filtered by lifecycle state.
 */

import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { ResidualStatus, ResidualUnknownRecord } from '@cinlan/clh-cinlan-security-range/types'
import { StatusFilter, type StatusFilterOption } from './StatusFilter.tsx'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { ResidualTableProps } from './slots.ts'

/**
 * Render the residual-unknown table of one engagement.
 * @param props - the engagement to read, the refresh generation, the injected listing call, and the namespace-bound `t` seat.
 * @returns the filter row and the table, or the state that replaces the table.
 */
export function ResidualTable({ engagementId, refreshToken, listResidualUnknowns, t }: ResidualTableProps): ReactNode {
  const [status, setStatus] = useState<ResidualStatus | undefined>(undefined)
  const load = useCallback(async () => {
    const page = await listResidualUnknowns(engagementId, status === undefined ? {} : { status })
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listResidualUnknowns, engagementId, status])
  const state = useListing<ResidualUnknownRecord>(load, refreshToken)
  const options = useMemo<readonly StatusFilterOption<ResidualStatus>[]>(() => [
    { value: undefined, label: t('filter.all') },
    { value: 'open', label: t('residuals.filter.open') },
    { value: 'investigating', label: t('residuals.filter.investigating') },
    { value: 'blocked', label: t('residuals.filter.blocked') },
    { value: 'contradicted', label: t('residuals.filter.contradicted') },
    { value: 'resolved', label: t('residuals.filter.resolved') },
    { value: 'withdrawn', label: t('residuals.filter.withdrawn') },
  ], [t])

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('residuals.error', { message: state.error ?? '' })}</p>
  return (
    <>
      <StatusFilter options={options} value={status} onChange={setStatus} label={t('filter.aria')} />
      {state.items.length === 0
        ? <p className={css.empty}>{state.phase === 'loading' ? t('residuals.loading') : t('residuals.empty')}</p>
        : (
          <table className={css.table} aria-label={t('residuals.aria')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellTitle}>{t('column.question')}</th>
                <th scope="col" className={css.cellKind}>{t('column.domain')}</th>
                <th scope="col" className={css.cellKind}>{t('column.status')}</th>
                <th scope="col" className={css.cellSeverity}>{t('column.severity')}</th>
                <th scope="col" className={css.cellPorts}>{t('column.probe')}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map(row => (
                <tr key={row.unkId}>
                  <td className={css.cellTitle}>{row.question}</td>
                  <td className={css.cellKind}>{row.domain}</td>
                  <td className={css.cellKind}>{row.status}</td>
                  <td className={css.cellSeverity}>{row.severity ?? '-'}</td>
                  <td className={css.cellPorts}>{row.recommendedProbe ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
