/**
 * The editors of the settings section: one switch row, one list of short
 * strings, and the list of custom rules. A switch saves the moment it is
 * toggled; a text row saves on Enter or when its field loses focus. An editor
 * keeps what the person typed until the owning service accepted it, so a
 * refused rule stays in its row with the service's reason beside the list.
 */

import { useState, type ReactNode } from 'react'
import type { RedactionCustomRule } from '@cinlan/clh-cinlan-redaction/types'
import type { TranslateNS } from '@cinlan/clh-client-locale/client'
import { Button, Input, Switch } from '@cinlan/clh-client-ui-primitives/client'
import type { CinlanRedactionKey, NS } from './locales.ts'
import { draftOf, rulesOf, type RuleDraft } from './definition.ts'
import css from './Redaction.module.css'

/**
 * Render one labelled switch.
 * @param props.label - the switch label.
 * @param props.hint - one sentence under the label; undefined for a switch that needs none.
 * @param props.checked - whether the switch is on.
 * @param props.disabled - whether the switch takes no gesture.
 * @param props.onChange - receives the next value.
 * @returns the switch row.
 */
export function SwitchRow({ label, hint, checked, disabled, onChange }: {
  readonly label: string
  readonly hint?: string | undefined
  readonly checked: boolean
  readonly disabled: boolean
  readonly onChange: (next: boolean) => void
}): ReactNode {
  return (
    <div className={css.item}>
      <div className={css.itemText}>
        <span className={css.itemTitle}>{label}</span>
        {hint !== undefined && <span className={css.hint}>{hint}</span>}
      </div>
      <div className={css.rowActions}>
        <Switch checked={checked} disabled={disabled} label={label} onChange={onChange} />
      </div>
    </div>
  )
}

/** Whether two string lists hold the same entries in the same order. */
function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((entry, index) => entry === right[index])
}

/** Remove the surrounding whitespace of every entry and drop the empty ones. */
function normalize(entries: readonly string[]): string[] {
  return entries.map(entry => entry.trim()).filter(entry => entry !== '')
}

/**
 * Render one editable list of short strings.
 * @param props.idPrefix - id prefix of the row inputs and buttons.
 * @param props.value - the stored entries.
 * @param props.addLabel - text of the add button and accessible name of the empty row it opens.
 * @param props.entryLabel - accessible name of the entry at one position, counting from one.
 * @param props.disabled - whether the list takes no gesture.
 * @param props.onSave - receives the next entries, without empty ones.
 * @param props.t - the namespace-bound `t` seat.
 * @returns the list.
 */
