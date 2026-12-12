/**
 * The frame every card of the Redaction settings section shares: its title,
 * its one sentence of orientation, and its body.
 */

import type { ReactNode } from 'react'
import css from './Redaction.module.css'

/**
 * Render one card frame.
 * @param props.title - the card title.
 * @param props.hint - the sentence that says what the card reads or changes; absent for a card that needs none.
 * @param props.children - the card body.
 * @returns the card element.
 */
export function Card({ title, hint, children }: {
  readonly title: string
  readonly hint?: string
  readonly children: ReactNode
}): ReactNode {
  return (
    <section className={css.card}>
      <h3 className={css.cardTitle}>{title}</h3>
      {hint !== undefined && <p className={css.hint}>{hint}</p>}
      {children}
    </section>
  )
}
