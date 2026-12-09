/**
 * Score tab body of the security research panel: the machine-score board of the
 * selected engagement — the total, the per-point and per-group shares, the cap
 * usage, the deduplication buckets, the unverified evidence count, and the
 * items the machine score leaves to a human — followed by the score-hit table
 * the board's own child slot renders. The human score is not part of the board
 * and is never shown here.
 */

import { useCallback, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useRead } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { ScoreBoardProps } from './slots.ts'

/**
 * Render the machine-score board of one engagement and the hit table below it.
 * @param props - the engagement to read, the refresh generation, the injected board call, the hit-table slot, and the `t` seat.
 * @returns the board, or the state that replaces it.
 */
export function ScoreBoardView({ engagementId, refreshToken, renderSlot, getScoreBoard, t }: ScoreBoardProps): ReactNode {
  const load = useCallback(() => getScoreBoard(engagementId), [getScoreBoard, engagementId])
  const state = useRead(load, refreshToken)
  const board = state.value
  const cappedBy = useMemo(() => {
    const winners: Record<string, string> = {}
    for (const hit of board?.hits ?? []) {
      if (hit.cappedBy !== undefined) winners[hit.id] = hit.cappedBy
    }
    return winners
  }, [board])

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('score.error', { message: state.error ?? '' })}</p>
  if (board === undefined) return <p className={css.empty}>{t('score.loading')}</p>
  if (board.hits.length === 0) return <p className={css.empty}>{t('score.empty')}</p>
  return (
    <section className={css.section} aria-label={t('score.aria')}>
      <p className={css.total}>{t('score.total', { points: board.total })}</p>
      <p className={css.meta}>{t('score.unverified', { count: board.unverifiedEvidenceCount })}</p>
      <p className={css.meta}>{t('score.humanNote')}</p>

      <h2 className={css.sectionTitle}>{t('score.byRule')}</h2>
      <table className={css.table} aria-label={t('score.byRule')}>
        <thead>
          <tr>
            <th scope="col" className={css.cellKind}>{t('column.rule')}</th>
            <th scope="col" className={css.cellTitle}>{t('column.ruleName')}</th>
            <th scope="col" className={css.cellKind}>{t('column.group')}</th>
            <th scope="col" className={css.cellKind}>{t('column.counted')}</th>
            <th scope="col" className={css.cellKind}>{t('column.points')}</th>
            <th scope="col" className={css.cellKind}>{t('column.cappedHits')}</th>
          </tr>
        </thead>
        <tbody>
          {board.byRule.map(rule => (
            <tr key={rule.ruleCode}>
              <td className={css.cellKind}>{rule.ruleCode}</td>
              <td className={css.cellTitle}>{rule.name}</td>
              <td className={css.cellKind}>{rule.groupName ?? '-'}</td>
              <td className={css.cellKind}>{rule.countedHits}</td>
              <td className={css.cellKind}>{rule.points}</td>
              <td className={css.cellKind}>{rule.cappedHits}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className={css.sectionTitle}>{t('score.byGroup')}</h2>
      <table className={css.table} aria-label={t('score.byGroup')}>
        <thead>
          <tr>
            <th scope="col" className={css.cellTitle}>{t('column.group')}</th>
            <th scope="col" className={css.cellKind}>{t('column.counted')}</th>
            <th scope="col" className={css.cellKind}>{t('column.points')}</th>
          </tr>
        </thead>
        <tbody>
          {board.byGroup.map(group => (
            <tr key={group.groupName}>
              <td className={css.cellTitle}>{group.groupName}</td>
              <td className={css.cellKind}>{group.countedHits}</td>
              <td className={css.cellKind}>{group.points}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className={css.sectionTitle}>{t('score.caps')}</h2>
      {board.caps.length === 0
        ? <p className={css.empty}>{t('score.caps.none')}</p>
        : (
          <table className={css.table} aria-label={t('score.caps')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellKind}>{t('column.rule')}</th>
                <th scope="col" className={css.cellKind}>{t('column.cap')}</th>
                <th scope="col" className={css.cellKind}>{t('column.used')}</th>
                <th scope="col" className={css.cellKind}>{t('column.cappedHits')}</th>
              </tr>
            </thead>
            <tbody>
              {board.caps.map(cap => (
                <tr key={cap.ruleCode}>
                  <td className={css.cellKind}>{cap.ruleCode}</td>
                  <td className={css.cellKind}>{cap.cap}</td>
                  <td className={css.cellKind}>{cap.used}</td>
                  <td className={css.cellKind}>{cap.cappedHits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      <h2 className={css.sectionTitle}>{t('score.buckets')}</h2>
      {board.buckets.length === 0
        ? <p className={css.empty}>{t('score.buckets.none')}</p>
        : (
          <table className={css.table} aria-label={t('score.buckets')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellTitle}>{t('column.bucket')}</th>
                <th scope="col" className={css.cellKind}>{t('column.rule')}</th>
                <th scope="col" className={css.cellKind}>{t('column.scope')}</th>
                <th scope="col" className={css.cellKind}>{t('column.competitors')}</th>
                <th scope="col" className={css.cellId}>{t('column.winner')}</th>
              </tr>
            </thead>
            <tbody>
              {board.buckets.map(bucket => (
                <tr key={bucket.key}>
                  <td className={css.cellTitle}>{bucket.key}</td>
                  <td className={css.cellKind}>{bucket.ruleCode}</td>
                  <td className={css.cellKind}>{bucket.scope}</td>
                  <td className={css.cellKind}>{bucket.hitIds.length}</td>
                  <td className={css.cellId}>{bucket.bestHitId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      <h2 className={css.sectionTitle}>{t('score.manualReview')}</h2>
      {board.manualReview.length === 0
        ? <p className={css.empty}>{t('score.manualReview.none')}</p>
        : (
          <table className={css.table} aria-label={t('score.manualReview')}>
            <thead>
              <tr>
                <th scope="col" className={css.cellKind}>{t('column.code')}</th>
                <th scope="col" className={css.cellTitle}>{t('column.reason')}</th>
                <th scope="col" className={css.cellKind}>{t('column.rule')}</th>
                <th scope="col" className={css.cellId}>{t('column.hitId')}</th>
              </tr>
            </thead>
            <tbody>
              {board.manualReview.map((item, index) => (
                <tr key={item.code + ':' + (item.hitId ?? String(index))}>
                  <td className={css.cellKind}>{item.code}</td>
                  <td className={css.cellTitle}>{item.reason}</td>
                  <td className={css.cellKind}>{item.ruleCode ?? '-'}</td>
                  <td className={css.cellId}>{item.hitId ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

      {renderSlot('main.securityRange.scoreHits', { engagementId, refreshToken, cappedBy },
        { fallback: <p className={css.empty}>{t('tab.unavailable')}</p> })}
    </section>
  )
}
