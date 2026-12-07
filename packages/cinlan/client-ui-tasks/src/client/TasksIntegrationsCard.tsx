/**
 * The 集成 settings section: the gh CLI's installation, account, and token
 * scopes, and the table that pairs each issue repository with its local
 * clone, which the issue-to-session flow opens Sessions in.
 */

import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { IconRefreshOutlineRegular, StateDot, Tooltip } from '@cinlan/clh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@cinlan/clh-client-ui-slots/client'
// Type-only: the `settings.section` list this entry registers into.
import type {} from '@cinlan/clh-client-ui-settings/client'
import { useProbe, githubStatus } from './TasksSettingsCard.tsx'
import type { TasksIntegrationsInjected } from './tasks-settings.ts'
import { NS } from './locales.ts'
import css from './TasksPage.module.css'

/** Full props of the integrations settings section. */
export type TasksIntegrationsCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<typeof NS>
  & InjectFace<TasksIntegrationsInjected>

/** `owner/name`, with letters, digits, dots, underscores, and hyphens on both sides. */
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

/** An absolute directory: a drive root, a UNC root, or a POSIX root. */
const ABSOLUTE_PATH = /^([A-Za-z]:[\\/]|\\\\|\/)/

/**
 * Render the integrations: the gh CLI facts and the repository-path table.
 * @param props - the gh probe, the repository-path table, its writers, and the namespace-bound translate.
 * @returns the section element.
 */
export function TasksIntegrationsCard({
  loadAuthStatus, useRepoPaths, addRepoPath, removeRepoPath, t,
}: TasksIntegrationsCardProps): ReactNode {
  const gh = useProbe(loadAuthStatus)
  const table = useRepoPaths(snapshot => snapshot)
  const [repo, setRepo] = useState('')
  const [path, setPath] = useState('')
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const headingId = useId()
  const status = githubStatus(gh, t)
  const disabled = !table.writable || table.saving

  const submit = (): void => {
    const name = repo.trim()
    const directory = path.trim()
    if (!REPO_NAME.test(name)) { setFormError(t('integrations.invalidRepo' as never)); return }
    if (!ABSOLUTE_PATH.test(directory)) { setFormError(t('integrations.invalidPath' as never)); return }
    if (table.rows.some(row => row.repo === name)) { setFormError(t('integrations.duplicate' as never)); return }
    setFormError(undefined)
    void addRepoPath(name, directory).then((accepted) => {
      if (accepted) { setRepo(''); setPath('') }
    })
  }

  return (
    <div className={css.settingsSection}>
      <h2 className={css.settingsPageTitle}>{t('integrations.title' as never)}</h2>
      <section className={css.settingsGroup} aria-labelledby={headingId + '-github'}>
        <h3 className={css.settingsHeading} id={headingId + '-github'}>{t('provider.github' as never)}</h3>
        <div className={css.settingsCard}>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('integrations.ghCli' as never)}</div>
              <div className={css.settingsRowDescription}>
                {gh.value?.cliVersion === undefined ? '' : t('integrations.ghVersion' as never, { version: gh.value.cliVersion })}
              </div>
            </div>
            <div className={css.settingsRowControl}>
              <span className={css.settingsStatus}><StateDot state={status.dot} />{status.text}</span>
              <Tooltip label={t('settings.recheck' as never)}>
                <button type="button" className={css.settingsRecheck} onClick={gh.recheck} aria-label={t('settings.recheck' as never)}>
                  <IconRefreshOutlineRegular size={14} />
                </button>
              </Tooltip>
            </div>
          </div>
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('integrations.scopes' as never)}</div>
              <div className={css.settingsRowDescription}>{t('integrations.scopesHint' as never)}</div>
            </div>
            <div className={css.settingsRowControl}>
              <span className={css.settingsStatus}>{gh.value?.scopes === undefined ? t('integrations.noScopes' as never) : gh.value.scopes.join(', ')}</span>
            </div>
          </div>
        </div>
      </section>
      <section className={css.settingsGroup} aria-labelledby={headingId + '-repos'}>
        <h3 className={css.settingsHeading} id={headingId + '-repos'}>{t('integrations.reposTitle' as never)}</h3>
        <div className={css.settingsCard}>
          {table.rows.length === 0 && <div className={css.settingsRow}><div className={css.settingsRowDescription}>{t('integrations.empty' as never)}</div></div>}
          {table.rows.map(row => (
            <div key={row.repo} className={css.settingsRow}>
              <div className={css.settingsRowText}>
                <div className={css.settingsRowTitle}>{row.repo}</div>
                <div className={css.settingsRowDescription}>{row.path}</div>
              </div>
              <div className={css.settingsRowControl}>
                <button type="button" className={css.settingsActionButton} disabled={disabled} onClick={() => { void removeRepoPath(row.repo) }}>{t('integrations.remove' as never)}</button>
              </div>
            </div>
          ))}
          <div className={css.settingsRow}>
            <div className={css.settingsRowText}>
              <div className={css.settingsRowTitle}>{t('integrations.addTitle' as never)}</div>
              <div className={css.settingsRowDescription}>{t('integrations.hint' as never)}</div>
              <div className={css.settingsFields}>
                <input className={css.settingsInput} aria-label={t('integrations.repoLabel' as never)} placeholder={t('integrations.repoLabel' as never)} value={repo} disabled={disabled} onChange={(event) => { setRepo(event.target.value) }} />
                <input className={css.settingsInput} aria-label={t('integrations.pathLabel' as never)} placeholder={t('integrations.pathLabel' as never)} value={path} disabled={disabled} onChange={(event) => { setPath(event.target.value) }} />
              </div>
              {(formError ?? (table.failed ? t('integrations.saveFailed' as never) : undefined)) !== undefined && <div className={css.settingsRowDescription}>{formError ?? t('integrations.saveFailed' as never)}</div>}
            </div>
            <div className={css.settingsRowControl}>
              <button type="button" className={css.settingsActionButton} disabled={disabled || repo.trim() === '' || path.trim() === ''} onClick={submit}>{t('integrations.add' as never)}</button>
            </div>
          </div>
          {(['gitlab', 'linear', 'jira'] as const).map(name => (
            <div key={name} className={css.settingsRow}>
              <div className={css.settingsRowText}><div className={css.settingsRowTitle}>{t(('integrations.coming.' + name) as never)}</div></div>
              <div className={css.settingsRowControl}><span className={css.settingsStatus}>{t('integrations.comingSoon' as never)}</span></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
