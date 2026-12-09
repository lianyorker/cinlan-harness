/**
 * Preset-scoped tool-subset guard for the security-research presets.
 *
 * Mount it as a row of an Agent Preset. It installs two independent layers in
 * the preset's scope: `ctx.tools.restrict({ deny })` removes the denied names
 * from the tool catalog of every Agent composed from the preset, and
 * `ctx.tools.guard()` denies at execution every call whose name the allowlist
 * does not hold. The guard is evaluated after every `tools/pre-execute`
 * listener and cannot be overturned by a later listener, so a tool registered
 * in an Agent's own scope — which restrictions never mask — still fails.
 *
 * A restriction and a guard live in the scope they were registered in, and a
 * parent Agent's registrations do not reach a child Agent, so every preset of a
 * role must carry this row itself.
 *
 * Function plugin (named exports, no default export).
 *
 * @module @cinlan/clh-cinlan-security-preset
 */

import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import type {} from '@cinlan/clh-tools'
import { DEFAULT_ALLOWED_TOOLS, DEFAULT_DENY_TOOLS } from './names.ts'
import { resolveToolPolicy, toolDenial } from './validate.ts'
import type { ToolPolicy } from './types.ts'

export type { ToolPolicy } from './types.ts'
export { DEFAULT_ALLOWED_TOOLS, DEFAULT_DENY_TOOLS } from './names.ts'

/** Stable Loader identity. */
export const name = 'cinlan-security-preset'

/** The tool registry whose restriction and guard this row installs. */
export const inject = ['tools']

/** The row configuration after the schema resolved its defaults. */
export interface Config {
  /**
   * Tool names removed from every Agent of the preset, whether the Host plane
   * or a row of the preset itself offers them. The list feeds
   * `ctx.tools.restrict({ deny })`, so a denied name leaves the tool catalog
   * and the system prompt entirely. Defaults to {@link DEFAULT_DENY_TOOLS}.
   */
  readonly denyTools?: readonly string[]
  /**
   * The only tool names the guard admits. An empty list admits nothing, and a
   * name both lists hold stays denied. Defaults to
   * {@link DEFAULT_ALLOWED_TOOLS}.
   */
  readonly allowedTools?: readonly string[]
  /**
   * Whether `present` joins the allowlist. `present` declares any existing
   * file as a deliverable, which would copy a private file of this machine into
   * the Session log; it stays denied unless a deployment opts in. Defaults to
   * `false`.
   */
  readonly allowPresent?: boolean
}

/** The configuration as a composition supplies it: every field is optional and the schema resolves its default. */
interface ConfigInput {
  denyTools?: string[]
  allowedTools?: string[]
  allowPresent?: boolean
}

/** Runtime schema for {@link Config}. */
export const Config = z.object({
  denyTools: z.array(z.string()).default([...DEFAULT_DENY_TOOLS]),
  allowedTools: z.array(z.string()).default([...DEFAULT_ALLOWED_TOOLS]),
  allowPresent: z.boolean().default(false),
}) as z<ConfigInput, Config>

/**
 * Install the deny restriction and the allowlist guard in the mounting scope.
 * @param ctx - the preset row's context; both registrations are disposed with it.
 * @param config - the deny list, the allowlist, and the `present` opt-in.
 * @throws Error when the configuration is invalid, and the tool registry's own
 * error when the mounting context carries no scope.
 */
export function apply(ctx: Context, config: Config): void {
  const policy: ToolPolicy = resolveToolPolicy(config)
  const deny = new Set(policy.deny)
  const allow = new Set(policy.allow)
  ctx.effect(() => ctx.tools.restrict({ deny: policy.deny }), 'cinlan-security-preset.restrict')
  ctx.effect(
    () => ctx.tools.guard((execution) => {
      const tool = execution.name
      if (deny.has(tool) || !allow.has(tool)) return toolDenial(tool, policy)
      return undefined
    }),
    'cinlan-security-preset.guard',
  )
}
