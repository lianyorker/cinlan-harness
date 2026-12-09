/**
 * The composition view of the Orchestration page: the declared composition of
 * the six security-research presets, each one a section of its own that shows
 * the preset's localized name, its localized description, and, while that
 * section is expanded, its declared child plugin list as plain text. The view
 * writes nothing and carries one control per section: the toggle that expands
 * or collapses it.
 *
 * Every section starts collapsed and keeps its own expansion state, so the
 * page opens as six named sections and no composition text. A section's read
 * status shows in its head whether it is collapsed or expanded, so a pending
 * or failed read is never hidden behind the toggle.
 *
 * It reads the roster the preset registry publishes for the declared copy and
 * one composition per preset. A composition read that fails shows its reason in
 * that preset's own section, so one unreadable preset never hides the other
 * five.
 */

import { useCallback, useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { AgentPresetDocument, AgentPresetRoster, AgentPresetRow } from '@cinlan/clh-agent-preset-registry/types'
import { Button, IconChevronDownOutlineRegular, IconChevronUpOutlineRegular } from '@cinlan/clh-client-ui-primitives/client'
import { SECURITY_PRESET_IDS } from './definition.ts'
import { useRead } from './useRead.ts'
import type { OrchestrationPanelProps } from './slots.ts'
import css from './SecurityAdmin.module.css'

/** One preset's section: the roster row that carries its declared copy and its own composition read. */
function PresetComposition({ id, row, readPreset, resolveText, t }: {
  readonly id: string
  readonly row: AgentPresetRow | undefined
  readonly readPreset: NonNullable<OrchestrationPanelProps['readPreset']>
  readonly resolveText: OrchestrationPanelProps['resolveText']
  readonly t: OrchestrationPanelProps['t']
}): ReactNode {
  const load = useCallback(async (): Promise<AgentPresetDocument> => await readPreset(id), [readPreset, id])
  const state = useRead(load, 0)
  // Each section owns its expansion, and a remount answers the default again: nothing remembers a past page visit.
  const [expanded, setExpanded] = useState(false)
  const generated = useId()
  const bodyId = `orchestration-${id}-${generated}`
  // The roster answers first, so the declared copy shows while the composition is still being read.
  const name = row?.name ?? state.value?.name
  const description = row?.description ?? state.value?.description

  return (
    <section className={css.card}>
      <div className={css.cardHead}>
        <div className={css.itemText}>
          <h4 className={css.cardTitle}>{name === undefined ? id : resolveText(name)}</h4>
          {description !== undefined && <p className={css.meta}>{resolveText(description)}</p>}
          {state.phase === 'loading' && <p className={css.status}>{t('card.loading')}</p>}
          {state.phase === 'error' && (
            <p className={css.error} role="alert">{t('orchestration.readFailed', { message: state.error ?? '' })}</p>
          )}
        </div>
        <div className={css.cardActions}>
          <Button
            size="sm"
            variant="ghost"
            icon={expanded ? <IconChevronUpOutlineRegular /> : <IconChevronDownOutlineRegular />}
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={() => { setExpanded(open => !open) }}
          >
            {t(expanded ? 'orchestration.collapse' : 'orchestration.expand')}
          </Button>
        </div>
      </div>
      {/* The composition text exists only while the section is expanded; the container stays so the toggle's reference resolves. */}
      <div id={bodyId} className={css.body} hidden={!expanded}>
        {expanded && state.value !== undefined && <pre className={css.pre}>{state.value.content}</pre>}
      </div>
    </section>
  )
}

/**
 * Render the composition view.
 * @param props - the roster and composition reads, the locale resolver, and the namespace-bound `t` seat.
 * @returns the six preset sections.
 */
export function OrchestrationPanel({ listPresets, readPreset, resolveText, t }: OrchestrationPanelProps): ReactNode {
  const load = useCallback(async (): Promise<AgentPresetRoster | undefined> =>
    listPresets === undefined ? undefined : await listPresets(), [listPresets])
  const roster = useRead(load, 0)
  const rows = roster.value?.presets ?? []

  if (listPresets === undefined || readPreset === undefined) {
    return (
      <section className={css.card}>
        <p className={css.denied}>{t('orchestration.unavailable')}</p>
      </section>
    )
  }

  // No refresh control: a composition is the deployment's declaration, and changing `cordis.yml` takes a Host
  // restart, so a re-read on demand answers the same text the page already shows.
  return (
    <div className={css.sections}>
      {roster.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: roster.error ?? '' })}</p>}
      {SECURITY_PRESET_IDS.map(id => (
        <PresetComposition key={id} id={id} row={rows.find(row => row.id === id)} readPreset={readPreset} resolveText={resolveText} t={t} />
      ))}
    </div>
  )
}
