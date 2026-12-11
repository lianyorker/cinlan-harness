/**
 * The authorization-scope card: the grant records the store holds, every file
 * it skipped with its reason, and the only controls that write a grant. The
 * owning service validates a record; this card judges the fields the browser
 * can judge, shows the service's own reason when it refuses a record, and
 * passes every line it cannot read as a host through unchanged.
 *
 * A save replaces the whole record, so the dialog edits a draft over the
 * record it loaded: every field the form does not own rides along unchanged,
 * and the advanced fields the form shows read-only are never rewritten.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { BackendView, Grant } from '@cinlan/clh-cinlan-security-admin/types'
import { Button, Checkbox, Input, Modal, Pill } from '@cinlan/clh-client-ui-primitives/client'
// Type-only: the global `useRemoteAccess` seat this card gates its writes with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Card } from './Card.tsx'
import { messageOf, useRead } from './useRead.ts'
import {
  localInstant, readTargetLines, thirtyDayWindow, validateDraft, windowOf,
  type DraftField, type IgnoredPart,
} from './grantForm.ts'
import type { GrantsCardProps } from './slots.ts'
import type { CinlanSecurityAdminKey } from './locales.ts'
import css from './SecurityAdmin.module.css'

/** Where a grant's targets live. */
type Scope = Grant['scope']

/** One action class a grant authorizes. */
type Action = Grant['actions'][number]

/** Every scope the record type allows, in display order. */
const SCOPES: readonly Scope[] = ['external', 'lab', 'self-owned', 'loopback']

/** Every action class the record type allows, in display order. */
const ACTIONS: readonly Action[] = ['recon', 'scan', 'exploit', 'lateral']

/** The dictionary key of one scope's label. */
const SCOPE_KEY: Record<Scope, CinlanSecurityAdminKey> = {
  'external': 'grants.scope.external',
  'lab': 'grants.scope.lab',
  'self-owned': 'grants.scope.self-owned',
  'loopback': 'grants.scope.loopback',
}

/** The dictionary key of one action class's label. */
const ACTION_KEY: Record<Action, CinlanSecurityAdminKey> = {
  'recon': 'grants.action.recon',
  'scan': 'grants.action.scan',
  'exploit': 'grants.action.exploit',
  'lateral': 'grants.action.lateral',
}

/** The dictionary key of one part a targets line dropped on its way to a host. */
const IGNORED_KEY: Record<IgnoredPart, CinlanSecurityAdminKey> = {
  'scheme': 'grants.form.targets.ignored.scheme',
  'userinfo': 'grants.form.targets.ignored.userinfo',
  'port': 'grants.form.targets.ignored.port',
  'path': 'grants.form.targets.ignored.path',
  'brackets': 'grants.form.targets.ignored.brackets',
}

// The dialog caps its height and scrolls its own body, so its footer stays in view; a CSS-module lookup may be
// absent, and the Modal props take a string.
const DIALOG_CLASS = css.grantDialog ?? ''
const DIALOG_CONTENT_CLASS = css.grantDialogContent ?? ''

/** One record the dialog is editing. */
interface Draft {
  readonly id: string
  readonly name: string
  readonly scope: Scope
  readonly targets: string
  readonly actions: readonly Action[]
  readonly backends: readonly string[]
  readonly from: string
  readonly to: string
}

/** The draft of a record that does not exist yet. */
const EMPTY_DRAFT: Draft = { id: '', name: '', scope: 'lab', targets: '', actions: [], backends: [], from: '', to: '' }

/** The draft of an existing record, with its window written for a datetime field; a record without a window leaves both empty. */
function draftOf(grant: Grant): Draft {
  return {
    id: grant.id,
    name: grant.name,
    scope: grant.scope,
    targets: grant.targets.join('\n'),
    actions: grant.actions,
    backends: grant.backends ?? [],
    from: grant.window === undefined ? '' : localInstant(grant.window.from),
    to: grant.window === undefined ? '' : localInstant(grant.window.to),
  }
}

