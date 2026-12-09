/**
 * The Orchestration settings page: the read-only sentence that says what the
 * page shows, and the composition view. The view is registered inside the
 * Remote access gate of the endpoint that fills it, so a session that may not
 * read the preset roster sees the page's own unavailable state in its place
 * instead of an empty page.
 */

import type { ReactNode } from 'react'
import type { SecurityOrchestrationSectionProps } from './slots.ts'
import css from './SecurityAdmin.module.css'

/**
 * Render the Orchestration settings page.
 * @param props - the authorized slot renderer and the namespace-bound `t` seat.
 * @returns the page body.
 */
export function SecurityOrchestrationSection({ renderSlot, t }: SecurityOrchestrationSectionProps): ReactNode {
  const denied = (
    <section className={css.card}>
      <p className={css.denied}>{t('card.denied')}</p>
    </section>
  )
  return (
    <div className={css.page}>
      <h2 className={css.pageTitle}>{t('orchestration.page.title')}</h2>
      <p className={css.hint}>{t('orchestration.hint')}</p>
      {renderSlot('settings.securityOrchestration.list', {}, { fallback: denied })}
    </div>
  )
}
