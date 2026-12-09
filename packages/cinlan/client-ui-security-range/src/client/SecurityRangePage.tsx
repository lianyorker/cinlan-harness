/**
 * The security research main panel: the engagement selector, the seven
 * read-only tabs of the selected engagement, the refresh that reads the ledger
 * again, and the control that starts a security-research Session. The page is
 * read-only: it reads the engagement list through the injected Remote call,
 * hands the selected engagement and the refresh generation to the tab body it
 * renders, and holds no state beyond that. The selected engagement is not page
 * state: it belongs to the selection owner the right-column pages read too, so
 * the page reads it through the bound hook and writes it through the owner's
 * callbacks.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { EngagementSummary } from '@cinlan/clh-cinlan-security-range/types'
import type { ObservableSnapshot } from '@cinlan/clh-client-store'
import { Button, IconRefreshOutlineRegular, Menu, SegmentedTabs } from '@cinlan/clh-client-ui-primitives/client'
import type { SegmentedTab } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRenderSlots } from '@cinlan/clh-client-ui-slots/client'
import type {} from './slots.ts'
import { NewSecuritySession } from './NewSecuritySession.tsx'
import { NS } from './locales.ts'
import type { EngagementSelection } from './selection.ts'
import css from './SecurityRangePage.module.css'

/** Registration-side business face of the security research page. */
export interface SecurityRangeInjected {
  hooks: {
    /** The engagement every security research surface reads; the right-column pages read the same source. */
    selection: ObservableSnapshot<EngagementSelection>
  }
  /** Read the engagement summaries the Host's ledger holds, newest first. */
  readonly listEngagements: () => Promise<readonly EngagementSummary[]>
  /** Record the engagement the operator picked in the selector. */
  readonly selectEngagement: (engagementId: string) => void
  /** Settle the selection against the ids a fresh listing holds: keep the current one, else fall back to the first. */
  readonly settleEngagementSelection: (availableIds: readonly string[]) => void
  /** Start a blank or new Session under the security-research preset with this opening prompt. */
  readonly startSecuritySession: (prompt: string) => void
}

/** The slot each tab renders; the tab body of each is registered by its own Remote access gate. */
const TAB_SLOTS = {
  assets: 'main.securityRange.assets',
  findings: 'main.securityRange.findings',
  evidence: 'main.securityRange.evidence',
  residuals: 'main.securityRange.residuals',
  score: 'main.securityRange.score',
  knowledge: 'main.securityRange.knowledge',
  report: 'main.securityRange.report',
} as const

/** Which tab body the page renders. */
type Tab = keyof typeof TAB_SLOTS

/** Full props of the security research main panel. */
export type SecurityRangePageProps = PropsLocale<typeof NS> & InjectFace<SecurityRangeInjected>
& PropsRenderSlots<typeof TAB_SLOTS[Tab]>

/** Load phase of the engagement listing. */
type Phase = 'loading' | 'ready' | 'error'

/** The engagement listing as the page currently holds it. */
interface ListingState {
  readonly phase: Phase
  readonly engagements: readonly EngagementSummary[]
  readonly error?: string
}

/** The state a fresh listing starts from; an empty list keeps the selector visible while it reloads. */
const initialState: ListingState = { phase: 'loading', engagements: [] }

/**
 * Render the security research panel with its engagement selector, tabs, refresh control, and new-session control.
 * @param props - the selection hook and writes, the listing and session calls, the owned tab slots, and the `t` seat.
 * @returns the panel element.
 */
