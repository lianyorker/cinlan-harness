/** The no-tool child preset and the default prompt of the commit draft; internal to the package, read through the service Config. */
import type { PresetDefinition } from '@cinlan/clh-agent-preset-registry'

/** The no-tool child preset the commit draft runs under, so the drafting model can only answer. */
export const COMMIT_DRAFT_PRESET: PresetDefinition = {
  id: 'workspace-git-commit-draft',
  name: 'Workspace git commit draft',
  description: 'A fresh child without tools that drafts a commit message for the staged changes and nothing else.',
  plugins: [],
}

/** Default commit-draft template; the settings page may replace it. `{stagedFiles}`, `{stagedPatch}`, and `{branch}` are filled in. */
export const DEFAULT_COMMIT_DRAFT_PROMPT = [
  'Write a commit message for the staged changes below.',
  'Reply with the commit message only: a subject line of at most 72 characters in the imperative mood,',
  'a blank line, and a short body when the changes need one. No code fences, no commentary.',
  '',
  'Branch: {branch}',
  'Staged files:',
  '{stagedFiles}',
  '',
  'Staged patch:',
  '{stagedPatch}',
].join('\n')
