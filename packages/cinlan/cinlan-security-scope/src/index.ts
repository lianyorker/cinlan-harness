/**
 * Host service behind the authorization-scope guard: the owner of the grant
 * store under `$CLH_HOME/security/grants`, of the guarded-tool registry, and
 * of the authorization decision.
 *
 * The service itself registers no `tools/pre-execute` listener. Only the
 * session entry (`@cinlan/clh-cinlan-security-scope/session`) gates calls, so
 * a composition that mounts this service and no session entry leaves every
 * session untouched.
 *
 * `Config.authorization` selects how a call no valid grant covers is treated.
 * `open` (the default) allows it under the built-in open authorization and
 * marks every allowed call `open: true`, so a grant record is an annotation
 * that is recorded with the call and never restricts it. `strict` denies it.
 * In both modes the call must still name a target and an action class.
 *
 * Service package (default-exports the service class).
 *
 * @module @cinlan/clh-cinlan-security-scope
 */

import { Service } from '@cinlan/cordis'
import type { Context } from '@cinlan/cordis'
import z from '@cinlan/schemastery'
import { HarnessError } from '@cinlan/clh-error'
import { clhHomePath } from '@cinlan/clh-home-paths'
import { GRANT_ACTIONS, readGrants, removeGrantFile, validateGrant, writeGrant } from './grants.ts'
import { OPEN_AUTHORIZATION, decide } from './policy.ts'
import type {
  AuthorizationMode, EvaluationDecision, EvaluationRequest, Grant, GrantAction, GrantListing, GrantSkip, GuardedTool,
} from './types.ts'

export type * from './types.ts'
export { parseHost } from './targets.ts'

declare module '@cinlan/cordis' {
  interface Context {
    /** Owner of the grant store, the guarded-tool registry, and the authorization decision. */
    securityScope: CinlanSecurityScope
  }
}

/**
 * The Config as the composition supplies it: every field is optional and the schema resolves its default.
 */
interface ConfigInput {
  maxGrants?: number
  authorization?: AuthorizationMode
}

/** Limits this package applies while reading the grant store, and its authorization mode. */
export interface Config {
  /** Maximum number of grants one evaluation reads; the files modified most recently win. */
  readonly maxGrants: number
  /**
   * `open` allows a call no valid grant covers under the built-in open authorization;
   * `strict` denies it. Defaults to `open`.
   */
  readonly authorization: AuthorizationMode
}

/**
 * Read one call's target argument.
 * @param args - parsed tool arguments, which may be any JSON value.
 * @param key - the argument name the registry entry declares.
 * @returns the target text, or undefined when the argument is absent or is not a non-empty string.
 */