/** The fields a record carries that this form never rewrites, without the window the form owns. */
function carriedFields(grant: Grant | undefined): Omit<Grant, 'window'> {
  if (grant === undefined) return { id: '', name: '', scope: 'lab', targets: [], actions: [] }
  const { window: _window, ...rest } = grant
  return rest
}

/** The fields a record carries that this form never rewrites, as the text the dialog shows. */
function advancedOf(grant: Grant | undefined): string | undefined {
  if (grant === undefined) return undefined
  const advanced = {
    ...grant.proxyEntries === undefined ? {} : { proxyEntries: grant.proxyEntries },
    ...grant.egressPolicy === undefined ? {} : { egressPolicy: grant.egressPolicy },
    ...grant.evidencePolicy === undefined ? {} : { evidencePolicy: grant.evidencePolicy },
  }
  return Object.keys(advanced).length === 0 ? undefined : JSON.stringify(advanced, null, 2)
}

/**
 * Render one field's own problem under the control it names.
 * @param props.id - the id the control's `aria-describedby` points at.
 * @param props.problem - the dictionary key of the sentence, or undefined while the field is in order.
 * @param props.t - the namespace-bound translate seat.
 * @returns the sentence, or nothing.
 */
function FieldError({ id, problem, t }: {
  readonly id: string
  readonly problem: CinlanSecurityAdminKey | undefined
  readonly t: GrantsCardProps['t']
}): ReactNode {
  if (problem === undefined) return null
  return <p className={css.fieldError} id={id}>{t(problem)}</p>
}

