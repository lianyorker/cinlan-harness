/** Local controls of the SSH and MCP cards: a dropdown over the shared Menu, and a multi-line list field. */

import { useId, useState, type ReactNode } from 'react'
import { Menu } from '@cinlan/clh-client-ui-primitives/client'
import css from './McpSsh.module.css'

/** One choice of a {@link SelectMenu}. */
export interface SelectOption {
  /** Value the owner receives when the row is chosen. */
  readonly value: string
  /** Row text. */
  readonly label: string
}

/**
 * A dropdown that picks one value: the shared Menu under an anchor button.
 * @param props.id - stable id prefix for the anchor and the list.
 * @param props.label - accessible name of the anchor.
 * @param props.value - the selected value.
 * @param props.options - the rows in display order.
 * @param props.onChange - receives the chosen value.
 * @param props.disabled - whether the anchor refuses input.
 * @param props.fallback - text shown while the value names no option.
 * @returns the anchor and its menu.
 */
export function SelectMenu({ id, label, value, options, onChange, disabled = false, fallback }: {
  id: string
  label: string
  value: string
  options: readonly SelectOption[]
  onChange: (next: string) => void
  disabled?: boolean
  fallback: string
}): ReactNode {
  const [open, setOpen] = useState(false)
  const anchorId = useId()
  const text = options.find(option => option.value === value)?.label ?? fallback
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      selectedId={value}
      onSelect={(next) => { setOpen(false); onChange(next) }}
      items={options.map(option => ({ id: option.value, label: option.label }))}
      anchor={(
        <button
          type="button"
          id={anchorId}
          className={css.settingsSelectButton}
          data-testid={id}
          aria-haspopup="menu"
          aria-label={label}
          title={text}
          disabled={disabled || options.length === 0}
          onClick={() => { setOpen(!open) }}
        >
          {text}
        </button>
      )}
    />
  )
}

/**
 * A multi-line list field: one item per line.
 * @param props.id - stable id of the textarea.
 * @param props.label - accessible name.
 * @param props.value - the text the field shows.
 * @param props.placeholder - placeholder shown while empty.
 * @param props.rows - visible lines.
 * @param props.disabled - whether the field refuses input.
 * @param props.onChange - receives the edited text.
 * @returns the labelled textarea.
 */
export function LinesField({ id, label, value, placeholder, rows = 3, disabled = false, onChange }: {
  id: string
  label: string
  value: string
  placeholder: string
  rows?: number
  disabled?: boolean
  onChange: (text: string) => void
}): ReactNode {
  return (
    <textarea
      id={id}
      className={css.settingsTextarea}
      aria-label={label}
      placeholder={placeholder}
      rows={rows}
      spellCheck={false}
      disabled={disabled}
      value={value}
      onChange={(event) => { onChange(event.target.value) }}
    />
  )
}
