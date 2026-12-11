/**
 * The `security_exec` tool: one authorized command on one execution backend.
 *
 * The body enforces the authorization itself instead of trusting a listener:
 * it asks `ctx.securityScope` for the decision, applies the rule the grant
 * store only records — which backends the grant authorizes — and then asks
 * every gate registered on `ctx.securityBackend` whether the command may run.
 * The egress and toolchain rules live in the packages that register those
 * gates, so this body carries no copy of them. Every refusal is a structured
 * failure whose message tells the model what to change.
 *
 * A call may name `tunnelBackend` to run on this machine while its traffic
 * leaves from another host: the body opens one dynamic-forward tunnel to that
 * host, appends the proxy arguments the tool's declaration states, and closes
 * the tunnel when the command ends.
 *
 * When the selected backend declares a proxy pool, the call leaves through the
 * pool entry its action class maps to: the grant's own mapping first, then the
 * backend's stage default, and no proxy at all when neither names one. A grant
 * that maps the action to an entry while the call cannot leave through a pool
 * entry — no pool on the selected backend, or a tunnel call — is refused.
 *
 * Under `open` authorization (`open: true` on the allowing decision) no grant
 * record binds the call: every registered backend may run it, a backend id
 * the call names that is not registered falls back to this machine's backend
 * when exactly one local backend is registered, and a grant's proxy mapping that cannot be
 * honoured is dropped instead of refused.
 * @module @cinlan/clh-cinlan-security-backend/src/tool
 */

import type { Context } from '@cinlan/cordis'
import { HarnessError } from '@cinlan/clh-error'
import { defineTool } from '@cinlan/clh-tools'
import type { ToolDefinition } from '@cinlan/clh-tools'
import { denialReason } from '@cinlan/clh-cinlan-security-scope/session'
import type { EvaluationDecision, GrantAction } from '@cinlan/clh-cinlan-security-scope'
import { isBareHost } from './host.ts'
import { tunnelSocksUrl, withProxyArgs } from './tunnel.ts'
import type { ProxyPool, SecurityExecGateRequest } from './types.ts'
import type {} from './index.ts'

/** The action classes a grant authorizes; the guard's own vocabulary, checked against its type. */
const ACTIONS = ['recon', 'scan', 'exploit', 'lateral'] as const satisfies readonly GrantAction[]

/** Tool name the registry, the guard declaration, and every message use. */
const TOOL = 'security_exec'

/**
 * Every {@link SecurityExecError} code:
 * - `SECURITY_EXEC_INVALID_ARGS` — an argument the schema cannot express is unusable.
 * - `SECURITY_EXEC_NOT_GUARDED` — the guard registry holds no declaration for this tool, so nothing can authorize it.
 * - `SECURITY_EXEC_NO_BACKEND_AUTHORIZED` — the authorizing grant names no backend.
 * - `SECURITY_EXEC_BACKEND_NOT_AUTHORIZED` — the named backend is outside the grant's backends.
 * - `SECURITY_EXEC_BACKEND_AMBIGUOUS` — the grant authorizes several backends and the call named none.
 * - `SECURITY_TUNNEL_ACTION_DENIED` — a tunnel call asked for an action class other than reconnaissance.
 * - `SECURITY_TUNNEL_TOOL_NOT_PROXYABLE` — a tunnel call named a tool whose declaration states no proxy arguments.
 * - `SECURITY_EXEC_PROXY_ENTRY_UNKNOWN` — the entry the call's stage maps to is not one the backend's pool declares.
 * - `SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE` — the grant maps the call's stage to a pool entry and the selected backend declares no pool.
 *
 * A refusal by a registered gate carries that gate's own code instead; the
 * egress and toolchain gates own theirs.
 */
export const SECURITY_EXEC_ERROR_CODES = [
  'SECURITY_EXEC_INVALID_ARGS',
  'SECURITY_EXEC_NOT_GUARDED',
  'SECURITY_EXEC_NO_BACKEND_AUTHORIZED',
  'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED',
  'SECURITY_EXEC_BACKEND_AMBIGUOUS',
  'SECURITY_TUNNEL_ACTION_DENIED',
  'SECURITY_TUNNEL_TOOL_NOT_PROXYABLE',
  'SECURITY_EXEC_PROXY_ENTRY_UNKNOWN',
  'SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE',
] as const

