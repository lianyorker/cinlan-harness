/**
 * Issue-to-session links over the real storage hub, the json backend, and the
 * domain form: a link is written durably, read back across a reopen, replaced
 * by a later link, removed on request, and refused for malformed coordinates.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@cinlan/cordis'
import Storage, { storageBackendServiceKey } from '@cinlan/clh-storage'
import * as StorageDomain from '@cinlan/clh-storage-domain'
import { JsonStorageBackend } from '@cinlan/clh-storage-json'
import { issueLinkKey, tasksDomainSpec } from '../src/links.ts'
import { CinlanTasks, type Config } from '../src/index.ts'

const roots: string[] = []
const contexts: Context[] = []

/** One Host with the storage family over a json backend root (a fresh one unless named) and no forge access. */
async function harness(existing?: string): Promise<{ readonly service: CinlanTasks; readonly root: string }> {
  const root = existing ?? await mkdtemp(join(tmpdir(), 'clh-cinlan-tasks-'))
  if (existing === undefined) roots.push(root)
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin(Storage)
  const backend = new JsonStorageBackend(root)
  ctx.storage.backend.register('json', backend)
  ctx.provide(storageBackendServiceKey('json'), backend)
  await ctx.plugin(StorageDomain, { backend: 'json', routes: {} })
  // The form activates once its backend service exists.
  await vi.waitFor(() => { expect(ctx.get('storageDomain')).toBeDefined() })
  ctx.provide('subprocess', {})
  ctx.provide('workspaceRegistry', { list: () => [] })
  return { service: new CinlanTasks(ctx, CinlanTasks.Config({}) as Config), root }
}

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

const ISSUE = { provider: 'gitlab' as const, repo: 'group/one', number: '12' }

describe('issue links', () => {
  it('records a link, reads it back after a reopen, replaces it, and forgets it', async () => {
    const { service: first, root } = await harness()
    const link = await first.linkIssue({ ...ISSUE, sessionId: 'session-a', title: 'Fix login' })
    expect(link).toMatchObject({ sessionId: 'session-a', title: 'Fix login' })
    expect(link.linkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(await first.listIssueLinks({ issues: [ISSUE, { provider: 'github', repo: 'me/other', number: '3' }] }))
      .toEqual([link])

    // A fresh Host over the same root reads the same record.
    const { service: reopened } = await harness(root)
    expect(await reopened.listIssueLinks({ issues: [ISSUE] })).toEqual([link])

    const replaced = await reopened.linkIssue({ ...ISSUE, sessionId: 'session-b', title: 'Fix login again' })
    expect(replaced.sessionId).toBe('session-b')
    expect((await reopened.listIssueLinks({ issues: [ISSUE] }))?.[0]?.sessionId).toBe('session-b')

    expect(await reopened.forgetIssueLink(ISSUE)).toBe(true)
    expect(await reopened.forgetIssueLink(ISSUE)).toBe(false)
    expect(await reopened.listIssueLinks({ issues: [ISSUE] })).toEqual([])
  }, 60000)

  it('refuses malformed coordinates, an empty Session, and an unbounded read', async () => {
    const { service } = await harness()
    const invalid = { code: 'cinlan-tasks/invalid-request' }
    await expect(service.linkIssue({ ...ISSUE, repo: 'no-slash', sessionId: 's', title: 't' })).rejects.toMatchObject(invalid)
    await expect(service.linkIssue({ ...ISSUE, provider: 'bitbucket' as never, sessionId: 's', title: 't' })).rejects.toMatchObject(invalid)
    await expect(service.linkIssue({ ...ISSUE, sessionId: '', title: 't' })).rejects.toMatchObject(invalid)
    await expect(service.listIssueLinks({ issues: [] })).rejects.toMatchObject(invalid)
    await expect(service.listIssueLinks({ issues: Array.from({ length: 501 }, () => ISSUE) })).rejects.toMatchObject(invalid)
    await expect(service.forgetIssueLink({ ...ISSUE, number: '' })).rejects.toMatchObject(invalid)
  }, 60000)

  it('keys a link by forge, repository, and number', () => {
    expect(issueLinkKey('github', 'me/one', '7')).toBe('github:me/one#7')
    expect(issueLinkKey('gitlab', 'me/one', '7')).not.toBe(issueLinkKey('github', 'me/one', '7'))
    expect(tasksDomainSpec.name).toBe('cinlan_tasks')
    expect(Object.keys(tasksDomainSpec.tables)).toEqual(['issue_links'])
  })
})
