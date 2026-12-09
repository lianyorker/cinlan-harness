/**
 * The right-column target-detail page: the assets and the findings of the
 * engagement the security research panel selected. The page is read-only: it
 * reads the shared selection, reads each listing through its injected Remote
 * call, and reads again on its own refresh generation.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import type { AssetRecord, FindingRecord, LedgerPage, PageOptions } from '@cinlan/clh-cinlan-security-range/types'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import { Button, IconRefreshOutlineRegular } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import { AssetTable } from './AssetTable.tsx'
import { FindingTable } from './FindingTable.tsx'
import { NS } from './locales.ts'
import type { EngagementSelection } from './selection.ts'
import css from './SecurityRangePage.module.css'

/** Remote reads and the selection source the registration supplies. */
export interface TargetDetailInjected {
  hooks: {
    /** The engagement the main panel selected. */
    selection: ObservableSnapshot<EngagementSelection>
  }
  /** Read one bounded page of the engagement's assets. */
  readonly listAssets: (engagementId: string, options?: PageOptions) => Promise<LedgerPage<AssetRecord>>
  /** Read one bounded page of the engagement's findings. */
  readonly listFindings: (engagementId: string, options?: PageOptions) => Promise<LedgerPage<FindingRecord>>
}

/** Full props of the target-detail page. */
export type TargetDetailTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<typeof NS>
& InjectFace<TargetDetailInjected>

/**
 * Render the assets and the findings of the selected engagement.
 * @param props - the selection hook, the injected listing calls, and the namespace-bound `t` seat.
 * @returns the two tables under the page header, or the state that replaces them.
 */
export function TargetDetailTab({ useSelection, listAssets, listFindings, t }: TargetDetailTabProps): ReactNode {
  const engagementId = useSelection(selection => selection.engagementId)
  const [refreshToken, setRefreshToken] = useState(0)
  if (engagementId === undefined) return <p className={css.empty}>{t('sidebar.noSelection')}</p>
  return (
    <div className={css.pane}>
      <header className={css.paneHeader}>
        <h2 className={css.paneTitle}>{t('sidebar.targets.title')}</h2>
        <Button
          variant="ghost"
          size="sm"
          icon={<IconRefreshOutlineRegular size={14} />}
          onClick={() => { setRefreshToken(token => token + 1) }}
        >
          {t('refresh')}
        </Button>
      </header>
      <AssetTable engagementId={engagementId} refreshToken={refreshToken} listAssets={listAssets} t={t} />
      <FindingTable engagementId={engagementId} refreshToken={refreshToken} listFindings={listFindings} t={t} />
    </div>
  )
}
