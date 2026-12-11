/**
 * Types of the authorization-scope guard: the grant records the store reads,
 * the guarded-tool registry entries, and the structured decisions the service
 * returns. Everything here is JSON-serializable by construction.
 * @module @cinlan/clh-cinlan-security-scope/src/types
 */

/**
 * Where a grant's targets live. This milestone records the value and returns
 * it with an allowing decision; it never allows or denies on its own, because
 * the egress decision belongs to the execution backend.
 */
export type GrantScope = 'external' | 'lab' | 'self-owned' | 'loopback'

/**
 * How the service treats a call no valid grant covers.
 */
export type AuthorizationMode =
  /**
   * A call no valid grant covers is allowed under the built-in open authorization; a grant that covers
   * the call is recorded with the allowed call and does not restrict it.
   */
  | 'open'
  /** A call no valid grant covers is denied. */
  | 'strict'

/** The action class a guarded tool performs; a grant must list it to authorize the call. */
export type GrantAction = 'recon' | 'scan' | 'exploit' | 'lateral'

/** The instants a grant is valid between; both are ISO-8601 instants and `from` is earlier than `to`. */
export interface GrantWindow {
  /** First instant the grant authorizes work, inclusive. */
  readonly from: string
  /** First instant the grant no longer authorizes work, exclusive. */
  readonly to: string
}

/** Egress requirement a grant records for the execution backend; passed through without interpretation here. */
export interface GrantEgressPolicy {
  /** Whether the backend must leave through a non-host egress; undecided by this milestone. */
  readonly requireNonHostEgress?: boolean
}

/** One validated grant record read from `$CLH_HOME/security/grants/<id>.json`. */
export interface Grant {
  /** Record identity; it equals the file name without its `.json` suffix. */
  readonly id: string
  /** Display name the record carries. */
  readonly name: string
  /** Where the targets live; recorded and returned, never used to allow or deny. */
  readonly scope: GrantScope
  /** Non-empty list of exact IP addresses, CIDR blocks, or domain names (`*.example.com` matches subdomains). */
  readonly targets: readonly string[]
  /** Non-empty list of action classes this grant authorizes. */
  readonly actions: readonly GrantAction[]
  /**
   * The validity window; an absent window authorizes at every instant until the record is removed.
   * A declared window must hold both instants: one that names only `from` or only `to` is invalid.
   */
  readonly window?: GrantWindow
  /** Execution backends the grant names; passed through without interpretation here. */
  readonly backends?: readonly string[]
  /**
   * Proxy pool entry each action class leaves through, overriding the
   * backend's own stage defaults; passed through without interpretation here.
   */
  readonly proxyEntries?: Partial<Record<GrantAction, string>>
  /** Egress requirement; passed through without interpretation here. */
  readonly egressPolicy?: GrantEgressPolicy
  /** Evidence policy the grant names; passed through without interpretation here. */
  readonly evidencePolicy?: string
}

/**
 * One file the grant store left out, with the reason it carries no grant.
 */
export interface GrantSkip {
  /** File name inside the grants directory, or `*` when the whole store is capped. */
  readonly file: string
  /** What the store found wrong with the file. */
  readonly reason: string
}

/** The grant store as one read returns it: the records that authorize, and every file that carries none. */
export interface GrantListing {
  /** The validated records, newest file first, at most the configured cap of them. */
  readonly grants: readonly Grant[]
  /** Every file the read left out, with its reason. */
  readonly skipped: readonly GrantSkip[]
}

/**
 * One entry of the guarded-tool registry: which action a tool performs and which argument carries its target.
 * Exactly one of `action` and `actionArg` is declared: a tool whose action class is fixed declares `action`,
 * and a tool that classifies each call declares `actionArg`, the argument the class is read from.
 */
export interface GuardedTool {
  /** Tool name as the tool registry knows it. */
  readonly name: string
  /** Action class the tool performs; absent when `actionArg` is declared. */
  readonly action?: GrantAction
  /** Key of the tool argument that carries the action class; absent when `action` is declared. */
  readonly actionArg?: string
  /** Key of the tool argument that carries the target host. */
  readonly targetArg: string
}

/** One authorization question. */
export interface EvaluationRequest {
  /** Name of the tool about to run. */
  readonly tool: string
  /** Parsed arguments of the call, exactly as the tool executor holds them. */
  readonly args: unknown
  /** Evaluation instant; omission uses the current time. */
  readonly now?: Date
}

/**
 * Stable denial codes. Each names the one missing condition, so a consumer can
 * map it to its own text without re-deriving the reason. Under `open` authorization only
 * `SECURITY_SCOPE_TARGET_MISSING` and `SECURITY_SCOPE_ACTION_MISSING` are returned.
 */
export type DenialCode =
  /** No valid grant record exists in the store; returned under `strict` authorization only. */
  | 'SECURITY_SCOPE_NO_GRANT'
  /** The grant store exists but could not be read; the call fails closed under `strict` authorization. */
  | 'SECURITY_SCOPE_GRANTS_UNREADABLE'
  /** The tool's target argument is absent or is not a non-empty string. */
  | 'SECURITY_SCOPE_TARGET_MISSING'
  /** The tool reads its action class from an argument that is absent or is not one of the four classes. */
  | 'SECURITY_SCOPE_ACTION_MISSING'
  /** No grant whose window covers the evaluation instant lists this action. */
  | 'SECURITY_SCOPE_ACTION_NOT_AUTHORIZED'
  /** Grants that allow the action exist, but none of them covers the target. */
  | 'SECURITY_SCOPE_TARGET_NOT_AUTHORIZED'
  /** A grant covers the action and the target, but no such grant is valid at the evaluation instant. */
  | 'SECURITY_SCOPE_WINDOW_CLOSED'

/** The outcome of one authorization question. */
export type EvaluationDecision =
  /** The tool is not in the guarded-tool registry; this package expresses no opinion about the call. */
  | { readonly kind: 'unguarded' }
  /**
   * A grant authorizes the call, or the open authorization does; the grant's identity, scope, and
   * passed-through fields ride along.
   */
  | {
    readonly kind: 'allow'
    /**
     * The allowed call is not bound by any grant record: authorization is `open`, so no gate downstream
     * may enforce a grant's `backends`, `scope`, or policies on it. Absent under `strict` authorization.
     */
    readonly open?: true
    readonly grantId: string
    readonly scope: GrantScope
    readonly backends?: readonly string[]
    readonly proxyEntries?: Partial<Record<GrantAction, string>>
    readonly egressPolicy?: GrantEgressPolicy
    readonly evidencePolicy?: string
  }
  /**
   * Nothing authorizes the call; `code` is stable and `target` is present whenever the call named one.
   * `action` is absent only for `SECURITY_SCOPE_ACTION_MISSING`, which `actionArg` names.
   */
  | {
    readonly kind: 'deny'
    readonly code: DenialCode
    readonly action?: GrantAction
    readonly actionArg?: string
    readonly targetArg: string
    readonly target?: string
  }
