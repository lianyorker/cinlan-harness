/**
 * The status filter a tab body draws above its table: one pill per state the
 * listing accepts and one that lists every state. The body owns the selection
 * and reads its listing again whenever it changes.
 */

import type { ReactNode } from 'react'
import { Pill } from '@cinlan/clh-client-ui-primitives/client'
import css from './SecurityRangePage.module.css'

/** One choice of the filter. */
export interface StatusFilterOption<Value extends string> {
  /** The state the choice lists; undefined lists every state. */
  readonly value: Value | undefined
  /** Localized label of the choice. */
  readonly label: string
}

/**
 * Render the filter row of one tab body.
 * @param props.options - the choices in display order.
 * @param props.value - the selected state; undefined while every state is listed.
 * @param props.onChange - called with the state a pressed pill asks for.
 * @param props.label - localized accessible name of the filter.
 * @returns the filter row.
 */
export function StatusFilter<Value extends string>({ options, value, onChange, label }: {
  options: readonly StatusFilterOption<Value>[]
  value: Value | undefined
  onChange: (value: Value | undefined) => void
  label: string
}): ReactNode {
  return (
    <div className={css.filters} role="group" aria-label={label}>
      {options.map(option => (
        <Pill
          key={option.value ?? 'all'}
          active={option.value === value}
          aria-pressed={option.value === value}
          onClick={() => { onChange(option.value) }}
        >
          {option.label}
        </Pill>
      ))}
    </div>
  )
}