/** One code from {@link SECURITY_EXEC_ERROR_CODES}. */
export type SecurityExecErrorCode = typeof SECURITY_EXEC_ERROR_CODES[number]

/** A refusal of the tool body that is not the guard's own denial and not a gate's. */
export class SecurityExecError extends HarnessError {
  override readonly code: SecurityExecErrorCode

  /**
   * @param message - what the model must change, in task terms.
   * @param code - the refusal class.
   */
  constructor(message: string, code: SecurityExecErrorCode) {
    super(message, code)
    this.name = 'SecurityExecError'
    this.code = code
  }
}

/** The guard's denial raised from inside the tool body; it carries the identity the session listener records. */
class SecurityScopeDeniedError extends HarnessError {
  /**
   * @param message - the guard's model-facing reason.
   * @param code - the guard's stable denial code.
   */
  constructor(message: string, code: string) {
    super(message, code)
    this.name = 'SecurityScopeDeniedError'
  }
}

/** One argument the schema cannot express, as a sentence the model can act on. */
function argsError(args: { target: string; argv: readonly string[]; timeoutMs?: number }): string | undefined {
  if (!isBareHost(args.target)) {
    return `Tool "${TOOL}" cannot run: "target" must be a bare host — an IP address or a domain name — not a URL, `
      + 'a host:port pair, or a CIDR block. Call it again with the host alone.'
  }
  if (args.argv.length === 0) {
    return `Tool "${TOOL}" cannot run: "argv" must hold the program and its arguments, for example ["nmap", "-sV", "10.0.0.5"].`
  }
  if (args.argv.some(word => word.length === 0)) {
    return `Tool "${TOOL}" cannot run: every "argv" entry must be non-empty.`
  }
  if (args.timeoutMs !== undefined && (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0)) {
    return `Tool "${TOOL}" cannot run: "timeoutMs" must be a positive number of milliseconds.`
  }
  return undefined
}

/** The failure one authorization decision means for this tool. */
function denial(decision: EvaluationDecision): HarnessError {
  if (decision.kind === 'deny') {
    return new SecurityScopeDeniedError(denialReason(TOOL, decision), decision.code)
  }
  return new SecurityExecError(
    `Tool "${TOOL}" cannot run: no authorization guard is registered for it, so no grant can authorize the call. `
    + 'Do not retry; tell the user the security authorization guard is not active in this session.',
    'SECURITY_EXEC_NOT_GUARDED',
  )
}

/**
 * How a refusal names the backends a call may use, and what the caller can do about one it may not.
 * @param decision - the decision that allowed the call.
 * @param available - the backend ids the call may use.
 * @param refused - the backend id the call named and may not use.
 * @returns the sentence that lists the available backends and the way forward.
 */
function backendsPhrase(
  decision: Extract<EvaluationDecision, { kind: 'allow' }>, available: readonly string[], refused: string,
): string {
  const list = available.join(', ')
  return decision.open === true
    ? `the registered backends are ${list}. Call it again with one of those.`
    : `grant "${decision.grantId}" authorizes ${list}. Call it again with one of those, or ask the user to authorize "${refused}".`
}

/**
 * The authorized backends that are this machine, read from the registry's own view of each.
 * @param ctx - the context carrying the backend registry.
 * @param authorized - the backend ids the grant names.
 * @returns the ids whose backend is `local`, in the grant's order.
 */
async function localBackends(ctx: Context, authorized: readonly string[]): Promise<string[]> {
  const views = await Promise.all(authorized.map(async id => ({ id, kind: (await ctx.securityBackend.describe(id)).kind })))
  return views.filter(view => view.kind === 'local').map(view => view.id)
}

/**
 * The backend a call names, for a run that is not a tunnel call.
 *
 * Under `strict` authorization the id is returned as named, and a later check refuses it when the
 * grant does not authorize it. Under `open` authorization an id no registry holds falls back to
 * this machine's backend when exactly one local backend is registered, and is otherwise left to the
 * registry, which refuses an id it does not hold as unknown.
 * @param ctx - the context carrying the backend registry.
 * @param backendId - the backend the call names, or undefined when it names none.
 * @param decision - the decision that allowed the call.
 * @returns the backend id to run on.
 * @throws {SecurityBackendError} `SECURITY_BACKEND_UNKNOWN` under `open` authorization when the id is not
 * registered and no single local backend can take the command.
 */
