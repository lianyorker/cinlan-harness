/**
 * Asset tab body of the security research panel: the read-only asset table of
 * the selected engagement. The body reads its own bounded page through the
 * injected Remote call, on mount and on every refresh generation the page
 * hands it.
 */

import { useCallback } from 'react'
import type { ReactNode } from 'react'
import type { AssetRecord } from '@cinlan/clh-cinlan-security-range/types'
import { useListing } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { AssetTableProps } from './slots.ts'

/**
 * Render the asset table of one engagement.
 * @param props - the engagement to read, the refresh generation, the injected listing call, and the namespace-bound `t` seat.
 * @returns the table, or the state that replaces it.
 */
export function AssetTable({ engagementId, refreshToken, listAssets, t }: AssetTableProps): ReactNode {
  const load = useCallback(async () => {
    const page = await listAssets(engagementId)
    return { items: page.items, more: page.nextCursor !== undefined }
  }, [listAssets, engagementId])
  const state = useListing<AssetRecord>(load, refreshToken)

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('assets.error', { message: state.error ?? '' })}</p>
  if (state.items.length === 0) return <p className={css.empty}>{state.phase === 'loading' ? t('assets.loading') : t('assets.empty')}</p>
  return (
    <>
      <table className={css.table} aria-label={t('assets.aria')}>
        <thead>
          <tr>
            <th scope="col" className={css.cellTarget}>{t('column.target')}</th>
            <th scope="col" className={css.cellKind}>{t('column.kind')}</th>
            <th scope="col" className={css.cellPorts}>{t('column.ports')}</th>
            <th scope="col" className={css.cellTitle}>{t('column.fingerprint')}</th>
            <th scope="col" className={css.cellKind}>{t('column.priority')}</th>
            <th scope="col" className={css.cellKind}>{t('column.status')}</th>
            <th scope="col" className={css.cellSeen}>{t('column.lastSeen')}</th>
          </tr>
        </thead>
        <tbody>
          {state.items.map(asset => (
            <tr key={asset.id}>
              <td className={css.cellTarget}>{asset.target}</td>
              <td className={css.cellKind}>{asset.kind}</td>
              <td className={css.cellPorts}>{asset.ports.join(', ')}</td>
              <td className={css.cellTitle}>{asset.fingerprint ?? '-'}</td>
              <td className={css.cellKind}>{asset.priority ?? '-'}</td>
              <td className={css.cellKind}>{asset.status ?? '-'}</td>
              <td className={css.cellSeen}>{asset.lastSeen}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.more && <p className={css.hint}>{t('list.partial')}</p>}
    </>
  )
}
