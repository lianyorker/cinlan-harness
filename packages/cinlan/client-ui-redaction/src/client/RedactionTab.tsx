/**
 * The Redaction right-column tab: whether redaction is on and which rule
 * version applies, the request records of the on-screen Session, and the hit
 * details of the record the person picked. The tab reads once when its body
 * mounts and again whenever a session notification arrives; it polls nothing.
 * A record holds no value text. The detail of the picked record has three
 * views while the record carries excerpts: the rewritten text with its
 * placeholders marked, the same text with each placeholder in the shape of its
 * value, and the hit table (the kind, the field, the masked head, the length,
 * the placeholder, the count, and the action of each value, with the rewritten
 * text around it). A record written before excerpts has the hit table only.
 */

import { useCallback, useState, type ReactNode } from 'react'
import type { RedactionRequestRecord } from '@cinlan/clh-cinlan-redaction/types'
import { Button, IconRefreshOutlineRegular } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the Session identity the session-scope seat hands the tab body.
import type {} from '@cinlan/clh-client-ui-session/client'
import { ACTION_LABEL, LISTED_REQUESTS, SHOWN_FINGERPRINT, kindLabel, type RedactionTabInjected } from './definition.ts'
import { MaskedText, ShapedText } from './ExcerptViews.tsx'
import type { NS } from './locales.ts'
import { useRead } from './useRead.ts'
import css from './Redaction.module.css'

/** One view of the detail of a record. */
type DetailView = 'masked' | 'shaped' | 'hits'

/** Full props of the Redaction tab body. */
export type RedactionTabProps = PropsRuntime<'sidebar.right.pane.tab'>
  & InjectFace<RedactionTabInjected>
  & PropsLocale<typeof NS>

/**
 * Render the Redaction tab.
 * @param props - the on-screen Session, the activity counter hook, the Remote calls, and the namespace-bound `t` seat.
 * @returns the tab body.
 */
