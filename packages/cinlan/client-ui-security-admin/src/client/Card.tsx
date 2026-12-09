/**
 * The frame every card of the Security research page shares: its title, its
 * one sentence of orientation, and its body. A card that carries a control in
 * its head passes it as `actions`, which sits at the head's right edge.
 */

import type { ReactNode } from 'react'
import css from './SecurityAdmin.module.css'

/**
 * Render one card frame.
 * @param props.title - the card title.
 * @param props.hint - the sentence that says what the card reads or changes.
 * @param props.actions - the card's head control, or undefined for a card without one.
 * @param props.children - the card body.
 * @returns the card element.
 */
export function Card({ title, hint, actions, children }: {
  readonly title: string
  readonly hint: string
  readonly actions?: ReactNode
  readonly children: ReactNode
}): ReactNode {
  return (
    <section className={css.card}>
      {actions === undefined
        ? <h4 className={css.cardTitle}>{title}</h4>
        : (
          <div className={css.cardHead}>
            <h4 className={css.cardTitle}>{title}</h4>
            <div className={css.cardActions}>{actions}</div>
          </div>
        )}
      <p className={css.hint}>{hint}</p>
      {children}
    </section>
  )
}
