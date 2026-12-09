/**
 * Score-hit table of the security research panel: the read-only hits one
 * engagement recorded, listed below the machine-score board. The board hands
 * the table the hit that won each dedup bucket, so a hit the board refused
 * names the hit that beat it.
 */

import { useCallback } from 'react'
import type { ReactNode } from 'react'
import type { ScoreHitRecord } from '@cinlan/clh-cinlan-security-range/types'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { ScoreHitTableProps } from './slots.ts'

/**
 * Render the score-hit table of one engagement.
 * @param props - the engagement to read, the refresh generation, the bucket winners, the injected listing call, and the `t` seat.
 * @returns the table, or the state that replaces it.
 */
export function ScoreHitTable({ engagementId, refreshToken, cappedBy, listScoreHits, t }: ScoreHitTableProps): ReactNode {
  const load = useCallback(async () => {
    const page = await listScoreHits(engagementId)
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listScoreHits, engagementId])
  const state = useListing<ScoreHitRecord>(load, refreshToken)

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('hits.error', { message: state.error ?? '' })}</p>
  if (state.items.length === 0) return <p className={css.empty}>{state.phase === 'loading' ? t('hits.loading') : t('hits.empty')}</p>
  return (
    <>
      <table className={css.table} aria-label={t('hits.aria')}>
        <thead>
          <tr>
            <th scope="col" className={css.cellKind}>{t('column.rule')}</th>
            <th scope="col" className={css.cellKind}>{t('column.points')}</th>
            <th scope="col" className={css.cellTarget}>{t('column.target')}</th>
            <th scope="col" className={css.cellKind}>{t('column.status')}</th>
            <th scope="col" className={css.cellId}>{t('column.cappedBy')}</th>
            <th scope="col" className={css.cellPorts}>{t('column.evidence')}</th>
          </tr>
        </thead>
        <tbody>
          {state.items.map(hit => (
            <tr key={hit.id}>
              <td className={css.cellKind}>{hit.ruleCode}</td>
              <td className={css.cellKind}>{hit.points}</td>
              <td className={css.cellTarget}>{hit.target}</td>
              <td className={css.cellKind}>{hit.status}</td>
              <td className={css.cellId}>{cappedBy[hit.id] ?? '-'}</td>
              <td className={css.cellPorts}>{hit.evIds.join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
