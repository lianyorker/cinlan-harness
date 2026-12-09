/**
 * The panel's "New security session" control: a header button that opens the
 * editable opening prompt and starts a blank or new Session under the
 * security-research preset. The preset is locked on a Session's first round,
 * so the control never adopts a Session that already ran.
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { Button, IconPlusOutlineRegular, Modal } from '@cinlan/clh-client-ui-primitives/client'
import type { PropsLocale } from '@cinlan/clh-client-ui-slots/client'
import { NS } from './locales.ts'
import css from './SecurityRangePage.module.css'

/** Props of the new-session control: the start callback and the namespace-bound `t` seat. */
export type NewSecuritySessionProps = PropsLocale<typeof NS> & {
  /** Start a Session under the security-research preset with this text in its composer. */
  readonly startSession: (prompt: string) => void
}

/** DOM id of the prompt field; the dialog holds one of it. */
const PROMPT_ID = 'security-range-session-prompt'

/**
 * Render the header button and the dialog that starts a security-research Session.
 * @param props - the start callback and the namespace-bound `t` seat.
 * @returns the button and, while it is open, the dialog.
 */
export function NewSecuritySession({ startSession, t }: NewSecuritySessionProps): ReactNode {
  const [open, setOpen] = useState(false)
  const [prompt, setPrompt] = useState('')
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        icon={<IconPlusOutlineRegular size={14} />}
        onClick={() => { setPrompt(t('session.prompt.initial')); setOpen(true) }}
      >
        {t('session.new')}
      </Button>
      <Modal
        open={open}
        onClose={() => { setOpen(false) }}
        title={t('session.new')}
        closeLabel={t('session.close')}
        description={t('session.preset')}
        footer={(
          <>
            <Button variant="ghost" size="sm" onClick={() => { setOpen(false) }}>{t('session.cancel')}</Button>
            <Button variant="primary" size="sm" onClick={() => { setOpen(false); startSession(prompt) }}>
              {t('session.start')}
            </Button>
          </>
        )}
      >
        <label className={css.promptLabel} htmlFor={PROMPT_ID}>{t('session.prompt.label')}</label>
        <textarea
          id={PROMPT_ID}
          className={css.prompt}
          value={prompt}
          rows={6}
          data-modal-autofocus
          onChange={(event) => { setPrompt(event.target.value) }}
        />
        <p className={css.hint}>{t('session.prompt.hint')}</p>
      </Modal>
    </>
  )
}
