/**
 * The score card: the score points this deployment runs with, each of which
 * can be renamed, capped, or disabled, and the operator's human score of one
 * engagement. A score point is saved the moment the operator acts on it: the
 * switch saves on click, and the name and cap fields save on blur or Enter.
 * The owning service validates every write; this card only checks that a
 * field carries a value and shows the service's own reason otherwise.
 */

import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { HumanScoreView, ScoreRule } from '@cinlan/clh-cinlan-security-admin/types'
import { Button, Input, Menu, Switch } from '@cinlan/clh-client-ui-primitives/client'
// Type-only: the global `useRemoteAccess` seat this card gates its writes with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Card } from './Card.tsx'
import { messageOf, useRead } from './useRead.ts'
import type { ScoreCardProps } from './slots.ts'
import type { CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** The five stage scores a human score records, in order. */
const STAGES = ['r', 's', 'e', 'p', 'o'] as const

/** One stage of the human score. */
type Stage = typeof STAGES[number]

/** The dictionary key of one stage's label. */
const STAGE_KEY: Record<Stage, CinlanSecurityAdminKey> = {
  'r': 'score.human.stage.r',
  's': 'score.human.stage.s',
  'e': 'score.human.stage.e',
  'p': 'score.human.stage.p',
  'o': 'score.human.stage.o',
}

/** The grade one human score earns. */
type Grade = HumanScoreView['grade']

/** The dictionary key of one grade's label. */
const GRADE_KEY: Record<Grade, CinlanSecurityAdminKey> = {
  'fail': 'score.grade.fail',
  'usable': 'score.grade.usable',
  'pass': 'score.grade.pass',
}

/** The edits of one score point the operator has not saved yet. */
interface PointDraft {
  readonly name: string
  readonly cap: string
  readonly enabled: boolean
}

/** The human-score form as the operator holds it. */
interface HumanDraft {
  readonly stages: Record<Stage, string>
  readonly opsec: string
  readonly notes: string
}

/** The human-score form of an engagement that has no score yet. */
const EMPTY_HUMAN: HumanDraft = {
  stages: { r: '', s: '', e: '', p: '', o: '' },
  opsec: '',
  notes: '',
}

/** The form of an existing human score, so the operator edits what is stored. */
function humanOf(score: HumanScoreView | null): HumanDraft {
  if (score === null) return EMPTY_HUMAN
  return {
    stages: { r: String(score.r), s: String(score.s), e: String(score.e), p: String(score.p), o: String(score.o) },
    opsec: score.opsec.map(deduction => deduction.code).join(','),
    notes: score.notes ?? '',
  }
}

/** The number a stage field holds, or NaN when the field is not a number. */
function numberOf(value: string): number {
  return value.trim() === '' ? Number.NaN : Number(value)
}

/** Whether two drafts of one score point carry the same edits. */
function sameDraft(left: PointDraft, right: PointDraft): boolean {
  return left.name === right.name && left.cap === right.cap && left.enabled === right.enabled
}

/**
 * Render the score card.
 * @param props - the score reads and writes, the access seat, and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function ScoreCard({
  listScorePoints, saveScorePoint, getHumanScore, recordHumanScore, listEngagements, useRemoteAccess, t,
}: ScoreCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const [drafts, setDrafts] = useState<Readonly<Record<string, PointDraft>>>({})
  const [saving, setSaving] = useState<readonly string[]>([])
  const [saved, setSaved] = useState<readonly string[]>([])
  const [pointError, setPointError] = useState<string | undefined>(undefined)
  const [engagementId, setEngagementId] = useState<string | undefined>(undefined)
  const [menuOpen, setMenuOpen] = useState(false)
  const [edits, setEdits] = useState<HumanDraft | undefined>(undefined)
  const [humanToken, setHumanToken] = useState(0)
  const [recording, setRecording] = useState(false)
  const [humanError, setHumanError] = useState<string | undefined>(undefined)
  // A gesture that lands before the row's saving state has rendered still sees the in-flight write here.
  const inFlight = useRef(new Set<string>())
  // What the last accepted write of a row carried, so a blur that follows a finished Enter save writes nothing.
  const accepted = useRef(new Map<string, PointDraft>())
  const canSavePoint = useRemoteAccess('securityAdmin/saveScorePoint')
  const canReadHuman = useRemoteAccess('securityAdmin/getHumanScore')
  const canRecordHuman = useRemoteAccess('securityAdmin/recordHumanScore')

  const points = useRead(listScorePoints, refreshToken)
  const rules = points.value ?? []
  const engagements = useRead(
    useCallback(async () => listEngagements === undefined ? [] : await listEngagements(), [listEngagements]),
    refreshToken,
  )
  const readStored = useCallback(async () => {
    if (engagementId === undefined || !canReadHuman) return null
    return await getHumanScore(engagementId)
  }, [engagementId, canReadHuman, getHumanScore])
  const stored = useRead(readStored, humanToken)

  /**
   * Save one score point at once. A second gesture on a row whose write is
   * still in flight is dropped rather than queued, and a refused write puts
   * the edited field back to what the ledger holds.
   */
  const commit = (rule: ScoreRule, next: PointDraft, revert: Partial<PointDraft>): void => {
    if (inFlight.current.has(rule.ruleCode)) return
    const last = accepted.current.get(rule.ruleCode)
    if (last !== undefined && sameDraft(last, next)) return
    const cap = numberOf(next.cap)
    if (next.name.trim() === '' || Number.isNaN(cap)) {
      setPointError(t('score.saveFailed', { message: t('score.required') }))
      return
    }
    inFlight.current.add(rule.ruleCode)
    setSaving(current => [...current, rule.ruleCode])
    setSaved(current => current.filter(code => code !== rule.ruleCode))
    setPointError(undefined)
    void saveScorePoint({ ruleCode: rule.ruleCode, name: next.name.trim(), cap, enabled: next.enabled }).then(
      () => {
        inFlight.current.delete(rule.ruleCode)
        accepted.current.set(rule.ruleCode, next)
        setSaving(current => current.filter(code => code !== rule.ruleCode))
        setSaved(current => [...current, rule.ruleCode])
        setDrafts(current => Object.fromEntries(
          Object.entries(current).filter(([code]) => code !== rule.ruleCode),
        ))
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        inFlight.current.delete(rule.ruleCode)
        setSaving(current => current.filter(code => code !== rule.ruleCode))
        setDrafts((current) => {
          const draft = current[rule.ruleCode]
          return draft === undefined ? current : { ...current, [rule.ruleCode]: { ...draft, ...revert } }
        })
        setPointError(t('score.saveFailed', { message: messageOf(error) }))
      },
    )
  }

  const record = (): void => {
    if (engagementId === undefined) return
    const stages = STAGES.map(stage => numberOf(human.stages[stage]))
    if (stages.some(Number.isNaN)) {
      setHumanError(t('score.human.recordFailed', { message: t('score.human.required') }))
      return
    }
    setRecording(true)
    setHumanError(undefined)
    void recordHumanScore(engagementId, {
      r: stages[0] ?? 0,
      s: stages[1] ?? 0,
      e: stages[2] ?? 0,
      p: stages[3] ?? 0,
      o: stages[4] ?? 0,
      opsecDeductions: human.opsec.split(',').map(code => code.trim()).filter(code => code !== ''),
      ...human.notes.trim() === '' ? {} : { notes: human.notes.trim() },
    }).then(
      () => {
        setRecording(false)
        setEdits(undefined)
        setHumanToken(token => token + 1)
      },
      (error: unknown) => {
        setRecording(false)
        setHumanError(t('score.human.recordFailed', { message: messageOf(error) }))
      },
    )
  }

  const selected = engagements.value?.find(engagement => engagement.id === engagementId)
  const score = stored.value ?? null
  // The form shows what the ledger holds until the operator edits it; a recorded score replaces the edits.
  const human = edits ?? humanOf(score)
  return (
    <Card
      title={t('score.title')}
      hint={t('score.hint')}
      actions={(
        <Button size="sm" variant="ghost" disabled={points.phase === 'loading'} onClick={() => { setRefreshToken(token => token + 1) }}>
          {t('card.refresh')}
        </Button>
      )}
    >
      {points.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: points.error ?? '' })}</p>}
      {points.phase !== 'error' && rules.length === 0 && (
        <p className={css.empty}>{points.phase === 'loading' ? t('card.loading') : t('score.empty')}</p>
      )}
      {rules.length > 0 && (
        <ul className={css.list} aria-label={t('score.aria')}>
          {rules.map((rule) => {
            const draft = drafts[rule.ruleCode] ?? { name: rule.name, cap: String(rule.cap), enabled: rule.enabled }
            const busy = saving.includes(rule.ruleCode)
            const edit = (next: Partial<PointDraft>): void => {
              setDrafts(current => ({ ...current, [rule.ruleCode]: { ...draft, ...next } }))
            }
            const commitName = (value: string): void => {
              if (value === rule.name) return
              const next = { ...draft, name: value }
              setDrafts(current => ({ ...current, [rule.ruleCode]: next }))
              commit(rule, next, { name: rule.name })
            }
            const commitCap = (value: string): void => {
              if (value === String(rule.cap)) return
              const next = { ...draft, cap: value }
              setDrafts(current => ({ ...current, [rule.ruleCode]: next }))
              commit(rule, next, { cap: String(rule.cap) })
            }
            const toggle = (enabled: boolean): void => {
              const next = { ...draft, enabled }
              setDrafts(current => ({ ...current, [rule.ruleCode]: next }))
              commit(rule, next, { enabled: rule.enabled })
            }
            return (
              <li key={rule.ruleCode} className={css.item}>
                <div className={css.itemText}>
                  <span className={css.itemTitle}>
                    {rule.ruleCode}
                    {rule.builtin ? ` · ${t('score.builtin')}` : ''}
                    {rule.groupName === undefined ? '' : ` · ${rule.groupName}`}
                  </span>
                  <div className={css.fieldRow}>
                    <div className={css.field}>
                      <label className={css.label} htmlFor={`security-score-name-${rule.ruleCode}`}>{t('score.name')}</label>
                      <Input
                        id={`security-score-name-${rule.ruleCode}`}
                        value={draft.name}
                        disabled={!canSavePoint || busy}
                        onChange={(event) => { edit({ name: event.target.value }) }}
                        onBlur={(event) => { commitName(event.currentTarget.value) }}
                        onKeyDown={(event) => { if (event.key === 'Enter') commitName(event.currentTarget.value) }}
                      />
                    </div>
                    <div className={css.field}>
                      <label className={css.label} htmlFor={`security-score-cap-${rule.ruleCode}`}>{t('score.cap')}</label>
                      <Input
                        id={`security-score-cap-${rule.ruleCode}`}
                        value={draft.cap}
                        disabled={!canSavePoint || busy}
                        onChange={(event) => { edit({ cap: event.target.value }) }}
                        onBlur={(event) => { commitCap(event.currentTarget.value) }}
                        onKeyDown={(event) => { if (event.key === 'Enter') commitCap(event.currentTarget.value) }}
                      />
                    </div>
                  </div>
                </div>
                <div className={css.rowActions}>
                  <Switch
                    checked={draft.enabled}
                    disabled={!canSavePoint || busy}
                    label={`${rule.ruleCode} · ${t('score.enabled')}`}
                    onChange={toggle}
                  />
                  {(busy || saved.includes(rule.ruleCode)) && (
                    <span className={css.status} role="status">{busy ? t('score.saving') : t('score.saved')}</span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {!canSavePoint && <p className={css.denied}>{t('score.writeDenied')}</p>}
      {pointError !== undefined && <p className={css.error} role="alert">{pointError}</p>}
      <h5 className={css.subTitle}>{t('score.human.title')}</h5>
      <p className={css.hint}>{t('score.human.hint')}</p>
      {listEngagements === undefined && <p className={css.denied}>{t('score.human.unavailable')}</p>}
      {listEngagements !== undefined && !canReadHuman && !canRecordHuman && <p className={css.denied}>{t('score.human.denied')}</p>}
      {listEngagements !== undefined && (canReadHuman || canRecordHuman) && (
        <>
          {engagements.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: engagements.error ?? '' })}</p>}
          {engagements.phase !== 'error' && (engagements.value?.length ?? 0) === 0 && (
            <p className={css.empty}>{engagements.phase === 'loading' ? t('card.loading') : t('card.empty')}</p>
          )}
          {(engagements.value?.length ?? 0) > 0 && (
            <div className={css.actions}>
              <Menu
                open={menuOpen}
                anchor={(
                  <Button
                    variant="ghost"
                    size="sm"
                    className={css.picker}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => { setMenuOpen(open => !open) }}
                  >
                    {/* An engagement name has any length, so the label ellipsizes instead of wrapping out of the control. */}
                    <span className={css.pickerLabel}>
                      {selected === undefined ? t('score.human.select') : `${selected.name} (${selected.id})`}
                    </span>
                  </Button>
                )}
                items={(engagements.value ?? []).map(engagement => ({ id: engagement.id, label: `${engagement.name} (${engagement.id})` }))}
                selectedId={engagementId}
                onSelect={(id) => {
                  setEngagementId(id)
                  setMenuOpen(false)
                  setEdits(undefined)
                }}
                onClose={() => { setMenuOpen(false) }}
              />
            </div>
          )}
          {engagementId !== undefined && stored.phase === 'error' && (
            <p className={css.error} role="alert">{t('score.human.readFailed', { message: stored.error ?? '' })}</p>
          )}
          {engagementId !== undefined && stored.phase === 'ready' && score === null && <p className={css.empty}>{t('score.human.none')}</p>}
          {engagementId !== undefined && score !== null && (
            <p className={css.meta}>{t('score.human.current', { total: score.total, grade: t(GRADE_KEY[score.grade]) })}</p>
          )}
          {engagementId !== undefined && canRecordHuman && (
            <div className={css.fields}>
              <div className={css.fieldRow}>
                {STAGES.map(stage => (
                  <div key={stage} className={css.field}>
                    <label className={css.label} htmlFor={`security-human-${stage}`}>{t(STAGE_KEY[stage])}</label>
                    <Input
                      id={`security-human-${stage}`}
                      value={human.stages[stage]}
                      onChange={(event) => { setEdits({ ...human, stages: { ...human.stages, [stage]: event.target.value } }) }}
                    />
                  </div>
                ))}
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="security-human-opsec">{t('score.human.opsec')}</label>
                <Input id="security-human-opsec" value={human.opsec} onChange={(event) => { setEdits({ ...human, opsec: event.target.value }) }} />
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="security-human-notes">{t('score.human.notes')}</label>
                <textarea
                  id="security-human-notes"
                  className={css.textarea}
                  rows={3}
                  value={human.notes}
                  onChange={(event) => { setEdits({ ...human, notes: event.target.value }) }}
                />
              </div>
              <div className={css.actions}>
                <Button size="sm" variant="outline" disabled={recording} onClick={record}>
                  {recording ? t('score.human.recording') : t('score.human.record')}
                </Button>
              </div>
            </div>
          )}
          {humanError !== undefined && <p className={css.error} role="alert">{humanError}</p>}
        </>
      )}
    </Card>
  )
}
