/**
 * The Security research settings page: the six cards in a fixed order, each in
 * its own card box. A card whose endpoint the current Peer may not call is not
 * registered, and the page renders its own unavailable state in that card's
 * place.
 */

import { Fragment, type ReactNode } from 'react'
import { SECURITY_CARD_SLOTS, type SecuritySettingsSectionProps } from './slots.ts'
import css from './SecurityAdmin.module.css'

/**
 * Render the Security research settings page.
 * @param props - the authorized card renderer and the namespace-bound `t` seat.
 * @returns the page body.
 */
export function SecuritySettingsSection({ renderSlot, t }: SecuritySettingsSectionProps): ReactNode {
  const denied = (
    <section className={css.card}>
      <p className={css.denied}>{t('card.denied')}</p>
    </section>
  )
  return (
    <div className={css.page}>
      <h2 className={css.pageTitle}>{t('settings.title')}</h2>
      {SECURITY_CARD_SLOTS.map(slot => <Fragment key={slot}>{renderSlot(slot, {}, { fallback: denied })}</Fragment>)}
    </div>
  )
}
