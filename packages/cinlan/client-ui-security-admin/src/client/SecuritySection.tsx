/**
 * The Session panel's security-research section: the preset the live Session
 * runs, how many of its direct subagents are active, and the alert that the
 * Session was created under or once selected the security-research preset and
 * no longer runs it.
 *
 * The current preset comes from the live projection, never from the stored
 * log. The stored log is read once per Session id, only to learn whether the
 * Session was created under or ever selected the security-research preset; a
 * read that fails proves nothing and leaves the section silent.
 */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
import { SECURITY_PRESET, type SecuritySectionInjected } from './definition.ts'
import type { NS } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** Full props of the security-research section. */
export type SecuritySectionProps =
  PropsRuntime<'conversation.session.panel.section'>
  & InjectFace<SecuritySectionInjected>
  & PropsLocale<typeof NS>

/** What one stored-log read answered for one Session. */
interface StoredPreset {
  /** The Session the read belongs to. */
  readonly sessionId: string
  /** Whether the stored log records a selection of the security-research preset. */
  readonly everSecurity: boolean
}

/**
 * Render the security-research section.
 * @param props - the Session hooks, the stored-log read, the session action, and the namespace-bound `t` seat.
 * @returns the section body.
 */
export function SecuritySection({
  sessionId, useProjection, useSessions, describeSessionPreset, startSecuritySession, t,
}: SecuritySectionProps): ReactNode {
  const preset = useProjection('agentPreset')
  const catalog = useProjection('subagentCatalog')
  const byId = useSessions(state => state.byId)
  const [stored, setStored] = useState<StoredPreset | undefined>(undefined)

  // One read per Session id: the stored log answers whether this Session was created under or selected the preset.
  useEffect(() => {
    let cancelled = false
    describeSessionPreset(sessionId).then(
      (view) => {
        if (!cancelled) {
          // A session created under the security-research preset never records a selection of it.
          const everSecurity = view.header === SECURITY_PRESET
            || view.selections.some(selection => selection.preset === SECURITY_PRESET)
          setStored({ sessionId, everSecurity })
        }
      },
      () => {
        if (!cancelled) setStored({ sessionId, everSecurity: false })
      },
    )
    return () => { cancelled = true }
  }, [sessionId, describeSessionPreset])

  const everSecurity = stored?.sessionId === sessionId ? stored.everSecurity : false
  const active = catalog?.filter(entry => byId[entry.id]?.running === true).length ?? 0
  // An absent projection proves nothing, so the alert waits for the live preset.
  const fellBack = everSecurity && preset !== undefined && preset !== SECURITY_PRESET
  return (
    <div className={css.section}>
      <p className={css.meta}>{preset === undefined || preset === null ? t('section.preset.none') : t('section.preset', { preset })}</p>
      <p className={css.meta}>{t('section.subagents', { active, total: catalog?.length ?? 0 })}</p>
      {fellBack && (
        <div className={css.alert} role="alert">
          <p className={css.alertText}>{t('section.alert')}</p>
          <div className={css.actions}>
            <Button size="sm" variant="outline" onClick={() => { startSecuritySession(t('section.alert.prompt')) }}>
              {t('section.alert.action')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