export function StringListEditor({ idPrefix, value, addLabel, entryLabel, disabled, onSave, t }: {
  readonly idPrefix: string
  readonly value: readonly string[]
  readonly addLabel: string
  readonly entryLabel: (position: number) => string
  readonly disabled: boolean
  readonly onSave: (next: readonly string[]) => void
  readonly t: TranslateNS<typeof NS>
}): ReactNode {
  // What the person typed stays in the rows until the stored list holds it; an open empty row waits for its first character.
  const [draft, setDraft] = useState<readonly string[] | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const edited = draft ?? value
  const rows = !open && sameStrings(normalize(edited), value) ? value : edited
  const save = (): void => {
    setOpen(false)
    const cleaned = normalize(rows)
    if (!sameStrings(cleaned, value)) onSave(cleaned)
  }
  return (
    <div className={css.list}>
      {rows.map((entry, index) => (
        <div key={`${idPrefix}-${index}`} className={css.item}>
          <Input
            id={`${idPrefix}-${index}`}
            aria-label={entry.trim() === '' ? addLabel : entryLabel(index + 1)}
            value={entry}
            disabled={disabled}
            onChange={(event) => {
              setDraft(rows.map((row, at) => at === index ? event.target.value : row))
              if (event.target.value !== '') setOpen(false)
            }}
            onBlur={save}
            onKeyDown={(event) => { if (event.key === 'Enter') save() }}
          />
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('common.remove')}
            disabled={disabled}
            onClick={() => {
              const next = rows.filter((_row, at) => at !== index)
              if (rows[index] === '') setOpen(false)
              setDraft(next)
              if (!sameStrings(normalize(next), value)) onSave(normalize(next))
            }}
          >
            {t('common.remove')}
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => { setDraft([...rows, '']); setOpen(true) }}>
        {addLabel}
      </Button>
    </div>
  )
}

/** Whether two stored rules are the same rules, field by field. */
function sameRules(left: readonly RedactionCustomRule[], right: readonly RedactionCustomRule[]): boolean {
  return left.length === right.length && left.every((rule, index) => {
    const other = right[index]
    return other !== undefined && rule.kind === other.kind
      && (rule.prefix ?? '') === (other.prefix ?? '') && (rule.regex ?? '') === (other.regex ?? '')
  })
}

/**
 * Render the editable list of custom rules: each row names a kind and a prefix or a regular expression.
 * @param props.value - the stored rules.
 * @param props.disabled - whether the list takes no gesture.
 * @param props.onSave - receives the next rules; a row without a kind name is left out.
 * @param props.t - the namespace-bound `t` seat.
 * @returns the rule list.
 */
export function RuleListEditor({ value, disabled, onSave, t }: {
  readonly value: readonly RedactionCustomRule[]
  readonly disabled: boolean
  readonly onSave: (next: readonly RedactionCustomRule[]) => void
  readonly t: TranslateNS<typeof NS>
}): ReactNode {
  // What the person typed stays in the rows until the stored rules hold it; an open blank row waits for its kind name.
  const [draft, setDraft] = useState<readonly RuleDraft[] | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const edited = draft ?? value.map(draftOf)
  const rows = !open && sameRules(rulesOf(edited), value) ? value.map(draftOf) : edited
  const edit = (index: number, field: 'kind' | 'prefix' | 'regex', text: string): void => {
    setDraft(rows.map((row, at) => at === index ? { ...row, [field]: text } : row))
    if (field === 'kind' && text.trim() !== '') setOpen(false)
  }
  const save = (): void => {
    setOpen(false)
    const next = rulesOf(rows)
    if (!sameRules(next, value)) onSave(next)
  }
  const field = (index: number, name: 'prefix' | 'regex', label: CinlanRedactionKey): ReactNode => (
    <div className={css.field}>
      <label className={css.label} htmlFor={`redaction-rule-${index}-${name}`}>{t(label)}</label>
      <Input
        id={`redaction-rule-${index}-${name}`}
        value={rows[index]?.[name] ?? ''}
        disabled={disabled}
        onChange={(event) => { edit(index, name, event.target.value) }}
        onBlur={save}
        onKeyDown={(event) => { if (event.key === 'Enter') save() }}
      />
    </div>
  )
  return (
    <div className={css.list}>
      {rows.map((row, index) => (
        <div key={index} className={css.item}>
          <div className={css.fieldRow}>
            <div className={css.field}>
              <label className={css.label} htmlFor={`redaction-rule-${index}-kind`}>{t('rules.kind')}</label>
              <Input
                id={`redaction-rule-${index}-kind`}
                value={row.kind}
                disabled={disabled}
                onChange={(event) => { edit(index, 'kind', event.target.value) }}
                onBlur={save}
                onKeyDown={(event) => { if (event.key === 'Enter') save() }}
              />
            </div>
            {field(index, 'prefix', 'rules.prefix')}
            {field(index, 'regex', 'rules.regex')}
          </div>
          {(row.prefix.trim() !== '' || row.regex.trim() !== '') && row.kind.trim() === '' && (
            <span className={css.hint}>{t('rules.kindRequired')}</span>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('rules.remove')}
            disabled={disabled}
            onClick={() => {
              if ((rows[index]?.kind ?? '') === '') setOpen(false)
              const next = rulesOf(rows.filter((_row, at) => at !== index))
              setDraft(next.map(draftOf))
              if (!sameRules(next, value)) onSave(next)
            }}
          >
            {t('common.remove')}
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => { setDraft([...rows, { kind: '', prefix: '', regex: '' }]); setOpen(true) }}>
        {t('rules.add')}
      </Button>
    </div>
  )
}