/**
 * Render the authorization-scope card.
 * @param props - the grant reads and writes, the backend read, the access seat, the bound request hook, and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function GrantsCard({
  listGrants, listBackends, saveGrant, removeGrant, useRemoteAccess, useGrantDialogRequest, t,
}: GrantsCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const [draft, setDraft] = useState<Draft | undefined>(undefined)
  // The record the open dialog edits; a save merges the draft's fields over it, so no stored field is dropped.
  const [loaded, setLoaded] = useState<Grant | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState<string | undefined>(undefined)
  const [writeError, setWriteError] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  // The fields show their own problems from the first save attempt on.
  const [judged, setJudged] = useState(false)
  const [busy, setBusy] = useState(false)
  const canSave = useRemoteAccess('securityAdmin/saveGrant')
  const canRemove = useRemoteAccess('securityAdmin/removeGrant')
  const canListBackends = useRemoteAccess('securityAdmin/listBackends')
  const listing = useRead(listGrants, refreshToken)
  const grants = listing.value?.grants ?? []
  const skipped = listing.value?.skipped ?? []
  // Under open authorization a record marks a scope and stops nothing; an unreadable answer keeps the strict wording.
  const openAuthorization = listing.value?.authorization === 'open'
  const loadBackends = useCallback(
    async (): Promise<readonly BackendView[]> => canListBackends ? listBackends() : [],
    [canListBackends, listBackends],
  )
  const backendsState = useRead(loadBackends, refreshToken)
  const declared = backendsState.value ?? []
  // A record may name a backend the deployment no longer declares; the form keeps it selectable so a save cannot drop it.
  const backendChoices = [...new Set([...declared.map(backend => backend.id), ...draft?.backends ?? []])]

  const open = useCallback((record: Grant | undefined): void => {
    setFormError(undefined)
    setJudged(false)
    setEditing(true)
    setLoaded(record)
    setDraft(record === undefined ? EMPTY_DRAFT : draftOf(record))
  }, [])

  const close = useCallback((): void => {
    setEditing(false)
    setDraft(undefined)
    setLoaded(undefined)
  }, [])

  // The checkup card raises a request through the owner's source; a sequence this card has not seen opens a new record.
  const requested = useGrantDialogRequest(request => request.sequence)
  const handledRequest = useRef(requested)
  useEffect(() => {
    if (requested === handledRequest.current) return
    handledRequest.current = requested
    open(undefined)
  }, [open, requested])

  const problems = useMemo(() => draft === undefined ? [] : validateDraft(draft), [draft])
  const lines = useMemo(() => draft === undefined ? [] : readTargetLines(draft.targets), [draft])
  const problemOf = (field: DraftField): CinlanSecurityAdminKey | undefined =>
    judged ? problems.find(problem => problem.field === field)?.key : undefined

  const save = useCallback((): void => {
    if (draft === undefined) return
    if (validateDraft(draft).length > 0) {
      setJudged(true)
      setFormError(t('grants.form.invalid'))
      return
    }
    setBusy(true)
    setFormError(undefined)
    const window = windowOf(draft.from, draft.to)
    // Every field the form does not own — the advanced fields above all — rides along from the record the dialog loaded.
    const record: Grant = {
      ...carriedFields(loaded),
      id: draft.id.trim(),
      name: draft.name.trim(),
      scope: draft.scope,
      targets: readTargetLines(draft.targets).map(line => line.entry),
      actions: draft.actions,
      // An empty selection names no backend: under strict authorization the execution tool refuses every call under the record.
      backends: draft.backends,
      ...window === undefined ? {} : { window },
    }
    void saveGrant(record).then(
      () => {
        setBusy(false)
        close()
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        setBusy(false)
        setFormError(t('grants.saveFailed', { message: messageOf(error) }))
      },
    )
  }, [close, draft, loaded, saveGrant, t])

  const remove = useCallback((id: string): void => {
    setBusy(true)
    setWriteError(undefined)
    void removeGrant(id).then(
      () => {
        setBusy(false)
        setDeleting(undefined)
        setRefreshToken(token => token + 1)
      },
      (error: unknown) => {
        setBusy(false)
        setDeleting(undefined)
        setWriteError(t('grants.deleteFailed', { message: messageOf(error) }))
      },
    )
  }, [removeGrant, t])

  const patch = (next: Partial<Draft>): void => {
    // A refused save's reason belongs to the fields as they were; editing a field takes it away.
    setFormError(undefined)
    setDraft(current => current === undefined ? current : { ...current, ...next })
  }

  const toggleAction = (action: Action, next: boolean): void => {
    patch({ actions: next ? [...draft?.actions ?? [], action] : (draft?.actions ?? []).filter(entry => entry !== action) })
  }

  const toggleBackend = (id: string, next: boolean): void => {
    patch({ backends: next ? [...draft?.backends ?? [], id] : (draft?.backends ?? []).filter(entry => entry !== id) })
  }

  const advanced = advancedOf(loaded)
  const longLived = draft !== undefined && draft.from.trim() === '' && draft.to.trim() === ''

  return (
    <Card
      title={t(openAuthorization ? 'grants.title.optional' : 'grants.title')}
      hint={t(openAuthorization ? 'grants.hint.open' : 'grants.hint')}
      actions={(
        <Button size="sm" variant="ghost" disabled={listing.phase === 'loading'} onClick={() => { setRefreshToken(token => token + 1) }}>
          {t('card.refresh')}
        </Button>
      )}
    >
      {listing.phase === 'error' && <p className={css.error} role="alert">{t('card.error', { message: listing.error ?? '' })}</p>}
      {listing.phase !== 'error' && grants.length === 0 && (
        <p className={css.empty}>{listing.phase === 'loading' ? t('card.loading') : t('grants.empty')}</p>
      )}
      {grants.length > 0 && (
        <ul className={css.list} aria-label={t('grants.aria')}>
          {grants.map(grant => (
            <li key={grant.id} className={css.item}>
              <div className={css.itemText}>
                <span className={css.itemTitle}>{grant.name} ({grant.id})</span>
                <span className={css.meta}>{t(SCOPE_KEY[grant.scope])}</span>
                <span className={css.meta}>{t('grants.row.targets', { targets: grant.targets.join(', ') })}</span>
                <span className={css.meta}>{t('grants.row.actions', { actions: grant.actions.map(action => t(ACTION_KEY[action])).join(', ') })}</span>
                <span className={css.meta}>
                  {grant.backends === undefined || grant.backends.length === 0
                    ? t(openAuthorization ? 'grants.row.backends.none.open' : 'grants.row.backends.none')
                    : t('grants.row.backends', { backends: grant.backends.join(', ') })}
                </span>
                <span className={css.meta}>
                  {grant.window === undefined
                    ? t('grants.row.window.none')
                    : t('grants.row.window', { from: grant.window.from, to: grant.window.to })}
                </span>
              </div>
              <div className={css.rowActions}>
                {canSave && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { open(grant) }}>
                    {t('grants.edit')}
                  </Button>
                )}
                {canRemove && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => { setWriteError(undefined); setDeleting(grant.id) }}>
                    {t('grants.delete')}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {skipped.length > 0 && (
        <div>
          <p className={css.meta}>{t('grants.skipped', { count: skipped.length })}</p>
          <ul className={css.list}>
            {skipped.map(skip => (
              <li key={skip.file} className={css.meta}>{skip.file}: {skip.reason}</li>
            ))}
          </ul>
        </div>
      )}
      {!canSave && !canRemove && <p className={css.denied}>{t('grants.writeDenied')}</p>}
      {writeError !== undefined && <p className={css.error} role="alert">{writeError}</p>}
      {canSave && (
        <div className={css.actions}>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { open(undefined) }}>
            {t('grants.new')}
          </Button>
        </div>
      )}
      <Modal
        open={editing && draft !== undefined}
        onClose={close}
        title={loaded === undefined ? t('grants.form.new') : t('grants.form.edit')}
        closeLabel={t('card.close')}
        className={DIALOG_CLASS}
        contentClassName={DIALOG_CONTENT_CLASS}
        footer={(
          <div className={css.modalFooter}>
            {formError !== undefined && <p className={css.error} role="alert">{formError}</p>}
            <div className={css.modalActions}>
              <Button size="sm" variant="ghost" onClick={close}>{t('grants.cancel')}</Button>
              <Button size="sm" variant="primary" disabled={busy} onClick={save}>{busy ? t('grants.form.saving') : t('grants.form.save')}</Button>
            </div>
          </div>
        )}
      >
        {draft !== undefined && (
          <div className={css.fields}>
            <div className={css.field}>
              <label className={css.label} htmlFor="security-grant-id">{t('grants.form.id')}</label>
              <Input id="security-grant-id" value={draft.id} readOnly={draft.id !== '' && grants.some(grant => grant.id === draft.id)}
                aria-invalid={problemOf('id') !== undefined}
                aria-describedby={problemOf('id') === undefined ? undefined : 'security-grant-id-error'}
                onChange={(event) => { patch({ id: event.target.value }) }} />
              <p className={css.hint}>{t('grants.form.id.hint')}</p>
              <FieldError id="security-grant-id-error" problem={problemOf('id')} t={t} />
            </div>
            <div className={css.field}>
              <label className={css.label} htmlFor="security-grant-name">{t('grants.form.name')}</label>
              <Input id="security-grant-name" value={draft.name}
                aria-invalid={problemOf('name') !== undefined}
                aria-describedby={problemOf('name') === undefined ? undefined : 'security-grant-name-error'}
                onChange={(event) => { patch({ name: event.target.value }) }} />
              <FieldError id="security-grant-name-error" problem={problemOf('name')} t={t} />
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.scope')}</span>
              <div className={css.checkboxes}>
                {SCOPES.map(scope => (
                  <Checkbox
                    key={scope}
                    checked={draft.scope === scope}
                    label={t(SCOPE_KEY[scope])}
                    onChange={() => { patch({ scope }) }}
                  />
                ))}
              </div>
            </div>
            <div className={css.field}>
              <label className={css.label} htmlFor="security-grant-targets">{t('grants.form.targets')}</label>
              <textarea
                id="security-grant-targets"
                className={css.textarea}
                rows={4}
                value={draft.targets}
                placeholder={t('grants.form.targets.placeholder')}
                aria-invalid={problemOf('targets') !== undefined}
                aria-describedby={problemOf('targets') === undefined ? undefined : 'security-grant-targets-error'}
                onChange={(event) => { patch({ targets: event.target.value }) }}
              />
              <FieldError id="security-grant-targets-error" problem={problemOf('targets')} t={t} />
              {lines.length > 0 && (
                <ul className={css.echo}>
                  {lines.map((line, index) => line.host
                    ? line.ignored.length === 0
                      ? null
                      : (
                        <li key={[index, line.raw].join(':')} className={css.meta}>
                          {t('grants.form.targets.normalized', {
                            host: line.entry,
                            ignored: line.ignored.map(part => t(IGNORED_KEY[part])).join(t('grants.form.targets.ignored.join')),
                          })}
                        </li>
                      )
                    : (
                      <li key={[index, line.raw].join(':')} className={css.next}>
                        {t('grants.form.targets.unrecognized', { line: line.raw })}
                      </li>
                    ))}
                </ul>
              )}
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.actions')}</span>
              <div className={css.checkboxes}>
                {ACTIONS.map(action => (
                  <Checkbox
                    key={action}
                    checked={draft.actions.includes(action)}
                    label={t(ACTION_KEY[action])}
                    onChange={(next) => { toggleAction(action, next) }}
                  />
                ))}
              </div>
              <FieldError id="security-grant-actions-error" problem={problemOf('actions')} t={t} />
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.backends')}</span>
              <p className={css.hint}>{t(openAuthorization ? 'grants.form.backendsHint.open' : 'grants.form.backendsHint')}</p>
              {!canListBackends && <p className={css.denied}>{t('grants.form.backendsDenied')}</p>}
              {canListBackends && backendsState.phase === 'error' && (
                <p className={css.error} role="alert">{t('card.error', { message: backendsState.error ?? '' })}</p>
              )}
              {canListBackends && backendsState.phase !== 'error' && backendChoices.length === 0 && (
                <p className={css.meta}>{t('grants.form.backendsNone')}</p>
              )}
              {canListBackends && backendsState.phase !== 'error' && backendChoices.length > 0 && (
                <div className={css.checkboxes}>
                  {backendChoices.map(id => (
                    <Checkbox
                      key={id}
                      checked={draft.backends.includes(id)}
                      label={id}
                      onChange={(next) => { toggleBackend(id, next) }}
                    />
                  ))}
                </div>
              )}
            </div>
            <div className={css.field}>
              <div className={css.fieldRow}>
                <div className={css.field}>
                  <label className={css.label} htmlFor="security-grant-from">{t('grants.form.from')}</label>
                  <Input id="security-grant-from" value={draft.from} onChange={(event) => { patch({ from: event.target.value }) }} />
                </div>
                <div className={css.field}>
                  <label className={css.label} htmlFor="security-grant-to">{t('grants.form.to')}</label>
                  <Input id="security-grant-to" value={draft.to} onChange={(event) => { patch({ to: event.target.value }) }} />
                </div>
              </div>
              {longLived && (
                <div className={css.windowNote}>
                  <Pill>{t('grants.form.window.longLived')}</Pill>
                  <span className={css.next}>{t('grants.form.window.longLivedWarning')}</span>
                  <Button size="sm" variant="outline" onClick={() => { patch(thirtyDayWindow(new Date())) }}>
                    {t('grants.form.window.fill30')}
                  </Button>
                </div>
              )}
              <FieldError id="security-grant-window-error" problem={problemOf('window')} t={t} />
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.advanced')}</span>
              <p className={css.hint}>{t('grants.form.advancedNote')}</p>
              {advanced === undefined
                ? <p className={css.meta}>{t('grants.form.advancedNone')}</p>
                : <pre className={css.pre}>{advanced}</pre>}
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={deleting !== undefined}
        onClose={() => { setDeleting(undefined) }}
        title={t('grants.delete.title')}
        closeLabel={t('card.close')}
        tone="warning"
        footer={(
          <>
            <Button size="sm" variant="ghost" onClick={() => { setDeleting(undefined) }}>{t('grants.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => { if (deleting !== undefined) remove(deleting) }}>
              {t('grants.delete.ok')}
            </Button>
          </>
        )}
      >
        <p className={css.meta}>{t('grants.delete.confirm', { id: deleting ?? '' })}</p>
      </Modal>
    </Card>
  )
}
