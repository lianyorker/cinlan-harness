/**
 * The body the Redaction right-column tab shows while the current Peer may not
 * read the request records. The registration swaps this body in place of the
 * reading one, so the tab stays open and says why it is empty.
 */

import type { ReactNode } from 'react'
import type { PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import type { NS } from './locales.ts'
import css from './Redaction.module.css'

/** Full props of the denied notice: the tab's runtime share and the namespace-bound `t` seat. */
export type DeniedTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<typeof NS>

/**
 * Render the notice that this session may not read the records.
 * @param props - the namespace-bound `t` seat.
 * @returns the notice.
 */
export function DeniedTab({ t }: DeniedTabProps): ReactNode {
  return <p className={css.hint}>{t('tab.denied')}</p>
}
