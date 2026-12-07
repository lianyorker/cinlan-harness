/**
 * Staging and commit behavior over a real temporary repository: the porcelain
 * columns become staged and unstaged changes, stage and unstage move listed
 * paths between the two, and commit writes exactly the message it was given.
 */
import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Context, Service } from '@cinlan/cordis'
import type { PresetDefinition } from '@cinlan/clh-agent-preset-registry'
import type { SubagentActivation, SubagentActivationSpec, SubagentResult } from '@cinlan/clh-subagent'
import { SubprocessRuntime, type SubprocessHandle, type SubprocessSpawnSpec, type SubprocessTerminalHandle, type SubprocessTerminalSpawnSpec } from '@cinlan/clh-subprocess'
import { parsePorcelain, selectHunks } from '../src/parse.ts'
import { WorkspaceGit, type Config } from '../src/index.ts'
import { COMMIT_DRAFT_PRESET, DEFAULT_COMMIT_DRAFT_PROMPT } from '../src/draft.ts'

const run = promisify(execFile)

/** A Host subprocess seam over plain child processes, enough for real git. */
class TestSubprocess extends SubprocessRuntime {
  async terminalEnvironment() { return { platform: process.platform === 'win32' ? 'windows' as const : 'posix' as const } }
  async resolveExecutable(command: string): Promise<string> { return command }

  spawn(spec: SubprocessSpawnSpec): SubprocessHandle {
    const piped = spec.stdio.stdin === 'pipe'
    const stdinMode: 'pipe' | 'ignore' = piped || (spec.stdio.stdin !== 'ignore' && spec.stdio.stdin !== 'pipe') ? 'pipe' : 'ignore'
    const options: SpawnOptions = {
      cwd: spec.cwd,
      env: { ...process.env, ...spec.env },
      stdio: [stdinMode, 'pipe', 'pipe'],
    }
    const child: ChildProcess = spawn(spec.argv[0] ?? '', spec.argv.slice(1), options)
    const { stdout, stderr } = child
    if (stdout === null || stderr === null) throw new Error('pipe stdio was requested')
    // Both pipes are closed by the time the exit event fires, so the collected text is complete when read.
    if (!piped && spec.stdio.stdin !== 'ignore' && spec.stdio.stdin !== 'pipe') child.stdin?.end(spec.stdio.stdin.data)
    const text = { stdout: '', stderr: '' }
    stdout.setEncoding('utf8')
    stdout.on('data', (chunk: string) => { text.stdout += chunk })
    stderr.setEncoding('utf8')
    stderr.on('data', (chunk: string) => { text.stderr += chunk })
    const done = new Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>((resolve) => {
      child.on('close', (exitCode, signal) => { resolve({ exitCode, signal }) })
    })
    const reader = (stream: 'stdout' | 'stderr') => ({ readFrom: () => ({ text: text[stream], nextOffset: text[stream].length, lossy: false }) })
    return {
      control: undefined, stdin: child.stdin ?? undefined, stdout: stdout, stderr: stderr,
      collected: { stdout: reader('stdout'), stderr: reader('stderr') }, done,
      terminate: () => { child.kill() },
      waitForExit: () => done.then(() => true),
    }
  }

  async spawnTerminal(_spec: SubprocessTerminalSpawnSpec): Promise<SubprocessTerminalHandle> {
    throw new Error('the workspace-git service never opens a terminal')
  }
}

const live = <Value>(value: Value): { get(): Value } => ({ get: () => value })

/** The service's Config with every limit at its schema default. */
const CONFIG: Config = {
  gitExecutable: live('git'), maxEntries: live(500), maxUntrackedBytes: live(2 * 1024 * 1024), maxOutputBytes: 4 * 1024 * 1024,
  graceMs: 2000, timeoutMs: live(20000), maxCommitMessageBytes: 64 * 1024, historyLimit: live(20), networkTimeoutMs: 60000,
  commitDraftTimeoutMs: 120000, commitDraftProvider: 'spawn', commitDraftPreset: 'workspace-git-commit-draft', commitDraftMaxPatchBytes: 64 * 1024,
  commitDraftEnabled: live(true), commitDraftPrompt: live(DEFAULT_COMMIT_DRAFT_PROMPT), commitDraftModel: live(''),
}

