/**
 * Acceptance smoke for the read-only Git slice: boot a bare Cordis tree with the
 * real subprocess provider plus this Git provider, then read status/diff/log of
 * the repository containing the current directory.
 *
 * Run from the repository root:
 *   node_modules/.bin/tsx packages/cinlan/cinlan-git-local/scripts/smoke-status.mts
 *
 * It is a receipt, not a test: it prints what it observed and exits non-zero on
 * the first failure, so a CI job can consume it later.
 */
import { Context } from '@deepseek-ai/cordis'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import LocalGitRuntime from '../src/index.ts'

const ctx = new Context()
await ctx.plugin(LocalSubprocessRuntime)
await ctx.plugin(LocalGitRuntime, {
  executable: 'git',
  maxOutputBytes: 4 * 1024 * 1024,
  maxLogEntries: 5,
  graceMs: 5000,
})

const repository = await ctx.git.resolveRepository({ path: process.cwd() })
console.log('repository:', repository.root)
console.log('head:', repository.head ?? '(unborn)')

const status = await ctx.git.status(repository)
console.log('status:', JSON.stringify(status))

const diff = await ctx.git.diff({ repository, maxBytes: 4096 })
console.log('diff bytes:', diff.text.length, 'truncated:', diff.truncated)

const log = await ctx.git.log({ repository, limit: 3 })
console.log('log entries:', log.length)
for (const entry of log) console.log('  ', entry.hash.slice(0, 12), entry.subject)

await ctx.fiber.dispose()
