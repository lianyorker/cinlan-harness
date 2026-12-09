/**
 * The toolkit card: the cached probe of every declared tool on each backend.
 * The card reads what the toolchain service holds and probes nothing.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import type { ToolkitView } from '@cinlan/clh-cinlan-security-admin/types'
import { Button } from '@cinlan/clh-client-ui-primitives/client'
import { Card } from './Card.tsx'
import { useRead } from './useRead.ts'
import type { ToolkitCardProps } from './slots.ts'
import type { CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** What one probe learned about one tool. */
type ToolState = NonNullable<ToolkitView['toolchain']>['tools'][number]['state']

/** The dictionary key of one tool state. */
const STATE_KEY: Record<ToolState, CinlanSecurityAdminKey> = {
  'present': 'toolkit.state.present',
  'missing': 'toolkit.state.missing',
  'unknown': 'toolkit.state.unknown',
}

/**
 * Render the toolkit card.
 * @param props - the toolchain read and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function ToolkitCard({ describeToolkit, t }: ToolkitCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const state = useRead(describeToolkit, refreshToken)
  const views = state.value ?? []

  return (
    <Card
      title={t('toolkit.title')}
      hint={t('toolkit.hint')}
      actions={(
        <Button size="sm" variant="ghost" disabled={state.phase === 'loading'} onClick={() => { setRefreshToken(token => token + 1) }}>
          {t('card.refresh')}
        </Button>
      )}
    >
      {state.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: state.error ?? '' })}</p>}
      {state.phase !== 'error' && views.length === 0 && (
        <p className={css.empty}>{state.phase === 'loading' ? t('card.loading') : t('toolkit.empty')}</p>
      )}
      {views.length > 0 && (
        <ul className={css.list} aria-label={t('toolkit.aria')}>
          {views.map(view => (
            <li key={view.backendId} className={css.item}>
              <div className={css.itemText}>
                <span className={css.itemTitle}>{view.backendId}</span>
                {view.toolchain === null && <span className={css.meta}>{t('toolkit.unprobed')}</span>}
                {view.toolchain !== null && (
                  <>
                    <span className={css.meta}>
                      {t('toolkit.tools', {
                        present: view.toolchain.tools.filter(tool => tool.state === 'present').length,
                        total: view.toolchain.tools.length,
                      })}
                    </span>
                    {view.toolchain.failure !== undefined && (
                      <span className={css.error}>{t('toolkit.failure', { failure: view.toolchain.failure })}</span>
                    )}
                    {view.toolchain.tools.map(tool => (
                      <span key={tool.name} className={css.meta}>
                        {tool.name}: {t(STATE_KEY[tool.state])}{tool.version === undefined ? '' : ` · ${tool.version}`}
                      </span>
                    ))}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
