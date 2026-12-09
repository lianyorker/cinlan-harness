/**
 * The authorization-scope card: the grant records the store holds, every file
 * it skipped with its reason, and the only controls that write a grant. The
 * owning service validates a record; this card only checks that every field
 * carries a value and shows the service's own reason when it refuses one.
 *
 * A save replaces the whole record, so the dialog edits a draft over the
 * record it loaded: every field the form does not own rides along unchanged,
 * and the advanced fields the form shows read-only are never rewritten.
 */

import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import type { BackendView, Grant } from '@cinlan/clh-cinlan-security-admin/types'
import { Button, Checkbox, Input, Modal } from '@cinlan/clh-client-ui-primitives/client'
// Type-only: the global `useRemoteAccess` seat this card gates its writes with.
import type {} from '@cinlan/clh-api-remote-access/client'
import { Card } from './Card.tsx'
import { messageOf, useRead } from './useRead.ts'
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

/** The draft of an existing record, with its window written for a datetime field. */
function draftOf(grant: Grant): Draft {
  return {
    id: grant.id,
    name: grant.name,
    scope: grant.scope,
    targets: grant.targets.join('\n'),
    actions: grant.actions,
    backends: grant.backends ?? [],
    from: localInstant(grant.window.from),
    to: localInstant(grant.window.to),
  }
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

/** One ISO instant as a datetime field's value, or the text itself when it is not an instant. */
function localInstant(instant: string): string {
  const at = new Date(instant)
  if (Number.isNaN(at.getTime())) return instant
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/** One datetime field's value as the ISO instant the record carries, or the text itself when it is not an instant. */
function isoInstant(value: string): string {
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? value : at.toISOString()
}

/**
 * Render the authorization-scope card.
 * @param props - the grant reads and writes, the backend read, the access seat, and the namespace-bound `t` seat.
 * @returns the card element.
 */
export function GrantsCard({ listGrants, listBackends, saveGrant, removeGrant, useRemoteAccess, t }: GrantsCardProps): ReactNode {
  const [refreshToken, setRefreshToken] = useState(0)
  const [draft, setDraft] = useState<Draft | undefined>(undefined)
  // The record the open dialog edits; a save merges the draft's fields over it, so no stored field is dropped.
  const [loaded, setLoaded] = useState<Grant | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState<string | undefined>(undefined)
  const [writeError, setWriteError] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const canSave = useRemoteAccess('securityAdmin/saveGrant')
  const canRemove = useRemoteAccess('securityAdmin/removeGrant')
  const canListBackends = useRemoteAccess('securityAdmin/listBackends')
  const listing = useRead(listGrants, refreshToken)
  const grants = listing.value?.grants ?? []
  const skipped = listing.value?.skipped ?? []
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
    setEditing(true)
    setLoaded(record)
    setDraft(record === undefined ? EMPTY_DRAFT : draftOf(record))
  }, [])

  const close = useCallback((): void => {
    setEditing(false)
    setDraft(undefined)
    setLoaded(undefined)
  }, [])

  const save = useCallback((): void => {
    if (draft === undefined) return
    const targets = draft.targets.split('\n').map(target => target.trim()).filter(target => target !== '')
    if (draft.id.trim() === '' || draft.name.trim() === '' || targets.length === 0 || draft.actions.length === 0
      || draft.from.trim() === '' || draft.to.trim() === '') {
      setFormError(t('grants.form.required'))
      return
    }
    setBusy(true)
    setFormError(undefined)
    // Every field the form does not own — the advanced fields above all — rides along from the record the dialog loaded.
    void saveGrant({
      ...loaded,
      id: draft.id.trim(),
      name: draft.name.trim(),
      scope: draft.scope,
      targets,
      actions: draft.actions,
      // An empty selection is a record that authorizes no backend; the execution tool refuses every call under it.
      backends: draft.backends,
      window: { from: isoInstant(draft.from.trim()), to: isoInstant(draft.to.trim()) },
    }).then(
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

  const toggleAction = (action: Action, next: boolean): void => {
    setDraft(current => current === undefined ? current : {
      ...current,
      actions: next ? [...current.actions, action] : current.actions.filter(entry => entry !== action),
    })
  }

  const toggleBackend = (id: string, next: boolean): void => {
    setDraft(current => current === undefined ? current : {
      ...current,
      backends: next ? [...current.backends, id] : current.backends.filter(entry => entry !== id),
    })
  }

  const advanced = advancedOf(loaded)

  return (
    <Card
      title={t('grants.title')}
      hint={t('grants.hint')}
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
                    ? t('grants.row.backends.none')
                    : t('grants.row.backends', { backends: grant.backends.join(', ') })}
                </span>
                <span className={css.meta}>{t('grants.row.window', { from: grant.window.from, to: grant.window.to })}</span>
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
        title={draft?.id === '' ? t('grants.form.new') : t('grants.form.edit')}
        closeLabel={t('card.close')}
        footer={(
          <>
            <Button size="sm" variant="ghost" onClick={close}>{t('grants.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={save}>{busy ? t('grants.form.saving') : t('grants.form.save')}</Button>
          </>
        )}
      >
        {draft !== undefined && (
          <div className={css.fields}>
            <div className={css.field}>
              <label className={css.label} htmlFor="security-grant-id">{t('grants.form.id')}</label>
              <Input id="security-grant-id" value={draft.id} readOnly={draft.id !== '' && grants.some(grant => grant.id === draft.id)}
                onChange={(event) => { setDraft({ ...draft, id: event.target.value }) }} />
            </div>
            <div className={css.field}>
              <label className={css.label} htmlFor="security-grant-name">{t('grants.form.name')}</label>
              <Input id="security-grant-name" value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }) }} />
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.scope')}</span>
              <div className={css.checkboxes}>
                {SCOPES.map(scope => (
                  <Checkbox
                    key={scope}
                    checked={draft.scope === scope}
                    label={t(SCOPE_KEY[scope])}
                    onChange={() => { setDraft({ ...draft, scope }) }}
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
                onChange={(event) => { setDraft({ ...draft, targets: event.target.value }) }}
              />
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
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.backends')}</span>
              <p className={css.hint}>{t('grants.form.backendsHint')}</p>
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
            <div className={css.fieldRow}>
              <div className={css.field}>
                <label className={css.label} htmlFor="security-grant-from">{t('grants.form.from')}</label>
                <Input id="security-grant-from" value={draft.from} onChange={(event) => { setDraft({ ...draft, from: event.target.value }) }} />
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="security-grant-to">{t('grants.form.to')}</label>
                <Input id="security-grant-to" value={draft.to} onChange={(event) => { setDraft({ ...draft, to: event.target.value }) }} />
              </div>
            </div>
            <div className={css.field}>
              <span className={css.label}>{t('grants.form.advanced')}</span>
              <p className={css.hint}>{t('grants.form.advancedNote')}</p>
              {advanced === undefined
                ? <p className={css.meta}>{t('grants.form.advancedNone')}</p>
                : <pre className={css.pre}>{advanced}</pre>}
            </div>
            {formError !== undefined && <p className={css.error} role="alert">{formError}</p>}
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