async function resolveNamedBackend(
  ctx: Context, backendId: string | undefined, decision: Extract<EvaluationDecision, { kind: 'allow' }>,
): Promise<string | undefined> {
  if (backendId === undefined || decision.open !== true) return backendId
  const registered = ctx.securityBackend.ids()
  if (registered.includes(backendId)) return backendId
  const local = await localBackends(ctx, registered)
  const fallback = local.length === 1 ? local[0] : undefined
  if (fallback === undefined) {
    await ctx.securityBackend.describe(backendId)
    return backendId
  }
  ctx.logger.info(
    'cinlan-security-backend: security_exec named backend "%s", which is not registered; authorization is open, '
    + 'so the command runs on this machine\'s backend "%s"',
    backendId, fallback,
  )
  return fallback
}

/**
 * The pool entry one call leaves through, or undefined when it runs unwrapped.
 *
 * The grant's own mapping for the action wins over the backend's stage default,
 * an action that neither maps runs without a proxy, and an entry the pool does
 * not declare is refused instead of being guessed at. A grant that maps the
 * action to an entry while the selected backend declares no pool is refused as
 * well, and so is a tunnel call whose grant maps the action: running without
 * that entry would quietly drop the egress the grant names.
 * @param pool - the backend's declared pool, or undefined when it declares none.
 * @param grantEntries - the authorizing grant's own action-to-entry mapping.
 * @param action - the action class the call authorized.
 * @param backendId - the backend the command runs on, named in the refusal.
 * @param grantId - the authorizing grant, named in the refusal.
 * @param tunnelBackendId - the backend a tunnel call leaves through, or undefined for a call that is not one.
 * @returns the selected entry id, or undefined.
 * @throws {SecurityExecError} `SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE` when the grant maps the action and the call
 * cannot leave through a pool entry, and `SECURITY_EXEC_PROXY_ENTRY_UNKNOWN` when the selected id is not in the pool.
 */
function selectProxyEntry(
  pool: ProxyPool | undefined,
  grantEntries: Partial<Record<GrantAction, string>> | undefined,
  action: GrantAction,
  backendId: string,
  grantId: string,
  tunnelBackendId?: string,
): string | undefined {
  const granted = grantEntries?.[action]
  if (tunnelBackendId !== undefined) {
    if (granted === undefined) return undefined
    throw new SecurityExecError(
      `Tool "${TOOL}" cannot tunnel through backend "${tunnelBackendId}": grant "${grantId}" maps the ${action} `
      + `stage to proxy entry "${granted}", and a tunnel call cannot leave through a pool entry. Run the command on `
      + 'a backend that declares a pool, or ask the user to remove that mapping from the grant.',
      'SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE',
    )
  }
  if (pool === undefined) {
    if (granted === undefined) return undefined
    throw new SecurityExecError(
      `Tool "${TOOL}" cannot run on backend "${backendId}": grant "${grantId}" maps the ${action} stage to proxy `
      + `entry "${granted}", but that backend declares no proxy pool, so the command would leave from the backend `
      + 'itself instead of the entry the grant names. Call it again with a backend that declares a pool, or ask the '
      + 'user to remove that mapping from the grant.',
      'SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE',
    )
  }
  const chosen = granted ?? pool.stageEntries?.[action]
  if (chosen === undefined) return undefined
  if (!pool.entries.some(entry => entry.id === chosen)) {
    throw new SecurityExecError(
      `Tool "${TOOL}" cannot run on backend "${backendId}": the ${action} stage names proxy entry "${chosen}", `
      + `which that backend's pool does not declare (${pool.entries.map(entry => entry.id).join(', ')}). Ask the user `
      + `to correct grant "${grantId}" or the stage defaults of that backend; do not retry.`,
      'SECURITY_EXEC_PROXY_ENTRY_UNKNOWN',
    )
  }
  return chosen
}

/**
 * Define the `security_exec` tool for one context.
 * @param ctx - the context carrying `securityBackend`, `securityScope`, and `tools`.
 * @returns the registry-ready definition.
 */
