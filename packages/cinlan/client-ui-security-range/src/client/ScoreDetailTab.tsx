/**
 * The right-column score-detail page: the machine-score board and the score
 * hits of the engagement the security research panel selected. It shows the
 * board and the hit table the main panel's score tab shows, and never the
 * human score: the human score is in the report and the two scales are never
 * added together.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import type { LedgerPage, ScoreBoard, ScoreHitPageOptions, ScoreHitRecord } from '@cinlan/clh-cinlan-security-range/types'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import { Button, IconRefreshOutlineRegular } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import { ScoreBoardView } from './ScoreBoardView.tsx'
import { ScoreHitTable } from './ScoreHitTable.tsx'
import { NS } from './locales.ts'
import type { EngagementSelection } from './selection.ts'
import type { ScoreBoardProps, ScoreHitOwnerProps } from './slots.ts'
import css from './SecurityRangePage.module.css'

/** Remote reads and the selection source the registration supplies. */
export interface ScoreDetailInjected {
  hooks: {
    /** The engagement the main panel selected. */
    selection: ObservableSnapshot<EngagementSelection>
  }
  /** Read the machine-score board of the engagement; it never carries the human score. */
  readonly getScoreBoard: (engagementId: string) => Promise<ScoreBoard>
  /** Read one bounded page of the engagement's score hits. */
  readonly listScoreHits: (engagementId: string, options?: ScoreHitPageOptions) => Promise<LedgerPage<ScoreHitRecord>>
}

/** Full props of the score-detail page. */
export type ScoreDetailTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<typeof NS>
& InjectFace<ScoreDetailInjected>

/**
 * Render the machine-score board and the hit table of the selected engagement.
 * @param props - the selection hook, the injected board and hit calls, and the namespace-bound `t` seat.
 * @returns the board under the page header, or the state that replaces it.
 */
export function ScoreDetailTab({ useSelection, getScoreBoard, listScoreHits, t }: ScoreDetailTabProps): ReactNode {
  const engagementId = useSelection(selection => selection.engagementId)
  const [refreshToken, setRefreshToken] = useState(0)
  if (engagementId === undefined) return <p className={css.empty}>{t('sidebar.noSelection')}</p>
  // The board renders its hit table through its declared child slot; the page
  // supplies that body directly, so the right column shows the same table the
  // main panel's score tab shows. The framework's renderer is generic over its
  // declared slots, so the one declared hit table needs this one assertion.
  const renderHits = ((_key: 'main.securityRange.scoreHits', values: ScoreHitOwnerProps): ReactNode => (
    <ScoreHitTable
      engagementId={values.engagementId}
      refreshToken={values.refreshToken}
      cappedBy={values.cappedBy}
      listScoreHits={listScoreHits}
      t={t}
    />
  )) as ScoreBoardProps['renderSlot']
  return (
    <div className={css.pane}>
      <header className={css.paneHeader}>
        <h2 className={css.paneTitle}>{t('sidebar.score.title')}</h2>
        <Button
          variant="ghost"
          size="sm"
          icon={<IconRefreshOutlineRegular size={14} />}
          onClick={() => { setRefreshToken(token => token + 1) }}
        >
          {t('refresh')}
        </Button>
      </header>
      <ScoreBoardView
        engagementId={engagementId}
        refreshToken={refreshToken}
        renderSlot={renderHits}
        getScoreBoard={getScoreBoard}
        t={t}
      />
    </div>
  )
}