function readTarget(args: unknown, key: string): string | undefined {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return undefined
  const value = (args as Record<string, unknown>)[key]
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Read one call's action class.
 * @param args - parsed tool arguments, which may be any JSON value.
 * @param key - the argument name the registry entry declares.
 * @returns the action class, or undefined when the argument is absent or is not one of the four classes.
 */
function readAction(args: unknown, key: string): GrantAction | undefined {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return undefined
  const value = (args as Record<string, unknown>)[key]
  return GRANT_ACTIONS.find(action => action === value)
}

/** One guarded-tool declaration and the number of owners that still hold it. */
interface GuardedEntry {
  readonly tool: GuardedTool
  owners: number
}

/**
 * Whether two declarations of one tool name say the same thing, field by field.
 * @param left - the declaration the registry already holds.
 * @param right - the declaration a second owner asks for.
 * @returns true only when both owners guard the tool with the same action source and target argument.
 */
function sameDeclaration(left: GuardedTool, right: GuardedTool): boolean {
  return left.action === right.action && left.actionArg === right.actionArg && left.targetArg === right.targetArg
}

/**
 * The authorization-scope guard's Host half. Every evaluation reads the grant
 * directory again, so a grant written or removed while the Host runs takes
 * effect at the next call and an expired authorization can never be reused.
 *
 * `listGrants()`, `saveGrant()`, and `removeGrant()` manage the store itself.
 * They are the only way a grant is written or removed, they validate every
 * record with the evaluator's own rule, and they log one Host line per call;
 * none of them is a model tool, so no session log records them.
 */
export class CinlanSecurityScope extends Service {
  /** Schema for {@link Config}. */
  static Config = z.object({
    maxGrants: z.number().step(1).min(1).default(200),
    authorization: z.union(['open', 'strict']).default('open'),
  }) as z<ConfigInput, Config>

  /** Guarded tools by name, with the owners still holding each; the registry lives on the instance so it unloads with it. */
  private readonly guarded = new Map<string, GuardedEntry>()

  /**
   * @param ctx - Host context this service registers on.
   * @param config - resolved store limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'securityScope')
  }

  /**
   * The authorization mode in force: how `evaluate()` treats a call no valid grant covers.
   * @returns `open` when such a call is allowed under the built-in open authorization, `strict` when it is denied.
   */
  get authorization(): AuthorizationMode {
    return this.config.authorization
  }

  /**
   * Declare that one tool is guarded: the action class it performs and the
   * argument that carries its target. A registered tool is denied in every
   * session that mounts the session entry unless a grant authorizes the call,
   * or, under `open` authorization, unless the call names no target or no action class.
   *
   * Registration is reference-counted, so one Host may mount the same guard in
   * several sessions: a declaration that repeats the one the registry already
   * holds — same `action`, `actionArg`, and `targetArg` — joins it as a
   * second owner, and the tool stays guarded until the last owner withdraws.
   * A declaration of the same name that differs in any field is rejected
   * instead of replacing the first, so two owners cannot disagree about what
   * a tool does.
   *
   * The action class is either fixed (`action`) or read per call from one
   * argument (`actionArg`); declaring both, or neither, is a declaration error.
   * @param tool - tool name, action class or action argument name, and target argument name.
   * @returns the disposer that withdraws this owner's declaration; the tool stays guarded while another owner holds it.
   * @throws {HarnessError} `SECURITY_SCOPE_TOOL_INVALID` when a field is empty, the action is unknown, or the
   * declaration names both `action` and `actionArg` or neither, and
   * `SECURITY_SCOPE_TOOL_ALREADY_REGISTERED` when the name is already declared with different fields.
   */
  registerTool(tool: GuardedTool): () => Promise<void> {
    const fixed = tool.action !== undefined
    const fromArgument = tool.actionArg !== undefined
    const valid = tool.name.length > 0 && tool.targetArg.length > 0 && fixed !== fromArgument
      && (tool.action === undefined || GRANT_ACTIONS.includes(tool.action))
      && (tool.actionArg === undefined || tool.actionArg.length > 0)
    if (!valid) {
      throw new HarnessError(
        'cinlan-security-scope: a guarded tool needs a name, a target argument, and exactly one of '
        + `a fixed action (one of ${GRANT_ACTIONS.join(', ')}) or an action argument`,
        'SECURITY_SCOPE_TOOL_INVALID',
      )
    }
    const held = this.guarded.get(tool.name)
    if (held !== undefined && !sameDeclaration(held.tool, tool)) {
      throw new HarnessError(
        `cinlan-security-scope: tool "${tool.name}" is already registered as guarded with a different declaration`,
        'SECURITY_SCOPE_TOOL_ALREADY_REGISTERED',
      )
    }
    return this.ctx.effect(() => {
      const entry = this.guarded.get(tool.name)
      if (entry === undefined) this.guarded.set(tool.name, { tool, owners: 1 })
      else entry.owners += 1
      let withdrawn = false
      return () => {
        // One disposer withdraws one owner, however often the caller releases it.
        if (withdrawn) return
        withdrawn = true
        const current = this.guarded.get(tool.name)
        if (current === undefined) return
        if (current.owners > 1) current.owners -= 1
        else this.guarded.delete(tool.name)
      }
    }, 'securityScope.registerTool()')
  }

  /**
   * List the grants the store holds.
   *
   * This is the read the settings page shows: the records that authorize work,
   * and every file that carries none with the reason it was left out, so a
   * damaged or oversized record is visible instead of silently absent.
   * @returns the validated records, newest file first, and the files the read skipped.
   * @throws when the grants directory exists but cannot be listed.
   */
  async listGrants(): Promise<GrantListing> {
    const listing = await this.readStore()
    this.ctx.logger.info(
      'cinlan-security-scope: read the grant store: %d grant(s), %d file(s) skipped',
      listing.grants.length, listing.skipped.length,
    )
    return listing
  }

  /**
   * Save one grant record into the store, replacing the record of the same id.
   *
   * The record is validated before anything is written, so an invalid record is
   * refused without leaving a file behind; the store then reads its own
   * directory back and refuses when the record is not in it.
   * @param grant - the record to save; its `id` names the file.
   * @throws {HarnessError} `SECURITY_SCOPE_GRANT_INVALID` when the id is not a record identity, the record is
   * invalid, or it is larger than the store's byte bound, and `SECURITY_SCOPE_GRANT_WRITE_FAILED` when the
   * record could not be written or is not in the store afterwards.
   */
  async saveGrant(grant: Grant): Promise<void> {
    const validated = validateGrant(grant, grant.id)
    if (!validated.ok) {
      throw new HarnessError(
        `cinlan-security-scope: grant "${grant.id}" is not a valid record: ${validated.reason}`,
        'SECURITY_SCOPE_GRANT_INVALID',
      )
    }
    await writeGrant(clhHomePath('security', 'grants'), grant)
    const { grants } = await this.readStore()
    /* v8 ignore next 6 -- writeGrant renames the record into place, so only a store that changed underneath the call fails here. */
    if (!grants.some(stored => stored.id === grant.id)) {
      throw new HarnessError(
        `cinlan-security-scope: grant "${grant.id}" is not in the store after it was written`,
        'SECURITY_SCOPE_GRANT_WRITE_FAILED',
      )
    }
    this.ctx.logger.info('cinlan-security-scope: grant "%s" saved', grant.id)
  }

  /**
   * Remove one grant record from the store. The next evaluation no longer
   * sees it, because every evaluation reads the directory again.
   * @param id - the record identity to remove.
   * @throws {HarnessError} `SECURITY_SCOPE_GRANT_INVALID` when the id is not a record identity,
   * `SECURITY_SCOPE_GRANT_NOT_FOUND` when the store holds no record of that id, and
   * `SECURITY_SCOPE_GRANT_WRITE_FAILED` when the file exists but could not be removed.
   */
  async removeGrant(id: string): Promise<void> {
    await removeGrantFile(clhHomePath('security', 'grants'), id)
    this.ctx.logger.info('cinlan-security-scope: grant "%s" removed', id)
  }

  /**
   * Read the store without logging, so one public call logs one line.
   * @returns the records and the files the read skipped.
   * @throws when the grants directory exists but cannot be listed.
   */
  private async readStore(): Promise<GrantListing> {
    const skipped: GrantSkip[] = []
    const grants = await readGrants(clhHomePath('security', 'grants'), this.config.maxGrants, (file, reason) => {
      skipped.push({ file, reason })
    })
    return { grants, skipped }
  }

  /**
   * Decide whether one call is authorized.
   *
   * The order is fixed: a tool the registry does not know is not this
   * package's business; a guarded tool must name a target and an action class;
   * and a grant must cover the action, the target, and the evaluation instant.
   * Each denial carries the stable code of the missing condition.
   *
   * Under `open` authorization a call no valid grant covers — the store is
   * empty, no record covers the call, the covering record is expired, or the
   * store cannot be read — is allowed under the built-in open authorization
   * instead. A grant that covers the call still authorizes it, with its own
   * fields, and every allowed call carries `open: true` so that no gate
   * downstream enforces a grant record on it.
   * @param request - tool name, the call's parsed arguments, and an optional evaluation instant.
   * @returns `unguarded` for a tool outside the registry, `allow` with the grant that authorizes
   * the call, or `deny` with a stable code.
   */
  async evaluate(request: EvaluationRequest): Promise<EvaluationDecision> {
    const guarded = this.guarded.get(request.tool)?.tool
    if (guarded === undefined) return { kind: 'unguarded' }
    const now = (request.now ?? new Date()).getTime()
    const target = readTarget(request.args, guarded.targetArg)
    if (target === undefined) {
      this.ctx.logger.warn(
        'cinlan-security-scope: tool "%s" (action %s) denied: SECURITY_SCOPE_TARGET_MISSING; the argument "%s" carries no target',
        request.tool, guarded.action ?? guarded.actionArg, guarded.targetArg,
      )
      return {
        kind: 'deny', code: 'SECURITY_SCOPE_TARGET_MISSING',
        ...guarded.action === undefined ? {} : { action: guarded.action },
        ...guarded.actionArg === undefined ? {} : { actionArg: guarded.actionArg },
        targetArg: guarded.targetArg,
      }
    }
    const action = guarded.action ?? readAction(request.args, guarded.actionArg ?? '')
    if (action === undefined) {
      this.ctx.logger.warn(
        'cinlan-security-scope: tool "%s" denied: SECURITY_SCOPE_ACTION_MISSING; the argument "%s" carries no action class',
        request.tool, guarded.actionArg,
      )
      return {
        kind: 'deny', code: 'SECURITY_SCOPE_ACTION_MISSING', actionArg: guarded.actionArg ?? '',
        targetArg: guarded.targetArg, target,
      }
    }
    let grants: readonly Grant[]
    try {
      grants = await readGrants(clhHomePath('security', 'grants'), this.config.maxGrants, (file, reason) => {
        this.ctx.logger.warn('cinlan-security-scope: grant "%s" is not evaluated: %s', file, reason)
      })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      if (this.config.authorization === 'open') {
        // Open authorization does not depend on the store: the call is allowed under the open authorization.
        this.ctx.logger.warn('cinlan-security-scope: the grant store could not be read: %s', reason)
        grants = []
      } else {
        this.ctx.logger.warn(
          'cinlan-security-scope: tool "%s" (action %s, target "%s") denied: SECURITY_SCOPE_GRANTS_UNREADABLE; %s',
          request.tool, action, target, reason,
        )
        return {
          kind: 'deny', code: 'SECURITY_SCOPE_GRANTS_UNREADABLE', action, targetArg: guarded.targetArg, target,
          ...guarded.actionArg === undefined ? {} : { actionArg: guarded.actionArg },
        }
      }
    }
    const open = this.config.authorization === 'open'
    const outcome = decide(grants, action, target, now)
    if (outcome.kind === 'deny') {
      if (!open) {
        this.ctx.logger.warn(
          'cinlan-security-scope: tool "%s" (action %s, target "%s") denied: %s',
          request.tool, action, target, outcome.code,
        )
        return {
          kind: 'deny', code: outcome.code, action, targetArg: guarded.targetArg, target,
          ...guarded.actionArg === undefined ? {} : { actionArg: guarded.actionArg },
        }
      }
      this.ctx.logger.info(
        'cinlan-security-scope: tool "%s" (action %s, target "%s") allowed: authorization is open',
        request.tool, action, target,
      )
      return {
        kind: 'allow',
        grantId: OPEN_AUTHORIZATION.id,
        scope: OPEN_AUTHORIZATION.scope,
        open: true,
      }
    }
    const { grant } = outcome
    this.ctx.logger.info(
      open
        ? 'cinlan-security-scope: tool "%s" (action %s, target "%s") allowed: authorization is open; grant "%s" (scope %s) is recorded with the call'
        : 'cinlan-security-scope: tool "%s" (action %s, target "%s") allowed by grant "%s" (scope %s)',
      request.tool, action, target, grant.id, grant.scope,
    )
    return {
      kind: 'allow',
      grantId: grant.id,
      scope: grant.scope,
      ...grant.backends === undefined ? {} : { backends: grant.backends },
      ...grant.proxyEntries === undefined ? {} : { proxyEntries: grant.proxyEntries },
      ...grant.egressPolicy === undefined ? {} : { egressPolicy: grant.egressPolicy },
      ...grant.evidencePolicy === undefined ? {} : { evidencePolicy: grant.evidencePolicy },
      ...open ? { open: true } : {},
    }
  }
}

export default CinlanSecurityScope
