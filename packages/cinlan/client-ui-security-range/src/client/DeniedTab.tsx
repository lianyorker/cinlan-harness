/**
 * The body a right-column page shows while the current Peer may not call one
 * of the Remote endpoints the page reads. The registration swaps this body in
 * place of the reading one, so the tab stays open and says why it is empty.
 */

import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import { NS } from './locales.ts'
import css from './SecurityRangePage.module.css'

/** Full props of the denied notice: the tab's runtime share and the namespace-bound `t` seat. */
export type DeniedTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<typeof NS>

/**
 * Render the notice that this session may not read the page.
 * @param props - the namespace-bound `t` seat.
 * @returns the notice.
 */
export function DeniedTab({ t }: DeniedTabProps): ReactNode {
  return <p className={css.empty}>{t('sidebar.denied')}</p>
}