const git = (cwd: string, ...args: string[]): Promise<string> =>
  run('git', args, { cwd }).then(result => result.stdout.trim())

describe('porcelain staged and unstaged columns', () => {
  it('reads X as the staged change and Y as the unstaged one', () => {
    const entries = parsePorcelain(['M  a.txt', ' M b.txt', 'MM c.txt', 'A  d.txt', 'AM e.txt', 'D  f.txt', ' D g.txt', '?? h.txt', 'R  old -> new', 'RM older -> newer'].join('\0') + '\0')
    expect(entries.map(entry => [entry.path, entry.status, entry.index, entry.worktree])).toEqual([
      ['a.txt', 'modified', 'modified', undefined],
      ['b.txt', 'modified', undefined, 'modified'],
      ['c.txt', 'modified', 'modified', 'modified'],
      ['d.txt', 'added', 'added', undefined],
      ['e.txt', 'added', 'added', 'modified'],
      ['f.txt', 'deleted', 'deleted', undefined],
      ['g.txt', 'deleted', undefined, 'deleted'],
      ['h.txt', 'untracked', undefined, 'added'],
      ['new', 'renamed', 'renamed', undefined],
      ['newer', 'renamed', 'renamed', 'modified'],
    ])
    expect(entries[8]?.oldPath).toBe('old')
  })

  it('marks an unmerged path as conflicted, without a staged or unstaged change', () => {
    expect(parsePorcelain('UU merge.txt\0')[0]).toEqual({ status: 'modified', path: 'merge.txt', conflicted: true })
  })
})

