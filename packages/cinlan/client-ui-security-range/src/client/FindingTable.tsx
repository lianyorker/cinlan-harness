/**
 * Finding tab body of the security research panel: the read-only finding table
 * of the selected engagement. The body reads its own bounded page through the
 * injected Remote call, on mount and on every refresh generation the page
 * hands it.
 */

import { useCallback } from 'react'
import type { ReactNode } from 'react'
import type { FindingRecord } from '@cinlan/clh-cinlan-security-range/types'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { FindingTableProps } from './slots.ts'

/**
 * Render the finding table of one engagement.
 * @param props - the engagement to read, the refresh generation, the injected listing call, and the namespace-bound `t` seat.
 * @returns the table, or the state that replaces it.
 */
export function FindingTable({ engagementId, refreshToken, listFindings, t }: FindingTableProps): ReactNode {
  const load = useCallback(async () => {
    const page = await listFindings(engagementId)
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listFindings, engagementId])
  const state = useListing<FindingRecord>(load, refreshToken)

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('findings.error', { message: state.error ?? '' })}</p>
  if (state.items.length === 0) return <p className={css.empty}>{state.phase === 'loading' ? t('findings.loading') : t('findings.empty')}</p>
  return (
    <>
      <table className={css.table} aria-label={t('findings.aria')}>
        <thead>
          <tr>
            <th scope="col" className={css.cellTarget}>{t('column.target')}</th>
            <th scope="col" className={css.cellTitle}>{t('column.title')}</th>
            <th scope="col" className={css.cellSeverity}>{t('column.severity')}</th>
            <th scope="col" className={css.cellKind}>{t('column.action')}</th>
            <th scope="col" className={css.cellKind}>{t('column.status')}</th>
            <th scope="col" className={css.cellPorts}>{t('column.evidence')}</th>
            <th scope="col" className={css.cellSeen}>{t('column.created')}</th>
          </tr>
        </thead>
        <tbody>
          {state.items.map(finding => (
            <tr key={finding.id}>
              <td className={css.cellTarget}>{finding.target}</td>
              <td className={css.cellTitle}>{finding.title}</td>
              <td className={css.cellSeverity}>{finding.severity}</td>
              <td className={css.cellKind}>{finding.action}</td>
              <td className={css.cellKind}>{finding.status ?? '-'}</td>
              <td className={css.cellPorts}>{finding.evidenceRefs.join(', ')}</td>
              <td className={css.cellSeen}>{finding.createdAt}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