export function RedactionTab({
  sessionId, useActivity, describe, listRequests, getRequest, formatTime, t,
}: RedactionTabProps): ReactNode {
  const activity = useActivity((count) => { return count })
  const [manual, setManual] = useState(0)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [view, setView] = useState<DetailView>('masked')
  const refreshToken = `${activity}:${manual}`
  const settings = useRead(describe, refreshToken)
  const list = useRead(
    useCallback(() => { return listRequests(String(sessionId), LISTED_REQUESTS) }, [listRequests, sessionId]),
    refreshToken,
  )
  const detail = useRead(
    useCallback(async (): Promise<RedactionRequestRecord | undefined> =>
      selected === undefined ? undefined : await getRequest(String(sessionId), selected), [getRequest, selected, sessionId]),
    refreshToken,
  )
  const refresh = (): void => { setManual((token) => { return token + 1 }) }
  const records = list.value ?? []
  const replaced = records.reduce((sum, record) => sum + record.replaced, 0)
  const blocked = records.filter(record => record.blocked > 0).length
  const record = detail.value
  const hits = record?.hits ?? []
  const excerpts = record?.excerpts ?? []
  const views: readonly { readonly id: DetailView; readonly label: Parameters<typeof t>[0] }[] = [
    { id: 'masked', label: 'tab.view.masked' },
    { id: 'shaped', label: 'tab.view.shaped' },
    { id: 'hits', label: 'tab.view.hits' },
  ]

  return (
    <div className={css.pane}>
      <header className={css.cardHead}>
        <h2 className={css.paneTitle}>{t('settings.title')}</h2>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('common.refresh')}
          icon={<IconRefreshOutlineRegular size={14} />}
          disabled={list.phase === 'loading'}
          onClick={refresh}
        >
          {t('common.refresh')}
        </Button>
      </header>

      {settings.phase === 'error' && <p className={css.error} role="alert">{t('load.failed', { message: settings.error ?? '' })}</p>}
      {settings.value !== undefined && (
        <>
          <ul className={css.facts} aria-label={t('status.title')}>
            <li>{t('tab.summary.requests', { count: records.length })}</li>
            <li>{t('tab.summary.replaced', { count: replaced })}</li>
            <li>{t('tab.summary.blocked', { count: blocked })}</li>
            <li>{t('status.fingerprint', { version: settings.value.fingerprint.slice(0, SHOWN_FINGERPRINT) })}</li>
          </ul>
          {!settings.value.enabled && <p className={css.hint}>{t('tab.off')}</p>}
        </>
      )}

      <h3 className={css.subTitle}>{t('tab.list.title')}</h3>
      <p className={css.hint}>{t('tab.list.hint', { count: LISTED_REQUESTS })}</p>
      {list.phase === 'error' && <p className={css.error} role="alert">{t('load.failed', { message: list.error ?? '' })}</p>}
      {list.phase !== 'error' && records.length === 0 && (
        <p className={css.hint}>{list.phase === 'loading' ? t('load.loading') : t('tab.empty')}</p>
      )}
      {records.length > 0 && (
        <table className={css.table} aria-label={t('tab.list.title')}>
          <thead>
            <tr>
              <th scope="col">{t('tab.column.time')}</th>
              <th scope="col">{t('tab.column.model')}</th>
              <th scope="col">{t('tab.column.values')}</th>
              <th scope="col">{t('tab.column.replaced')}</th>
              <th scope="col">{t('tab.column.took')}</th>
              <th scope="col">{t('tab.column.blocked')}</th>
              <th scope="col"><span className={css.hidden}>{t('tab.select')}</span></th>
            </tr>
          </thead>
          <tbody>
            {records.map(row => (
              <tr key={row.id}>
                <td>{formatTime(row.time)}</td>
                <td>{row.model}</td>
                <td>{row.values}</td>
                <td>{row.replaced}</td>
                <td>{t('tab.ms', { count: row.tookMs })}</td>
                <td>{t(row.blocked > 0 ? 'tab.blocked.yes' : 'tab.blocked.no')}</td>
                <td>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('tab.select')}
                    aria-pressed={selected === row.id}
                    onClick={() => { setSelected(row.id) }}
                  >
                    {t('tab.detail.title')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {selected !== undefined && (
        <section className={css.card} aria-label={t('tab.detail.title')}>
          <h3 className={css.cardTitle}>{t('tab.detail.title')}</h3>
          {detail.phase === 'error' && <p className={css.error} role="alert">{t('load.failed', { message: detail.error ?? '' })}</p>}
          {detail.phase === 'loading' && <p className={css.hint}>{t('tab.detail.loading')}</p>}
          {record !== undefined && hits.length === 0 && <p className={css.hint}>{t('tab.detail.empty')}</p>}
          {excerpts.length > 0 && (
            <div className={css.viewSwitch} role="group" aria-label={t('tab.view.label')}>
              {views.map(option => (
                <Button
                  key={option.id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={view === option.id}
                  onClick={() => { setView(option.id) }}
                >
                  {t(option.label)}
                </Button>
              ))}
            </div>
          )}
          {excerpts.length > 0 && view === 'shaped' && <p className={css.hint}>{t('tab.view.shapedHint')}</p>}
          {excerpts.length > 0 && view !== 'hits' && (
            <ul className={css.excerpts}>
              {excerpts.map(excerpt => (
                <li key={excerpt.path}>
                  <div className={css.meta}>{excerpt.path}</div>
                  {view === 'masked'
                    ? <MaskedText text={excerpt.text} />
                    : <ShapedText text={excerpt.text} hits={hits} />}
                </li>
              ))}
            </ul>
          )}
          {hits.length > 0 && (excerpts.length === 0 || view === 'hits') && (
            <table className={css.table} aria-label={t('tab.detail.title')}>
              <thead>
                <tr>
                  <th scope="col">{t('column.kind')}</th>
                  <th scope="col">{t('column.path')}</th>
                  <th scope="col">{t('column.head')}</th>
                  <th scope="col">{t('column.len')}</th>
                  <th scope="col">{t('column.placeholder')}</th>
                  <th scope="col">{t('column.count')}</th>
                  <th scope="col">{t('column.action')}</th>
                </tr>
              </thead>
              <tbody>
                {hits.map(hit => (
                  <tr key={hit.placeholder + '@' + hit.path}>
                    <td>{kindLabel(t, hit.kind)}</td>
                    <td>
                      {hit.path}
                      {hit.context !== undefined && (
                        <div>
                          <span className={css.hidden}>{t('tab.context')}</span>
                          <MaskedText text={hit.context} />
                        </div>
                      )}
                    </td>
                    <td>{hit.head}</td>
                    <td>{hit.len}</td>
                    <td>{hit.placeholder}</td>
                    <td>{hit.count}</td>
                    <td>{t(ACTION_LABEL[hit.action])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  )
}
