/**
 * The issue detail page: breadcrumb, page title with its start action, the
 * editable field row, the description card, the activity timeline, the comment
 * cards, and the comment composer. It owns its own loading and edit state and
 * reports nothing upward except the back and start actions.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type {
  TasksActivityEntry, TasksIssue, TasksIssueChoices, TasksIssueComment,
  TasksIssueDetail as DetailPayload, TasksIssueUpdateRequest,
} from '@cinlan/clh-cinlan-tasks/types'
import {
  IconCheckOutlineRegular, IconChevronDownOutlineRegular, IconRefreshOutlineRegular,
  IconRightUpOutlineRegular, IconWarningTriangleOutlineRegular, MarkdownText, Menu, Tooltip,
  type MarkdownLabels,
} from '@cinlan/clh-client-ui-primitives/client'
import type { PropsLocale } from '@cinlan/clh-client-ui-slots/client'
import { NS } from './locales.ts'
import css from './TasksIssueDetail.module.css'

/** The forge families the panel browses. */
export type DetailProvider = 'github' | 'gitlab' | 'gitee'

type Translate = (key: never, vars?: Record<string, unknown>) => string

/** Loaders and writers the detail page needs, supplied by the registration. */
export interface TasksIssueDetailFace {
  /** Read the issue with its body and comments. */
  readonly loadDetail: (provider: DetailProvider, repo: string, number: string) => Promise<DetailPayload>
  /** Read the repository's selectable assignees and labels. */
  readonly loadChoices: (provider: DetailProvider, repo: string) => Promise<TasksIssueChoices>
  /** Read the issue's timeline. */
  readonly loadActivity: (provider: DetailProvider, repo: string, number: string) => Promise<readonly TasksActivityEntry[]>
  /** Edit the issue's title, body, or state. */
  readonly updateIssue: (request: TasksIssueUpdateRequest) => Promise<TasksIssue>
  /** Replace the issue's assignees. */
  readonly setAssignees: (provider: DetailProvider, repo: string, number: string, values: readonly string[]) => Promise<TasksIssue>
  /** Replace the issue's labels. */
  readonly setLabels: (provider: DetailProvider, repo: string, number: string, values: readonly string[]) => Promise<TasksIssue>
  /** Add one comment. */
  readonly addComment: (provider: DetailProvider, repo: string, number: string, body: string) => Promise<TasksIssueComment>
}

/** Full props of the detail page. */
export type TasksIssueDetailProps =
  PropsLocale<typeof NS>
  & TasksIssueDetailFace
  & {
    /** The forge that owns the issue. */
    readonly provider: DetailProvider
    /** Repository coordinate: owner/name, a GitLab project path, or a Gitee owner/repo. */
    readonly repo: string
    /** The issue identifier as the list reported it. */
    readonly number: string
    /** Workspace title that owns the repository, for the workspace field. */
    readonly workspaceTitle: string | undefined
    /** Leave the detail and return to the list. */
    readonly onBack: () => void
    /** Open a Session from this issue. */
    readonly onStart: (issue: TasksIssue) => void
  }

/** Markdown chrome labels for issue and comment bodies. */
function markdownLabels(t: Translate): MarkdownLabels {
  return {
    code: { copyLabel: t('markdown.copy' as never), copiedLabel: t('markdown.copied' as never) },
    footnotes: t('markdown.footnotes' as never),
  }
}

