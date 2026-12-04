#!/usr/bin/env node
/**
 * Whitelist circuit-breaker for upstream file edits.
 *
 * Compares the working tree (committed + unstaged + untracked) against the
 * pinned fork anchor `clh-forkbase` — the last reviewed and accepted tree
 * state, re-pointed deliberately after every upstream sync. Anything that
 * differs from the anchor outside Cinlan-owned prefixes must be registered
 * in `docs/dev/upstream-touch-allowlist.txt`; deletions need a `D <path>`
 * entry. Files under Cinlan-owned prefixes are always free.
 *
 * Exit 1 on any violation. `!`-prefixed allowlist entries pass but warn.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const ALLOWLIST = join(ROOT, 'docs/dev/upstream-touch-allowlist.txt')
const BASELINE_TAG = 'clh-forkbase'
const BASELINE_COMMIT = 'a91c191bfa0c653c9b6332350fd4fd0c716dd164'

/** Prefixes Cinlan-owned additions may live under without registration. */
const OWNED_PREFIXES = [
  'docs/dev/',
  'scripts/cinlan/',
  'packages/cinlan',
  'packages/bundle/cinlan-',
]

function git(...args) {
  // `core.quotePath=false` keeps non-ASCII paths literal. Git otherwise escapes
  // them as `"\345\267\256..."`, which defeats both the owned-prefix test and
  // the allowlist match for every Cinlan document whose name is Chinese.
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function baseline() {
  try {
    git('rev-parse', '--verify', `refs/tags/${BASELINE_TAG}`)
    return BASELINE_TAG
  } catch { return BASELINE_COMMIT }
}

/** One allowlist record: exact path or directory prefix, plus the flagged marker. */
function parseAllowlist() {
  const entries = []
  for (const raw of readFileSync(ALLOWLIST, 'utf8').split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const [pathPart] = line.split(/\s+#/)
    const flagged = pathPart.startsWith('!')
    const bare = (flagged ? pathPart.slice(1) : pathPart).trim()
    // `D <path>` registers an intentional upstream-file deletion; plain
    // entries cover modifications and out-of-prefix additions.
    const deletion = bare.startsWith('D ')
    const path = (deletion ? bare.slice(2) : bare).trim()
    if (path === '') continue
    entries.push({ path, flagged, deletion, directory: !deletion && path.endsWith('/') })
  }
  return entries
}

function match(entries, path, deletion = false) {
  return entries.find(entry => entry.deletion === deletion
    && (entry.directory ? path.startsWith(entry.path) : path === entry.path))
}

const base = baseline()
const changed = git('diff', '--name-status', `${base}`, '--')
  .split('\n').map(line => line.trim()).filter(Boolean)
const untracked = git('ls-files', '--others', '--exclude-standard')
  .split('\n').map(line => line.trim()).filter(Boolean)

const entries = existsSync(ALLOWLIST) ? parseAllowlist() : []
const violations = []
const flagged = []

for (const line of changed) {
  const [status, ...rest] = line.split('\t')
  const path = rest[rest.length - 1]
  if (status.startsWith('D')) {
    const entry = match(entries, path, true)
    if (entry === undefined) violations.push(`deleted upstream file: ${path}`)
    else if (entry.flagged) flagged.push(path)
    continue
  }
  // An addition is not an upstream edit. It only has to respect the owned
  // prefixes — and it must be judged the same way whether it is still
  // untracked or already staged, or every new Cinlan document would pass
  // `git status` and then fail the pre-commit run that stages it.
  if (status.startsWith('A')) {
    if (OWNED_PREFIXES.some(prefix => path.startsWith(prefix))) continue
    if (match(entries, path) !== undefined) continue
    violations.push(`new file outside Cinlan-owned paths: ${path}`)
    continue
  }
  // Modifications inside Cinlan-owned prefixes are as free as additions
  // there — the anchor guards upstream files, not our own packages.
  if (OWNED_PREFIXES.some(prefix => path.startsWith(prefix))) continue
  const entry = match(entries, path)
  if (entry === undefined) violations.push(`modified upstream file not in allowlist: ${path}`)
  else if (entry.flagged) flagged.push(path)
}

for (const path of untracked) {
  if (OWNED_PREFIXES.some(prefix => path.startsWith(prefix))) continue
  if (match(entries, path) !== undefined) continue
  violations.push(`new file outside Cinlan-owned paths: ${path}`)
}

if (flagged.length > 0) {
  console.warn(`verify-upstream-untouched: WARNING ${flagged.length} flagged entr${flagged.length === 1 ? 'y' : 'ies'} (scope-expansion, pending YG confirmation):`)
  for (const path of flagged) console.warn(`  ! ${path}`)
}
if (violations.length > 0) {
  console.error(`verify-upstream-untouched: ${violations.length} violation(s) vs ${base}:`)
  for (const line of violations) console.error(`  ${line}`)
  process.exit(1)
}
console.log(`verify-upstream-untouched: clean vs ${base} (${changed.length} registered change(s), ${untracked.length} new file(s))`)