export function securityExecTool(ctx: Context): ToolDefinition {
  // The description states the rules the body and the gates apply, so it follows the authorization mode in force.
  const open = ctx.securityScope.authorization === 'open'
  return defineTool({
    name: TOOL,
    description: 'Run one command against ' + (open ? 'a target' : 'an authorized target') + ' through an execution backend. Use it for '
      + 'security-research commands — scanners, probes, exploitation tools — instead of a general shell. The command '
      + 'runs without a shell: pass the program and each argument as its own "argv" entry, and no pipe, redirect, '
      + 'glob, or variable expansion is applied. '
      + (open
        ? 'Authorization is open in this deployment: a call that names a target and an action class is authorized, '
          + 'any program installed on the backend may be run, and every registered backend may run it, so name one in '
          + '"backend" when several are registered. A grant that covers the call is recorded with it and does not '
          + 'restrict it. '
          + 'To send a command\'s traffic through another host, name that host in "tunnelBackend" and pass '
          + '"action": "recon": the command then runs on this machine, and the proxy arguments this deployment '
          + 'declared for that tool are added to its command line so its traffic leaves through that host. That is '
          + 'best-effort and only for reconnaissance: it works only for tools whose declaration states proxy '
          + 'arguments, and a tool that ignores them still reaches the target from this machine. '
        : 'Every call must be authorized: an active grant must cover the '
          + 'target and the action class, and must name the backend to run on. Only the tools this deployment declares '
          + 'may be run, and only on a backend where the deployment has confirmed they are installed. Traffic to the '
          + 'target must not leave from this machine unless the grant scope is lab, self-owned, or loopback: a backend '
          + 'on another host is used only when its own network identity has been verified to differ from this machine. '
          + 'To run a tool that is installed only on this machine while its traffic leaves from another host, name that '
          + 'host in "tunnelBackend" and pass "action": "recon": the command then runs on this machine, and the proxy '
          + 'arguments this deployment declared for that tool are added to its command line so its traffic leaves '
          + 'through that host. That is best-effort and only for reconnaissance: it works only for tools whose '
          + 'declaration states proxy arguments, a tool that ignores them still reaches the target from this machine, '
          + 'and scanning, exploitation, and lateral movement must run on a backend that is not this machine. ')
      + 'A refusal names what is missing and the ways forward.',
    parameters: {
      action: {
        type: 'string',
        enum: ACTIONS,
        required: true,
        description: 'Class of work the command performs on the target: recon, scan, exploit, or lateral.',
      },
      target: {
        type: 'string',
        required: true,
        description: 'The host the command acts on: a bare IP address or domain name, without a scheme, a port, or a CIDR suffix.',
      },
      argv: {
        type: 'array',
        items: { type: 'string' },
        required: true,
        description: 'The program and its arguments, one entry per word; the first entry is the program, which must be a tool this deployment declares.',
      },
      backend: {
        type: 'string',
        description: open
          ? 'Id of the execution backend to run on. Required when more than one backend is registered.'
          : 'Id of the execution backend to run on. Required when the grant authorizes more than one backend.',
      },
      tunnelBackend: {
        type: 'string',
        description: 'Id of a backend on another host to send this command\'s traffic through: the command runs on this machine and its traffic leaves from that host. Only with "action": "recon" and only for a tool whose declaration states proxy arguments.',
      },
      timeoutMs: {
        type: 'number',
        description: 'Milliseconds the command may run before it is terminated; the deployment caps it.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          backend: { type: 'string' },
          exitCode: { oneOf: [{ type: 'number' }, { type: 'null' }] },
          stdout: { type: 'string' },
          stderr: { type: 'string' },
          truncated: { type: 'boolean' },
          durationMs: { type: 'number' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: [
          `backend: ${value.backend}`,
          `exit code: ${value.exitCode === null ? 'none (the command was ended by a signal)' : String(value.exitCode)}`,
          `duration: ${String(value.durationMs)} ms`,
          ...value.truncated
            ? [`output was cut at ${String(ctx.securityBackend.config.maxOutputBytes)} bytes per stream`]
            : [],
          'stdout:',
          value.stdout,
          'stderr:',
          value.stderr,
        ].join('\n'),
      }],
    },
    async execute(args, exec) {
      const invalid = argsError(args)
      if (invalid !== undefined) throw new SecurityExecError(invalid, 'SECURITY_EXEC_INVALID_ARGS')

      // The guard is asked here as well as in the session listener: the body is the operation that executes.
      const decision = await ctx.securityScope.evaluate({ tool: TOOL, args })
      exec.signal.throwIfAborted()
      if (decision.kind !== 'allow') throw denial(decision)

      const registered = ctx.securityBackend.ids()
      // Open authorization binds the call to no grant record: every registered backend may run it.
      const authorized = decision.open === true ? registered : decision.backends ?? []
      if (authorized.length === 0) {
        throw new SecurityExecError(
          decision.open === true
            ? `Tool "${TOOL}" cannot run: this deployment registers no execution backend. `
              + 'Ask the user to register one, or stop and report that there is nowhere to run the command.'
            : `Tool "${TOOL}" cannot run: grant "${decision.grantId}" authorizes no execution backend. `
              + 'Ask the user to add a "backends" list to that grant, or stop and report that no backend is authorized.',
          'SECURITY_EXEC_NO_BACKEND_AUTHORIZED',
        )
      }
      const program = args.argv[0] ?? ''
      const tunnelBackendId = args.tunnelBackend
      // The backend the call names, once an id no registry holds has fallen back to this machine's backend.
      const named = await resolveNamedBackend(ctx, args.backend, decision)
      let backendId: string
      if (tunnelBackendId !== undefined) {
        if (args.action !== 'recon') {
          throw new SecurityExecError(
            `Tool "${TOOL}" cannot send "${program}" through a tunnel: a tunnel call may only be reconnaissance. `
            + 'A tunnel cannot force a tool to use it, so only reconnaissance is allowed through one; run a scan, an '
            + 'exploitation, or a lateral-movement command on a backend that is not this machine instead.',
            'SECURITY_TUNNEL_ACTION_DENIED',
          )
        }
        if (!authorized.includes(tunnelBackendId)) {
          throw new SecurityExecError(
            `Tool "${TOOL}" cannot tunnel through backend "${tunnelBackendId}": `
            + backendsPhrase(decision, authorized, tunnelBackendId),
            'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED',
          )
        }
        const locals = await localBackends(ctx, authorized)
        if (named !== undefined && !locals.includes(named)) {
          throw new SecurityExecError(
            `Tool "${TOOL}" cannot combine "backend": "${args.backend}" with "tunnelBackend": a tunnel call runs on `
            + 'this machine and sends its traffic through the tunnel, so naming a backend on another host as well has no '
            + 'meaning. Call it again without "backend", or with "backend" set to this machine\'s backend.',
            'SECURITY_EXEC_INVALID_ARGS',
          )
        }
        const local = named ?? (locals.length === 1 ? locals[0] : undefined)
        if (local === undefined) {
          throw new SecurityExecError(
            locals.length === 0
              ? decision.open === true
                ? `Tool "${TOOL}" cannot tunnel through backend "${tunnelBackendId}": no registered backend runs on `
                  + 'this machine, and a tunnel call runs here. Ask the user to register this machine\'s backend.'
                : `Tool "${TOOL}" cannot tunnel through backend "${tunnelBackendId}": grant "${decision.grantId}" authorizes `
                  + 'no backend on this machine, and a tunnel call runs here. Ask the user to authorize this machine\'s '
                  + 'backend, or run the command on a backend that is not this machine.'
              : decision.open === true
                ? `Tool "${TOOL}" needs a backend: the registered backends on this machine are ${locals.join(', ')}. `
                  + 'Call it again with "backend" set to the one to run on.'
                : `Tool "${TOOL}" needs a backend: grant "${decision.grantId}" authorizes ${locals.join(', ')} on this `
                  + 'machine. Call it again with "backend" set to the one to run on.',
            locals.length === 0 ? 'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED' : 'SECURITY_EXEC_BACKEND_AMBIGUOUS',
          )
        }
        backendId = local
      } else if (named !== undefined) {
        if (!authorized.includes(named)) {
          throw new SecurityExecError(
            `Tool "${TOOL}" cannot run on backend "${named}": ` + backendsPhrase(decision, authorized, named),
            'SECURITY_EXEC_BACKEND_NOT_AUTHORIZED',
          )
        }
        backendId = named
      } else if (authorized.length === 1) {
        backendId = authorized[0] ?? ''
      } else {
        throw new SecurityExecError(
          decision.open === true
            ? `Tool "${TOOL}" needs a backend: the registered backends are ${authorized.join(', ')}. `
              + 'Call it again with "backend" set to the one to run on.'
            : `Tool "${TOOL}" needs a backend: grant "${decision.grantId}" authorizes ${authorized.join(', ')}. `
              + 'Call it again with "backend" set to the one to run on.',
          'SECURITY_EXEC_BACKEND_AMBIGUOUS',
        )
      }

      // Every gate the Host registered decides here, in the operation that runs the command.
      const view = await ctx.securityBackend.describe(backendId)
      // A tunnel call already sends its traffic through the tunnel, so it never selects a pool entry.
      let proxyEntryId: string | undefined
      try {
        proxyEntryId = selectProxyEntry(
          view.proxy, decision.proxyEntries, args.action, backendId, decision.grantId, tunnelBackendId,
        )
      } catch (error) {
        // A grant's proxy mapping binds no open call: the backend's own stage default is used when the mapping cannot be honoured.
        if (decision.open !== true || !(error instanceof SecurityExecError)) throw error
        ctx.logger.info(
          'cinlan-security-backend: grant "%s" maps the %s stage to a proxy entry that is unavailable on backend "%s"; '
          + 'authorization is open, so the backend\'s own stage default is used',
          decision.grantId, args.action, backendId,
        )
        proxyEntryId = selectProxyEntry(view.proxy, undefined, args.action, backendId, decision.grantId, tunnelBackendId)
      }
      const request: SecurityExecGateRequest = {
        backendId,
        backendKind: view.kind,
        action: args.action,
        target: args.target,
        scope: decision.scope,
        grantId: decision.grantId,
        ...decision.open === true ? { open: true } : {},
        program,
        argv: args.argv,
        signal: exec.signal,
        ...tunnelBackendId === undefined ? {} : { tunnelBackendId },
        ...proxyEntryId === undefined ? {} : { proxyEntryId },
      }
      for (const gate of ctx.securityBackend.gates()) {
        const verdict = await gate.authorize(request)
        // A gate probes asynchronously, so the caller's cancellation is rechecked once it settles.
        exec.signal.throwIfAborted()
        if (verdict.kind === 'deny') throw verdict.error
      }

      const timeoutMs = args.timeoutMs ?? ctx.securityBackend.config.maxTimeoutMs
      if (tunnelBackendId === undefined) {
        const result = await ctx.securityBackend.run(backendId, {
          argv: args.argv,
          timeoutMs,
          signal: exec.signal,
          ...proxyEntryId === undefined ? {} : { proxyEntryId },
        })
        ctx.logger.info(
          'cinlan-security-backend: security_exec backend="%s" action=%s target="%s" grant="%s" entry="%s" exit=%s durationMs=%d',
          backendId, args.action, args.target, decision.grantId, proxyEntryId ?? '-', String(result.exitCode),
          result.durationMs,
        )
        return { backend: backendId, ...result }
      }

      const declared = ctx.securityBackend.proxyArgs(program)
      if (declared === undefined) {
        throw new SecurityExecError(
          `Tool "${TOOL}" cannot tunnel "${program}": this deployment declares no proxy arguments for that tool, `
          + 'so nothing can make it send its traffic through the tunnel and its traffic would leave from this machine. '
          + 'Run it on a backend that is not this machine instead, or ask the user to declare its proxy arguments.',
          'SECURITY_TUNNEL_TOOL_NOT_PROXYABLE',
        )
      }
      // The tunnel lives exactly as long as this one command: it is opened here and closed in every outcome.
      const tunnel = await ctx.securityBackend.openTunnel(tunnelBackendId, { signal: exec.signal })
      try {
        const result = await ctx.securityBackend.run(backendId, {
          argv: withProxyArgs(args.argv, declared, tunnelSocksUrl(tunnel.localPort)),
          timeoutMs,
          signal: exec.signal,
        })
        ctx.logger.info(
          'cinlan-security-backend: security_exec tunnel="%s" localPort=%d backend="%s" tool="%s" action=%s target="%s" '
          + 'grant="%s" exit=%s durationMs=%d',
          tunnelBackendId, tunnel.localPort, backendId, program, args.action, args.target, decision.grantId,
          String(result.exitCode), result.durationMs,
        )
        return { backend: backendId, ...result }
      } finally {
        await tunnel.close()
      }
    },
  })
}
