/**
 * Load-time validation of one preset's tool policy and the model-facing text of
 * a denial.
 *
 * @module @cinlan/clh-cinlan-security-preset/src/validate
 */

import { RUN_CODE_NAME } from '@cinlan/clh-tools'
import type { ToolGuardDenial } from '@cinlan/clh-tools'
import { DEFAULT_ALLOWED_TOOLS, DEFAULT_DENY_TOOLS } from './names.ts'
import type { Config } from './index.ts'
import type { ToolPolicy } from './types.ts'

/** The tool `allowPresent` governs. */
export const PRESENT_TOOL_NAME = 'present'

/**
 * Reject a list whose names are empty or repeated, so a typo cannot silently
 * widen or narrow a preset.
 * @param field - the configuration field the list came from, named in the error.
 * @param names - the configured tool names.
 * @throws Error when a name is empty or whitespace, or when a name repeats.
 */
export function assertToolNames(field: string, names: readonly string[]): void {
  const seen = new Set<string>()
  for (const name of names) {
    if (name.trim() === '') throw new Error(`cinlan-security-preset: ${field} holds an empty tool name`)
    if (seen.has(name)) throw new Error(`cinlan-security-preset: ${field} names "${name}" more than once`)
    seen.add(name)
  }
}

/**
 * Resolve and validate the lists one preset applies. A direct `apply()` call
 * bypasses the schema's defaults, so an omitted field still takes its default
 * here.
 * @param config - the row configuration.
 * @returns the deny list and the allowlist the guard enforces.
 * @throws Error when a list holds an empty or repeated name, when either list
 * names the reserved PTC program entry, or when `allowedTools` names `present`
 * while `allowPresent` is off.
 */
export function resolveToolPolicy(config: Config): ToolPolicy {
  const denyTools = config.denyTools ?? DEFAULT_DENY_TOOLS
  const allowedTools = config.allowedTools ?? DEFAULT_ALLOWED_TOOLS
  assertToolNames('denyTools', denyTools)
  assertToolNames('allowedTools', allowedTools)
  for (const [field, names] of [['denyTools', denyTools], ['allowedTools', allowedTools]] as const) {
    if (names.includes(RUN_CODE_NAME)) {
      throw new Error(`cinlan-security-preset: ${field} must not name the reserved PTC program entry "${RUN_CODE_NAME}"; `
        + 'a preset mounts no PTC root, and the guard denies the name through the allowlist')
    }
  }
  const allowPresent = config.allowPresent ?? false
  if (!allowPresent && allowedTools.includes(PRESENT_TOOL_NAME)) {
    throw new Error(`cinlan-security-preset: allowedTools names "${PRESENT_TOOL_NAME}" while allowPresent is off; `
      + 'set allowPresent: true to admit it')
  }
  const allow = [...allowedTools]
  if (allowPresent && !allow.includes(PRESENT_TOOL_NAME)) allow.push(PRESENT_TOOL_NAME)
  return { deny: [...denyTools], allow }
}

/**
 * The denial the guard returns for one call: what the role may call instead,
 * and what to do when the work needs more.
 * @param tool - the tool the model called.
 * @param policy - the lists this preset enforces.
 * @returns the model-facing reason and its structured error identity.
 */
export function toolDenial(tool: string, policy: ToolPolicy): ToolGuardDenial {
  const allowed = policy.allow.length === 0
    ? 'This role may call no tool at all.'
    : `This role may call only: ${[...policy.allow].sort().join(', ')}.`
  return {
    reason: `Tool "${tool}" is not available to this security-research role. ${allowed} `
      + 'Run a command against an authorized target with security_exec; for anything else, report the limitation instead of retrying.',
    info: { name: 'SecurityPresetToolDeniedError', code: 'SECURITY_PRESET_TOOL_NOT_ALLOWED' },
  }
}
