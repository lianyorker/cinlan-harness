/**
 * Report tab body of the security research panel: the Markdown report the
 * ledger exported for the selected engagement. The report is shown as plain
 * text in one `pre` element; no part of it is parsed as HTML.
 */

import { useCallback } from 'react'
import type { ReactNode } from 'react'
import { useRead } from './useListing.ts'
import css from './SecurityRangePage.module.css'
import type { ReportPanelProps } from './slots.ts'

/**
 * Render the exported report of one engagement.
 * @param props - the engagement to read, the refresh generation, the injected report call, and the namespace-bound `t` seat.
 * @returns the report text with its path and size, or the state that replaces it.
 */
export function ReportPanel({ engagementId, refreshToken, getReport, t }: ReportPanelProps): ReactNode {
  const load = useCallback(() => getReport(engagementId), [getReport, engagementId])
  const state = useRead(load, refreshToken)

  if (state.phase === 'error') return <p className={css.error} role="alert">{t('report.error', { message: state.error ?? '' })}</p>
  const report = state.value
  if (report === undefined) return <p className={css.empty}>{state.phase === 'loading' ? t('report.loading') : t('report.empty')}</p>
  return (
    <>
      <p className={css.meta}>{t('report.path', { path: report.path })}</p>
      <p className={css.meta}>{t('report.bytes', { bytes: report.bytes })}</p>
      {report.truncated && <p className={css.hint}>{t('report.truncated', { bytes: report.bytes })}</p>}
      <pre className={css.report} aria-label={t('report.aria')}>{report.markdown}</pre>
    </>
  )
}