describe('stage, unstage, and commit', () => {
  let root: string
  let repo: string
  let service: WorkspaceGit
  const workspaces: { id: string; path: string }[] = []
  const request = { workspaceId: 'repo' }
  const signal = (): AbortSignal => new AbortController().signal

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'clh-workspace-git-'))
    repo = join(root, 'repo')
    await mkdir(repo)
    await git(repo, 'init', '-q')
    await git(repo, 'config', 'user.name', 'Workspace Git Spec')
    await git(repo, 'config', 'user.email', 'spec@example.invalid')
    await git(repo, 'config', 'core.autocrlf', 'false')
    await git(repo, 'config', 'commit.gpgsign', 'false')
    const ctx = new Context()
    await ctx.plugin(TestSubprocess)
    ctx.provide('workspaceRegistry', { list: () => [...workspaces] })
    workspaces.length = 0
    workspaces.push({ id: 'repo', path: repo })
    service = new WorkspaceGit(ctx, CONFIG)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const entry = (snapshot: Awaited<ReturnType<WorkspaceGit['status']>>, path: string) =>
    snapshot.entries.find(item => item.path === path)

  it('reports staged and unstaged changes and moves a path between them', async () => {
    await writeFile(join(repo, 'kept.txt'), 'one\n')
    await writeFile(join(repo, 'gone.txt'), 'gone\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'kept.txt'), 'one\ntwo\n')
    await rm(join(repo, 'gone.txt'))
    await writeFile(join(repo, 'new.txt'), 'new\n')

    const before = await service.status(request, signal())
    expect(entry(before, 'kept.txt')).toMatchObject({ status: 'modified', unstaged: 'modified' })
    expect(entry(before, 'new.txt')).toMatchObject({ status: 'untracked', unstaged: 'added' })
    expect(entry(before, 'gone.txt')).toMatchObject({ status: 'deleted', unstaged: 'deleted' })

    const staged = await service.stage({ ...request, paths: ['new.txt', 'kept.txt', 'gone.txt'] }, signal())
    expect(staged.entries.map(item => [item.path, item.staged, item.unstaged])).toEqual([
      ['gone.txt', 'deleted', undefined], ['kept.txt', 'modified', undefined], ['new.txt', 'added', undefined],
    ])

    await writeFile(join(repo, 'kept.txt'), 'one\ntwo\nthree\n')
    expect(entry(await service.status(request, signal()), 'kept.txt')).toMatchObject({ staged: 'modified', unstaged: 'modified' })

    const unstaged = await service.unstage({ ...request, paths: ['kept.txt'] }, signal())
    expect(entry(unstaged, 'kept.txt')).toMatchObject({ status: 'modified', unstaged: 'modified' })
    expect(entry(unstaged, 'new.txt')).toMatchObject({ status: 'added', staged: 'added' })

    // Staging a path whose working tree matches the index changes nothing.
    expect(entry(await service.stage({ ...request, paths: ['new.txt'] }, signal()), 'new.txt')).toMatchObject({ staged: 'added' })
  }, 120000)

  it('discards working-tree changes: tracked files return to the index, untracked files are deleted', async () => {
    await writeFile(join(repo, 'kept.txt'), 'one\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'kept.txt'), 'one\nstaged\n')
    await service.stage({ ...request, paths: ['kept.txt'] }, signal())
    await writeFile(join(repo, 'kept.txt'), 'one\nstaged\nunstaged\n')
    await writeFile(join(repo, 'scratch.txt'), 'scratch\n')

    const after = await service.discard({ ...request, paths: ['kept.txt', 'scratch.txt'] }, signal())
    expect(await readFile(join(repo, 'kept.txt'), 'utf8')).toBe('one\nstaged\n')
    await expect(readFile(join(repo, 'scratch.txt'))).rejects.toThrow()
    expect(entry(after, 'kept.txt')).toMatchObject({ status: 'modified', staged: 'modified' })
    expect(entry(after, 'scratch.txt')).toBeUndefined()
    // A path with no working-tree change is left alone; an unlisted path fails.
    expect(entry(await service.discard({ ...request, paths: ['kept.txt'] }, signal()), 'kept.txt')).toMatchObject({ staged: 'modified' })
    await expect(service.discard({ ...request, paths: ['missing.txt'] }, signal())).rejects.toMatchObject({ code: 'workspace-git/unknown-file' })
  }, 120000)

  it('commits exactly the staged changes with the message given, even one that starts with a dash', async () => {
    await writeFile(join(repo, 'a.txt'), 'a\n')
    await writeFile(join(repo, 'b.txt'), 'b\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'a.txt'), 'a2\n')
    await writeFile(join(repo, 'b.txt'), 'b2\n')
    await service.stage({ ...request, paths: ['a.txt'] }, signal())

    const outcome = await service.commit({ ...request, message: '-n looks like an option\r\n\r\nbody line' }, signal())
    expect(outcome.commit).toBe(await git(repo, 'rev-parse', 'HEAD'))
    expect(outcome).toMatchObject({ branch: await git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'), summary: '-n looks like an option' })
    const logged = await git(repo, 'log', '-1', '--format=%B')
    expect(logged).toBe('-n looks like an option\n\nbody line')
    const after = await service.status(request, signal())
    expect(entry(after, 'a.txt')).toBeUndefined()
    expect(entry(after, 'b.txt')).toMatchObject({ status: 'modified', unstaged: 'modified' })
  }, 120000)

  it('refuses a blank or oversized message, an empty index, and paths outside their change', async () => {
    await writeFile(join(repo, 'a.txt'), 'a\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'a.txt'), 'a2\n')

    await expect(service.commit({ ...request, message: '  \n ' }, signal())).rejects.toMatchObject({ code: 'workspace-git/invalid-commit-message', details: { reason: 'empty', limit: 65536 } })
    await expect(service.commit({ ...request, message: 'x'.repeat(65537) }, signal())).rejects.toMatchObject({ code: 'workspace-git/invalid-commit-message', details: { reason: 'oversized' } })
    await expect(service.commit({ ...request, message: 'feat: nothing staged' }, signal())).rejects.toMatchObject({ code: 'workspace-git/nothing-staged' })
    await expect(service.stage({ ...request, paths: ['missing.txt'] }, signal())).rejects.toMatchObject({ code: 'workspace-git/unknown-file', details: { path: 'missing.txt' } })
    await expect(service.unstage({ ...request, paths: ['a.txt'] }, signal())).rejects.toMatchObject({ code: 'workspace-git/not-staged', details: { path: 'a.txt' } })
    expect(await git(repo, 'log', '--format=%s', '-1')).toBe('base')
  }, 120000)

  it('reports the upstream counts, and fetch, pull, and push talk to the remote', async () => {
    const origin = join(root, 'origin.git')
    const clone = join(root, 'clone')
    await git(root, 'init', '-q', '--bare', origin)
    // A clone tracks its branch only when the remote already has one, so the remote starts with a seed commit.
    const seed = join(root, 'seed')
    await git(root, 'init', '-q', seed)
    await git(seed, 'config', 'user.name', 'Seed')
    await git(seed, 'config', 'user.email', 'seed@example.invalid')
    await writeFile(join(seed, 'seed.txt'), 'seed\n')
    await git(seed, 'add', '-A')
    await git(seed, 'commit', '-q', '-m', 'seed')
    await git(seed, 'push', '-q', origin, 'HEAD')
    await git(root, 'clone', '-q', origin, clone)
    for (const key of ['user.name', 'user.email', 'core.autocrlf', 'commit.gpgsign']) await git(clone, 'config', key, await git(repo, 'config', key))
    workspaces.push({ id: 'clone', path: clone })
    const upstream = { workspaceId: 'clone' }
    expect((await service.status(upstream, signal())).upstream).toMatchObject({ ahead: 0, behind: 0 })
    await writeFile(join(clone, 'first.txt'), 'first\n')
    await git(clone, 'add', '-A')
    await git(clone, 'commit', '-q', '-m', 'first')
    expect((await service.status(upstream, signal())).upstream).toEqual({ name: 'origin/' + (await git(clone, 'rev-parse', '--abbrev-ref', 'HEAD')), ahead: 1, behind: 0 })

    const pushed = await service.push(upstream, signal())
    expect(pushed.snapshot.upstream).toMatchObject({ ahead: 0, behind: 0 })
    expect(pushed.output).not.toBe('')

    // A second clone moves the remote on; fetch sees it, pull fast-forwards to it.
    const other = join(root, 'other')
    await git(root, 'clone', '-q', origin, other)
    await git(other, 'config', 'user.name', 'Other')
    await git(other, 'config', 'user.email', 'other@example.invalid')
    await writeFile(join(other, 'third.txt'), 'third\n')
    await git(other, 'add', '-A')
    await git(other, 'commit', '-q', '-m', 'third')
    await git(other, 'push', '-q')
    expect((await service.fetch(upstream, signal())).snapshot.upstream).toMatchObject({ ahead: 0, behind: 1 })
    expect((await service.pull(upstream, signal())).snapshot.upstream).toMatchObject({ ahead: 0, behind: 0 })
    expect(await git(clone, 'log', '-1', '--format=%s')).toBe('third')
  }, 120000)

  it('fails a push without an upstream with git own message', async () => {
    await writeFile(join(repo, 'a.txt'), 'a\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'local only')
    await expect(service.push({ workspaceId: 'repo' }, signal())).rejects.toMatchObject({
      code: 'workspace-git/command-failed', details: { operation: 'push', detail: expect.stringMatching(/upstream|push destination/i) },
    })
  })

  it('fails the commit with git own output when a hook refuses it', async () => {
    await writeFile(join(repo, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\necho refused-by-hook >&2\nexit 1\n')
    await writeFile(join(repo, 'a.txt'), 'a\n')
    await service.stage({ ...request, paths: ['a.txt'] }, signal())
    await expect(service.commit({ ...request, message: 'feat: hooked' }, signal())).rejects.toMatchObject({
      code: 'workspace-git/command-failed', details: { operation: 'commit', detail: expect.stringContaining('refused-by-hook') },
    })
    await expect(run('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: repo })).rejects.toThrow()
  }, 120000)

  it('untracks a staged new file in a repository without commits', async () => {
    await writeFile(join(repo, 'first.txt'), 'first\n')
    const staged = await service.stage({ ...request, paths: ['first.txt'] }, signal())
    expect(staged.head).toBe('')
    expect(entry(staged, 'first.txt')).toMatchObject({ status: 'added', staged: 'added' })
    expect(entry(await service.unstage({ ...request, paths: ['first.txt'] }, signal()), 'first.txt')).toMatchObject({ status: 'untracked', unstaged: 'added' })
  }, 120000)

  it('stages and reverses one hunk of a file and leaves its other hunks alone', async () => {
    const body = (first: string, second: string): string =>
      'head\n' + first + '\n' + ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].join('\n') + '\n' + second + '\ntail\n'
    await writeFile(join(repo, 'a.txt'), body('one', 'five'))
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'a.txt'), body('ONE', 'FIVE'))
    const diff = await service.diff({ ...request, path: 'a.txt' }, signal())
    expect(diff.kind === 'text' ? diff.hunks.length : 0).toBe(2)

    // The first hunk alone goes to the index; the second stays in the working tree only.
    const staged = await service.stageHunks({ ...request, path: 'a.txt', hunks: [0] }, signal())
    expect(await git(repo, 'show', ':a.txt')).toBe(body('ONE', 'five').trimEnd())
    expect(await readFile(join(repo, 'a.txt'), 'utf8')).toBe(body('ONE', 'FIVE'))
    expect(entry(staged, 'a.txt')).toMatchObject({ status: 'modified', staged: 'modified', unstaged: 'modified' })

    // The second hunk joins the first in the index; the working tree is then fully staged.
    const complete = await service.stageHunks({ ...request, path: 'a.txt', hunks: [1] }, signal())
    expect(await git(repo, 'show', ':a.txt')).toBe(body('ONE', 'FIVE').trimEnd())
    expect(entry(complete, 'a.txt')).toMatchObject({ status: 'modified', staged: 'modified' })
    expect(entry(complete, 'a.txt')?.unstaged).toBeUndefined()
    await service.unstage({ ...request, paths: ['a.txt'] }, signal())

    // Reversing the second hunk on disk leaves the first in place and nothing staged.
    const reversed = await service.discardHunks({ ...request, path: 'a.txt', hunks: [1] }, signal())
    expect(await readFile(join(repo, 'a.txt'), 'utf8')).toBe(body('ONE', 'five'))
    expect(entry(reversed, 'a.txt')).toMatchObject({ status: 'modified', unstaged: 'modified' })
    expect(entry(reversed, 'a.txt')?.staged).toBeUndefined()
  }, 120000)

  it('refuses a hunk selection it cannot map to the diff', async () => {
    await writeFile(join(repo, 'a.txt'), 'one\ntwo\n')
    await git(repo, 'add', '-A')
    await git(repo, 'commit', '-q', '-m', 'base')
    await writeFile(join(repo, 'a.txt'), 'one\nTWO\n')
    await writeFile(join(repo, 'new.txt'), 'new\n')

    await expect(service.stageHunks({ ...request, path: 'new.txt', hunks: [0] }, signal())).rejects.toMatchObject({
      code: 'workspace-git/hunk-conflict', details: { reason: 'untracked' },
    })
    await expect(service.stageHunks({ ...request, path: 'a.txt', hunks: [0, 7] }, signal())).rejects.toMatchObject({
      code: 'workspace-git/hunk-conflict', details: { reason: 'unknown-hunk' },
    })
    await expect(service.stageHunks({ ...request, path: 'a.txt', hunks: [] }, signal())).rejects.toMatchObject({
      code: 'workspace-git/hunk-conflict', details: { reason: 'unknown-hunk' },
    })
    await expect(service.stageHunks({ ...request, path: 'missing.txt', hunks: [0] }, signal())).rejects.toMatchObject({ code: 'workspace-git/unknown-file' })
    expect(await git(repo, 'diff', '--cached', '--name-only')).toBe('')
  }, 120000)

  describe('commit draft', () => {
    /** Stubs for the optional services the draft reaches through `ctx.get`; the child is a scripted answer. */
    async function draftHarness(options: {
      text?: string
      stopReason?: SubagentResult['stopReason']
      diagnostic?: string
      agent?: boolean
      config?: Partial<Config>
    } = {}) {
      const host = new Context()
      await host.plugin(TestSubprocess)
      host.provide('workspaceRegistry', { list: () => [...workspaces] })
      const started: SubagentActivationSpec[] = []
      let disposed = 0
      const activation: SubagentActivation = {
        childId: 'child-1' as never,
        name: 'agent-1',
        result: Promise.resolve({
          output: options.stopReason !== undefined && options.stopReason !== 'completed' ? [] : [{ type: 'text', text: options.text ?? 'feat: add a\n\nBody.' }],
          stopReason: options.stopReason ?? 'completed',
          ...(options.diagnostic === undefined ? {} : { diagnostic: options.diagnostic }),
        }),
        dispose: async () => { disposed += 1 },
      }
      host.provide('subagents', {
        startActivation: async (spec: SubagentActivationSpec) => { started.push(spec); return activation },
      })
      host.provide('agents', { get: (id: string) => options.agent === false || id !== 'session-1' ? undefined : { id } })
      const defaults = { commitDraftEnabled: live(true), commitDraftPrompt: live(DEFAULT_COMMIT_DRAFT_PROMPT), commitDraftModel: live('') }
      const config: Config = { ...CONFIG, ...defaults, ...options.config }
      const service = new WorkspaceGit(host, config)
      return { host, service, started, disposed: () => disposed }
    }

    beforeEach(async () => {
      await writeFile(join(repo, 'a.txt'), 'a\n')
      await writeFile(join(repo, 'renamed.txt'), 'gone\n')
      await git(repo, 'add', '-A')
      await git(repo, 'commit', '-q', '-m', 'base')
      await writeFile(join(repo, 'a.txt'), 'a\nb\n')
      await git(repo, 'add', '-A')
      await git(repo, 'mv', 'renamed.txt', 'moved.txt')
    })

    it('drafts from the staged file list, patch, and branch through one no-tool child and disposes it', async () => {
      const { service, started, disposed } = await draftHarness({ text: '```\nfeat: rename and extend\n```\n' })

      expect(await service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal()))
        .toEqual({ message: 'feat: rename and extend', childSessionId: 'child-1' })

      expect(started).toHaveLength(1)
      const spec = started[0] as SubagentActivationSpec
      expect(spec).toMatchObject({ provider: 'spawn', label: 'workspace-git:commit-draft', delivery: 'caller', agentPreset: COMMIT_DRAFT_PRESET.id })
      expect(COMMIT_DRAFT_PRESET.plugins).toEqual([])
      const prompt = (spec.prompt[0] as { text: string }).text
      expect(prompt).toContain('Branch: ' + (await git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')))
      expect(prompt).toContain('renamed moved.txt (from renamed.txt)')
      expect(prompt).toContain('+b')
      expect(disposed()).toBe(1)
    }, 60000)

    it('cuts an oversized patch, names the cut, and keeps the file list whole', async () => {
      await writeFile(join(repo, 'big.txt'), Array.from({ length: 400 }, (_, i) => 'line ' + i + '\n').join(''))
      await git(repo, 'add', 'big.txt')
      const { service, started } = await draftHarness({ config: { commitDraftMaxPatchBytes: 2048 } })

      await service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())

      const prompt = (started[0]?.prompt[0] as { text: string }).text
      expect(prompt).toContain('added big.txt')
      expect(prompt).toContain('… (truncated)')
      expect(prompt).toContain('Staged patch:')
    }, 60000)

    it('refuses to draft when the feature is off, a service is missing, the Session has no Agent, or nothing is staged', async () => {
      const off = await draftHarness({ config: { commitDraftEnabled: live(false) } })
      await expect(off.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal()))
        .rejects.toMatchObject({ code: 'workspace-git/commit-draft-unavailable', details: { reason: 'disabled' } })
      const noAgent = await draftHarness({ agent: false })
      await expect(noAgent.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal()))
        .rejects.toMatchObject({ code: 'workspace-git/commit-draft-unavailable', details: { reason: 'no-agent' } })
      // A Host without the subagent and agent services names the missing service.
      const bareCtx = new Context()
      await bareCtx.plugin(TestSubprocess)
      bareCtx.provide('workspaceRegistry', { list: () => [...workspaces] })
      const bare = new WorkspaceGit(bareCtx, CONFIG)
      await expect(bare.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())).rejects.toMatchObject({
        code: 'workspace-git/commit-draft-unavailable', details: { reason: 'no-service' },
      })
      await git(repo, 'reset', '-q', 'HEAD')
      const staged = await draftHarness()
      await expect(staged.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal()))
        .rejects.toMatchObject({ code: 'workspace-git/nothing-staged' })
    }, 60000)

    it('reports a child that stopped without a message and still disposes it', async () => {
      const failed = await draftHarness({ stopReason: 'error', diagnostic: 'model unavailable' })
      await expect(failed.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())).rejects.toMatchObject({
        code: 'workspace-git/commit-draft-failed', details: { detail: 'error: model unavailable' },
      })
      const empty = await draftHarness({ text: '   ' })
      await expect(empty.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())).rejects.toMatchObject({ code: 'workspace-git/commit-draft-failed' })
      expect(failed.disposed()).toBe(1)
      expect(empty.disposed()).toBe(1)
    }, 60000)

    it('routes the drafting child to the configured provider/model and refuses a malformed route', async () => {
      const routed = await draftHarness({ config: { commitDraftModel: live('  openai/gpt-x  ') } })
      await routed.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())
      expect((routed.started[0] as SubagentActivationSpec).agentOptions).toEqual({ provider: 'openai', model: 'gpt-x' })

      const inherited = await draftHarness()
      await inherited.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())
      expect((inherited.started[0] as SubagentActivationSpec).agentOptions).toBeUndefined()

      for (const route of ['openai', '/gpt-x', 'openai/']) {
        const broken = await draftHarness({ config: { commitDraftModel: live(route) } })
        await expect(broken.service.draftCommit({ workspaceId: 'repo', sessionId: 'session-1' }, signal())).rejects.toMatchObject({
          code: 'workspace-git/commit-draft-unavailable', details: { reason: 'model' },
        })
      }
    }, 60000)

    it('registers the no-tool preset when the preset registry is mounted', async () => {
      const { host, service } = await draftHarness()
      const registered: PresetDefinition[] = []
      let unregistered = 0
      host.provide('agentPresets', { register: async (definition: PresetDefinition) => { registered.push(definition); return async () => { unregistered += 1 } } })
      const disposers: (() => Promise<void>)[] = []
      for await (const disposer of service[Service.init]()) disposers.push(disposer)
      expect(registered).toEqual([COMMIT_DRAFT_PRESET])
      for (const dispose of disposers) await dispose()
      expect(unregistered).toBe(1)
    })
  })

})

describe('selectHunks', () => {
  const header = 'diff --git a/a.txt b/a.txt\nindex 1111111..2222222 100644\n--- a/a.txt\n+++ b/a.txt\n'
  const first = '@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n'
  const second = '@@ -9,2 +9,2 @@\n nine\n-ten\n+TEN\n'

  it('keeps the file header and exactly the listed hunks in patch order', () => {
    expect(selectHunks(header + first + second, [1])).toBe(header + second)
    expect(selectHunks(header + first + second, [1, 0])).toBe(header + first + second)
    expect(selectHunks(header + first + second, [0, 0])).toBe(header + first)
  })

  it('answers undefined for a diff without hunks, an empty selection, or a position out of range', () => {
    expect(selectHunks('diff --git a/a.txt b/a.txt\n', [0])).toBeUndefined()
    expect(selectHunks(header + first, [])).toBeUndefined()
    expect(selectHunks(header + first, [1])).toBeUndefined()
    expect(selectHunks(header + first, [-1])).toBeUndefined()
    expect(selectHunks(header + first, [0.5])).toBeUndefined()
  })
})
