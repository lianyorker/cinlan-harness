/**
 * The Try it card: one text, the rewritten text, and one row per value found.
 * The owning service computes the result; nothing is recorded as a request.
 */

import { useState, type ReactNode } from 'react'
import type { RedactionPreview } from '@cinlan/clh-cinlan-redaction/types'
import { Button } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@cinlan/clh-client-ui-slots/client'
import { ACTION_LABEL, kindLabel, type RedactionSettingsInjected } from './definition.ts'
import type { NS } from './locales.ts'
import { messageOf } from './useRead.ts'
import css from './Redaction.module.css'

/** What the card shows under the text field. */
type PreviewState =
  | { readonly phase: 'idle' | 'loading' }
  | { readonly phase: 'ready'; readonly value: RedactionPreview }
  | { readonly phase: 'error'; readonly message: string }

/** Full props of the Try it card: the preview call and the namespace-bound `t` seat. */
export type PreviewCardProps = InjectFace<Pick<RedactionSettingsInjected, 'preview'>> & PropsLocale<typeof NS>

/**
 * Render the Try it card.
 * @param props - the preview call and the namespace-bound `t` seat.
 * @returns the card.
 */
export function PreviewCard({ preview, t }: PreviewCardProps): ReactNode {
  const [text, setText] = useState('')
  const [state, setState] = useState<PreviewState>({ phase: 'idle' })
  const run = (): void => {
    if (text === '') return
    setState({ phase: 'loading' })
    void preview(text).then(
      (value) => { setState({ phase: 'ready', value }) },
      (error: unknown) => { setState({ phase: 'error', message: messageOf(error) }) },
    )
  }
  const result = state.phase === 'ready' ? state.value : undefined
  return (
    <section className={css.card}>
      <h3 className={css.cardTitle}>{t('preview.title')}</h3>
      <p className={css.hint}>{t('preview.hint')}</p>
      <textarea
        className={css.textarea}
        rows={4}
        aria-label={t('preview.placeholder')}
        placeholder={t('preview.placeholder')}
        value={text}
        onChange={(event) => { setText(event.target.value) }}
      />
      <div className={css.actions}>
        <Button size="sm" variant="primary" disabled={text === '' || state.phase === 'loading'} onClick={run}>
          {state.phase === 'loading' ? t('load.loading') : t('preview.run')}
        </Button>
      </div>
      {state.phase === 'idle' && <p className={css.hint}>{t('preview.idle')}</p>}
      {state.phase === 'error' && <p className={css.error} role="alert">{t('load.failed', { message: state.message })}</p>}
      {result !== undefined && (
        <>
          {result.hits.length === 0
            ? <p className={css.hint}>{t('preview.empty')}</p>
            : <p className={css.hint}>{t('preview.replaced', { count: result.replaced })}</p>}
          <pre className={css.pre}>{result.text}</pre>
          {result.hits.length > 0 && (
            <table className={css.table} aria-label={t('column.kind')}>
              <thead>
                <tr>
                  <th scope="col">{t('column.kind')}</th>
                  <th scope="col">{t('column.head')}</th>
                  <th scope="col">{t('column.len')}</th>
                  <th scope="col">{t('column.placeholder')}</th>
                  <th scope="col">{t('column.action')}</th>
                </tr>
              </thead>
              <tbody>
                {result.hits.map(hit => (
                  <tr key={hit.placeholder}>
                    <td>{kindLabel(t, hit.kind)}</td>
                    <td>{hit.head}</td>
                    <td>{hit.len}</td>
                    <td>{hit.placeholder}</td>
                    <td>{t(ACTION_LABEL[hit.action])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}