export function SecurityRangePage({
  useSelection, listEngagements, selectEngagement, settleEngagementSelection, startSecuritySession, renderSlot, t,
}: SecurityRangePageProps): ReactNode {
  const [state, setState] = useState<ListingState>(initialState)
  const selected = useSelection(selection => selection.engagementId)
  const [tab, setTab] = useState<Tab>('assets')
  const [refreshToken, setRefreshToken] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  // One generation per started read; an answer from a superseded read never replaces the newer one.
  const generation = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const started = ++generation.current
    setState(previous => ({ phase: 'loading', engagements: previous.engagements }))
    try {
      const engagements = await listEngagements()
      if (generation.current !== started) return
      setState({ phase: 'ready', engagements })
      settleEngagementSelection(engagements.map(engagement => engagement.id))
    } catch (error) {
      if (generation.current === started) {
        setState({ phase: 'error', engagements: [], error: error instanceof Error ? error.message : String(error) })
      }
    }
  }, [listEngagements, settleEngagementSelection])

  useEffect(() => {
    void load()
    return () => { generation.current++ }
  }, [load])

  const refresh = useCallback((): void => {
    setRefreshToken(token => token + 1)
    void load()
  }, [load])

  const items = useMemo<readonly [SegmentedTab<Tab>, ...SegmentedTab<Tab>[]]>(() => [
    { value: 'assets', label: t('tab.assets'), id: 'security-range-tab-assets', panelId: 'security-range-panel-assets' },
    { value: 'findings', label: t('tab.findings'), id: 'security-range-tab-findings', panelId: 'security-range-panel-findings' },
    { value: 'evidence', label: t('tab.evidence'), id: 'security-range-tab-evidence', panelId: 'security-range-panel-evidence' },
    { value: 'residuals', label: t('tab.residuals'), id: 'security-range-tab-residuals', panelId: 'security-range-panel-residuals' },
    { value: 'score', label: t('tab.score'), id: 'security-range-tab-score', panelId: 'security-range-panel-score' },
    { value: 'knowledge', label: t('tab.knowledge'), id: 'security-range-tab-knowledge', panelId: 'security-range-panel-knowledge' },
    { value: 'report', label: t('tab.report'), id: 'security-range-tab-report', panelId: 'security-range-panel-report' },
  ], [t])

  const busy = state.phase === 'loading'
  const current = state.engagements.find(engagement => engagement.id === selected)
  const unavailable = <p className={css.empty}>{t('tab.unavailable')}</p>
  return (
    <div className={css.page}>
      <header className={css.header}>
        <div className={css.headerTitleGroup}>
          <h1 className={css.title}>{t('title')}</h1>
          {state.phase === 'ready' && state.engagements.length > 0 && (
            <span className={css.subtitle}>{t('count', { count: state.engagements.length })}</span>
          )}
        </div>
        <div className={css.controls}>
          {state.engagements.length > 0 && (
            <Menu
              open={menuOpen}
              anchor={(
                <Button variant="ghost" size="sm" onClick={() => { setMenuOpen(open => !open) }}>
                  {current === undefined ? t('engagement.select') : `${current.name} (${current.id})`}
                </Button>
              )}
              items={state.engagements.map(engagement => ({ id: engagement.id, label: `${engagement.name} (${engagement.id})` }))}
              selectedId={selected}
              onSelect={(id) => { selectEngagement(id); setMenuOpen(false) }}
              onClose={() => { setMenuOpen(false) }}
            />
          )}
          <NewSecuritySession startSession={startSecuritySession} t={t} />
          <Button
            variant="ghost"
            size="sm"
            icon={<IconRefreshOutlineRegular size={14} />}
            disabled={busy}
            onClick={refresh}
          >
            {busy ? t('refreshing') : t('refresh')}
          </Button>
        </div>
      </header>
      <div className={css.body}>
        {state.phase === 'error'
          ? <p className={css.error} role="alert">{t('error', { message: state.error ?? '' })}</p>
          : state.engagements.length === 0
            ? <p className={css.empty}>{busy ? t('loading') : t('empty')}</p>
            : (
              <>
                <div className={css.tabsScroll}>
                  <SegmentedTabs items={items} value={tab} onChange={setTab} label={t('tabs.aria')} size="sm" className={css.tabs} />
                </div>
                {selected === undefined
                  ? <p className={css.empty}>{t('engagement.hint')}</p>
                  : (
                    <div
                      id={`security-range-panel-${tab}`}
                      role="tabpanel"
                      aria-labelledby={`security-range-tab-${tab}`}
                      className={css.panel}
                    >
                      {renderSlot(TAB_SLOTS[tab], { engagementId: selected, refreshToken }, { fallback: unavailable })}
                    </div>
                  )}
              </>
            )}
      </div>
    </div>
  )
}