/** Compact relative instant, falling back to a short date beyond a week. */
function relativeTime(iso: string, t: Translate): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000))
  if (seconds < 60) return t('time.now' as never)
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return t('time.minutes' as never, { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hours' as never, { count: hours })
  const days = Math.floor(hours / 24)
  if (days < 7) return t('time.days' as never, { count: days })
  const date = new Date(then)
  const two = (value: number): string => String(value).padStart(2, '0')
  return date.getFullYear() + '-' + two(date.getMonth() + 1) + '-' + two(date.getDate())
}

/** One sentence describing a timeline entry. */
function describeActivity(entry: TasksActivityEntry, t: Translate): string {
  const actor = entry.actor ?? t('activity.unknownActor' as never)
  const value = entry.value ?? ''
  switch (entry.kind) {
    case 'assigned': return t('activity.assigned' as never, { actor, value })
    case 'unassigned': return t('activity.unassigned' as never, { actor, value })
    case 'labeled': return t('activity.labeled' as never, { actor, value })
    case 'unlabeled': return t('activity.unlabeled' as never, { actor, value })
    case 'closed': return t('activity.closed' as never, { actor })
    case 'reopened': return t('activity.reopened' as never, { actor })
    case 'mentioned': return t('activity.mentioned' as never, { actor })
    case 'referenced': return t('activity.referenced' as never, { actor })
    case 'renamed': return t('activity.renamed' as never, { actor })
    case 'commented': return t('activity.commented' as never, { actor })
    default: return t('activity.other' as never, { actor })
  }
}

/** One avatar with an initial fallback. */
function Avatar({ login, url, size = 20 }: {
  readonly login?: string | undefined
  readonly url?: string | undefined
  readonly size?: number | undefined
}): ReactNode {
  if (url !== undefined) return <img className={css.avatar} src={url} alt={login ?? ''} style={{ width: size, height: size }} loading="lazy" />
  return <span className={css.avatarInitial} style={{ width: size, height: size }}>{(login ?? '?').slice(0, 1).toUpperCase()}</span>
}

/** One field column with its uppercase label. */
function Field({ label, children }: { readonly label: string; readonly children: ReactNode }): ReactNode {
  return (
    <section className={css.field}>
      <div className={css.fieldLabel}>{label}</div>
      <div className={css.fieldValue}>{children}</div>
    </section>
  )
}
/**
 * The issue detail page.
 * @param props - forge, coordinates, the loaders and writers, and the leave and start actions.
 * @returns the detail page element.
 */
export function TasksIssueDetail({
  provider, repo, number, workspaceTitle, onBack, onStart,
  loadDetail, loadChoices, loadActivity, updateIssue, setAssignees, setLabels, addComment, t,
}: TasksIssueDetailProps): ReactNode {
  const [detail, setDetail] = useState<DetailPayload | undefined>(undefined)
  const [activity, setActivity] = useState<readonly TasksActivityEntry[]>([])
  const [choices, setChoices] = useState<TasksIssueChoices>({ assignees: [], labels: [] })
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | undefined>(undefined)
  const [tick, setTick] = useState(0)

  const [bodyDraft, setBodyDraft] = useState<string | undefined>(undefined)
  const [savingBody, setSavingBody] = useState(false)
  const [editError, setEditError] = useState<string | undefined>(undefined)
  const [openField, setOpenField] = useState<'status' | 'assignees' | 'labels' | undefined>(undefined)
  const [commentDraft, setCommentDraft] = useState('')
  const [sendingComment, setSendingComment] = useState(false)
  const [commentError, setCommentError] = useState<string | undefined>(undefined)
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const reload = useCallback((): void => { setTick(value => value + 1) }, [])

  useEffect(() => {
    let cancelled = false
    setPhase('loading')
    setError(undefined)
    loadDetail(provider, repo, number).then(
      (payload) => {
        if (cancelled) return
        setDetail(payload)
        setPhase('ready')
      },
      (reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : String(reason))
        setPhase('error')
      },
    )
    loadActivity(provider, repo, number).then(
      (entries) => { if (!cancelled) setActivity(entries) },
      () => { if (!cancelled) setActivity([]) },
    )
    loadChoices(provider, repo).then(
      (result) => { if (!cancelled) setChoices(result) },
      () => { if (!cancelled) setChoices({ assignees: [], labels: [] }) },
    )
    return () => { cancelled = true }
  }, [loadDetail, loadActivity, loadChoices, provider, repo, number, tick])

  useEffect(() => () => { if (copiedTimer.current !== undefined) clearTimeout(copiedTimer.current) }, [])

  const issue = detail?.issue
  const markdownChrome = useMemo(() => markdownLabels(t), [t])
  const rateLimited = (error ?? '').includes('cinlan-tasks/rate-limited')
  const rateLimitEnv = provider === 'gitee' ? 'CINLAN_GITEE_TOKEN' : 'CINLAN_GITLAB_TOKEN'
  const rateLimitProvider = provider === 'gitee' ? 'Gitee' : 'GitLab'

  const applyEdit = (request: TasksIssueUpdateRequest): void => {
    setEditError(undefined)
    setSavingBody(true)
    updateIssue(request).then(
      (updated) => {
        setSavingBody(false)
        setDetail(current => current === undefined ? current : { ...current, issue: updated })
        setBodyDraft(undefined)
      },
      (reason: unknown) => {
        setSavingBody(false)
        setEditError(reason instanceof Error ? reason.message : String(reason))
      },
    )
  }

  const applyAssignees = (values: readonly string[]): void => {
    setEditError(undefined)
    setAssignees(provider, repo, number, values).then(
      (updated) => { setDetail(current => current === undefined ? current : { ...current, issue: updated }) },
      (reason: unknown) => { setEditError(reason instanceof Error ? reason.message : String(reason)) },
    )
  }

  const applyLabels = (values: readonly string[]): void => {
    setEditError(undefined)
    setLabels(provider, repo, number, values).then(
      (updated) => { setDetail(current => current === undefined ? current : { ...current, issue: updated }) },
      (reason: unknown) => { setEditError(reason instanceof Error ? reason.message : String(reason)) },
    )
  }

  const submitComment = (): void => {
    const text = commentDraft.trim()
    if (text.length === 0) { setCommentError(t('comment.empty' as never)); return }
    setSendingComment(true)
    setCommentError(undefined)
    addComment(provider, repo, number, text).then(
      (comment) => {
        setSendingComment(false)
        setCommentDraft('')
        setDetail(current => current === undefined ? current : { ...current, comments: [...current.comments, comment] })
      },
      (reason: unknown) => {
        setSendingComment(false)
        setCommentError(reason instanceof Error ? reason.message : String(reason))
      },
    )
  }

  const copyLink = (): void => {
    if (issue === undefined) return
    void navigator.clipboard?.writeText(issue.url).then(
      () => {
        setCopied(true)
        if (copiedTimer.current !== undefined) clearTimeout(copiedTimer.current)
        copiedTimer.current = setTimeout(() => { setCopied(false) }, 1500)
      },
      () => { setCopied(false) },
    )
  }

  const toggleChoice = (current: readonly string[], value: string): readonly string[] =>
    current.includes(value) ? current.filter(entry => entry !== value) : [...current, value]

  const stateLabel = (state: string): string =>
    state === 'closed'
      ? t('state.closed' as never)
      : state === 'rejected'
        ? t('state.rejected' as never)
        : state === 'progressing'
          ? t('state.progressing' as never)
          : t('state.open' as never)

  return (
    <div className={css.page}>
      <div className={css.crumb}>
        <button type="button" className={css.crumbBack} onClick={onBack}>
          <span aria-hidden>←</span>
          {t('detail.back' as never)}
        </button>
        <span className={css.crumbDivider} aria-hidden>·</span>
        <span className={css.crumbRepo} title={repo}>{repo}</span>
        <span className={css.crumbDivider} aria-hidden>·</span>
        <span className={css.crumbNumber}>#{number}</span>
        <div className={css.crumbActions}>
          <Tooltip label={t('refresh' as never)}>
            <button type="button" className={css.iconButton} onClick={reload} aria-label={t('refresh' as never)}>
              <IconRefreshOutlineRegular size={14} />
            </button>
          </Tooltip>
          <Tooltip label={copied ? t('detail.copied' as never) : t('detail.copyLink' as never)}>
            <button type="button" className={css.iconButton} onClick={copyLink} aria-label={t('detail.copyLink' as never)}>
              {copied ? <IconCheckOutlineRegular size={14} /> : <span aria-hidden>⧉</span>}
            </button>
          </Tooltip>
          {issue !== undefined && issue.url.length > 0 && (
            <Tooltip label={t('issue.openBrowser' as never)}>
              <a className={css.iconButton} href={issue.url} target="_blank" rel="noreferrer" aria-label={t('issue.openBrowser' as never)}>
                <IconRightUpOutlineRegular size={14} />
              </a>
            </Tooltip>
          )}
        </div>
      </div>

      {phase === 'loading' && <div className={css.center}>{t('skeleton.aria' as never)}</div>}
      {phase === 'error' && rateLimited && (
        <div className={css.rateNotice}>
          <IconWarningTriangleOutlineRegular size={16} />
          <div className={css.rateNoticeBody}>
            <div className={css.rateNoticeTitle}>{t('rateLimit.title' as never, { provider: rateLimitProvider })}</div>
            <div className={css.rateNoticeText}>{t('rateLimit.body' as never, { env: rateLimitEnv })}</div>
          </div>
          <button type="button" className={css.secondaryButton} onClick={reload}>{t('retry' as never)}</button>
        </div>
      )}
      {phase === 'error' && !rateLimited && (
        <div className={css.errorBanner}>
          <IconWarningTriangleOutlineRegular size={16} />
          <div className={css.errorBannerBody}>
            <div className={css.errorBannerTitle}>{t('detail.errorTitle' as never)}</div>
            <div className={css.errorBannerText}>{error}</div>
          </div>
          <button type="button" className={css.secondaryButton} onClick={onBack}>{t('detail.back' as never)}</button>
        </div>
      )}
      {phase === 'ready' && issue !== undefined && detail !== undefined && (
        <>
          <div className={css.header}>
            <div className={css.titleRow}>
              <h1 className={css.title}>
                {issue.title}
                <span className={css.titleNumber}>#{issue.number}</span>
              </h1>
              <button type="button" className={css.primaryButton} onClick={() => { onStart(issue) }}>
                {t('issue.start' as never)}
              </button>
            </div>
            <div className={css.metaRow}>
              <span className={css.statePill}>
                <span className={css.stateDot} aria-hidden />
                {stateLabel(issue.state)}
              </span>
              {issue.author !== undefined && (
                <span>
                  {detail.createdAt !== undefined
                    ? t('detail.createdBy' as never, { author: issue.author, time: relativeTime(detail.createdAt, t) })
                    : issue.author}
                </span>
              )}
              {issue.updatedAt.length > 0 && issue.author !== undefined && (
                <span>{t('detail.updatedBy' as never, { author: issue.author, time: relativeTime(issue.updatedAt, t) })}</span>
              )}
            </div>
          </div>

          <div className={css.fields}>
            <Field label={t('fields.status' as never)}>
              <Menu
                open={openField === 'status'}
                onClose={() => { setOpenField(undefined) }}
                className={css.menuAnchor}
                selectedId={issue.state}
                items={[{ id: 'open', label: t('state.open' as never) }, { id: 'closed', label: t('state.closed' as never) }]}
                onSelect={(id) => { setOpenField(undefined); applyEdit({ provider, repo, number, state: id === 'closed' ? 'closed' : 'open' }) }}
                anchor={(
                  <button type="button" className={css.fieldButton} onClick={() => { setOpenField(open => open === 'status' ? undefined : 'status') }}>
                    <span className={css.fieldButtonText}>{stateLabel(issue.state)}</span>
                    <IconChevronDownOutlineRegular size={12} />
                  </button>
                )}
              />
            </Field>

            <Field label={t('fields.assignees' as never)}>
              <Menu
                open={openField === 'assignees'}
                onClose={() => { setOpenField(undefined) }}
                className={css.menuAnchor}
                selectedIds={issue.assignees}
                items={choices.assignees.map(choice => ({ id: choice.value, label: choice.label }))}
                onSelect={(id) => { if (id === 'assignees:none') { applyAssignees([]); return } applyAssignees(toggleChoice(issue.assignees, id)) }}
                footer={issue.assignees.length > 0 ? [{ id: 'assignees:none', label: t('fields.clear' as never) }] : []}
                maxVisibleRows={10}
                anchor={(
                  <button type="button" className={css.fieldButton} onClick={() => { setOpenField(open => open === 'assignees' ? undefined : 'assignees') }}>
                    <span className={css.fieldButtonText}>
                      {issue.assignees.length === 0 ? t('fields.noneAssigned' as never) : issue.assignees.join(', ')}
                    </span>
                    <IconChevronDownOutlineRegular size={12} />
                  </button>
                )}
              />
            </Field>

            <Field label={t('fields.labels' as never)}>
              <Menu
                open={openField === 'labels'}
                onClose={() => { setOpenField(undefined) }}
                className={css.menuAnchor}
                selectedIds={issue.labels}
                items={choices.labels.map(choice => ({ id: choice.value, label: choice.label }))}
                onSelect={(id) => { if (id === 'labels:none') { applyLabels([]); return } applyLabels(toggleChoice(issue.labels, id)) }}
                footer={issue.labels.length > 0 ? [{ id: 'labels:none', label: t('fields.clear' as never) }] : []}
                maxVisibleRows={10}
                anchor={(
                  <button type="button" className={css.fieldButton} onClick={() => { setOpenField(open => open === 'labels' ? undefined : 'labels') }}>
                    <span className={css.fieldButtonText}>
                      {issue.labels.length === 0 ? t('fields.noneLabels' as never) : issue.labels.join(', ')}
                    </span>
                    <IconChevronDownOutlineRegular size={12} />
                  </button>
                )}
              />
            </Field>

            <Field label={t('fields.workspace' as never)}>
              <span className={css.fieldStatic}>{workspaceTitle ?? t('fields.noneWorkspace' as never)}</span>
            </Field>
          </div>
          <div className={css.scroll}>
            {editError !== undefined && (
              <div className={css.inlineError} role="alert">{t('edit.failed' as never)}: {editError}</div>
            )}

            <section className={css.card}>
              <div className={css.cardHead}>
                <Avatar login={issue.author} url={issue.authorAvatar} />
                <span className={css.cardAuthor}>{issue.author ?? ''}</span>
                <span className={css.cardMeta}>{relativeTime(issue.updatedAt, t)}</span>
                <div className={css.cardHeadActions}>
                  {bodyDraft === undefined
                    ? (
                      <button type="button" className={css.linkButton} onClick={() => { setBodyDraft(detail.body) }}>
                        {t('fields.add' as never) === '' ? '' : '\u270E'}
                      </button>
                    )
                    : (
                      <>
                        <button type="button" className={css.linkButton} disabled={savingBody} onClick={() => { setBodyDraft(undefined) }}>
                          {t('edit.cancel' as never)}
                        </button>
                        <button
                          type="button"
                          className={css.linkButtonPrimary}
                          disabled={savingBody}
                          onClick={() => { applyEdit({ provider, repo, number, body: bodyDraft ?? '' }) }}
                        >
                          {savingBody ? t('edit.saving' as never) : t('edit.save' as never)}
                        </button>
                      </>
                    )}
                </div>
              </div>
              <div className={css.cardBody}>
                {bodyDraft === undefined
                  ? (detail.body.length > 0
                    ? <MarkdownText text={detail.body} labels={markdownChrome} omitHtml />
                    : <span className={css.muted}>{t('detail.noBody' as never)}</span>)
                  : (
                    <textarea
                      className={css.bodyEditor}
                      value={bodyDraft}
                      rows={14}
                      aria-label={t('create.body' as never)}
                      onChange={(event) => { setBodyDraft(event.currentTarget.value) }}
                    />
                  )}
              </div>
            </section>

            {activity.length > 0 && (
              <section className={css.activity}>
                <div className={css.sectionTitle}>{t('activity.title' as never)}</div>
                {activity.slice(-20).map((entry, index) => (
                  <div key={index} className={css.activityRow}>
                    <Avatar login={entry.actor} url={entry.actorAvatar} size={18} />
                    <span className={css.activityText}>{describeActivity(entry, t)}</span>
                    <span className={css.activityTime}>{relativeTime(entry.at, t)}</span>
                  </div>
                ))}
              </section>
            )}

            <div className={css.sectionTitle}>
              {t('detail.comments' as never, { count: detail.comments.length })}
            </div>
            {detail.comments.length === 0
              ? <div className={css.muted}>{t('detail.commentsEmpty' as never)}</div>
              : detail.comments.map((comment, index) => (
                <section key={index} className={css.card}>
                  <div className={css.cardHead}>
                    <Avatar login={comment.author} url={comment.authorAvatar} />
                    <span className={css.cardAuthor}>{comment.author ?? ''}</span>
                    <span className={css.cardMeta}>{relativeTime(comment.createdAt, t)}</span>
                  </div>
                  <div className={css.cardBody}>
                    <MarkdownText text={comment.body} labels={markdownChrome} variant="compact" omitHtml />
                  </div>
                </section>
              ))}

            <section className={css.composer}>
              <textarea
                className={css.commentEditor}
                rows={4}
                value={commentDraft}
                placeholder={t('comment.placeholder' as never)}
                aria-label={t('comment.placeholder' as never)}
                onChange={(event) => { setCommentDraft(event.currentTarget.value); setCommentError(undefined) }}
              />
              {commentError !== undefined && <div className={css.inlineError} role="alert">{commentError}</div>}
              <div className={css.composerActions}>
                <button
                  type="button"
                  className={css.primaryButton}
                  disabled={sendingComment || commentDraft.trim().length === 0}
                  onClick={submitComment}
                >
                  {sendingComment ? t('comment.submitting' as never) : t('comment.submit' as never)}
                </button>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
