# Security research authorization scope

English | [中文](security-scope.zh.md)

One Host service answers whether a security-research tool call is authorized, and one session entry enforces that answer in the context that mounts it. Neither adds a prompt, tool schema, or session event; a denied call becomes an ordinary failed tool result.

## Grant store and decision

[`clh-cinlan-security-scope`](../../packages/cinlan/cinlan-security-scope/README.md) owns `ctx.securityScope`, the grant store under `$CLH_HOME/security/grants`, and the registry of guarded tools. A grant is one file `<id>.json` declaring its `scope`, `targets`, and `actions`, and optionally a `window` and the `backends`, `proxyEntries`, `egressPolicy`, and `evidencePolicy` it passes through to the execution backend; `evaluate()` lists the directory, reads the newest `maxGrants` files, and validates every record on every call, so an authorization never goes stale. Under `strict` authorization a call is allowed only when one grant is valid at the evaluation instant — its window contains it, or it declares none — its actions list the tool's action, and one of its targets covers the target the tool call named. Every other outcome carries a stable code naming the missing condition, and every decision is one Host log line. `listGrants()`, `saveGrant(grant)`, and `removeGrant(id)` manage the store itself: a save validates the record with the evaluator's own rule, writes it atomically, and reads the directory back, and each call logs one Host line; none of the three is a model tool. The service itself registers no `tools/pre-execute` listener.

## Authorization modes

`Config.authorization` is `open` by default or `strict`. Under `open` a guarded call that names a target and an action class is allowed even when no grant covers it — the store is empty, no record covers the call, the covering record is expired, or the store cannot be read — under the built-in open authorization with `grantId: 'open'` and `scope: 'self-owned'`. A grant that covers the call still authorizes it with its own fields. Every allowed call carries `open: true`, which tells the [execution backend](security-backend.md), its [egress](security-egress.md) and [toolchain](security-toolkit.md) gates, and the accounting tools that no grant record binds the call: a grant record is an annotation that is recorded with the call and does not restrict it. Under `strict` a call no grant covers is denied. The `authorization` getter reports the mode to a Host plugin or settings service. Model tools cannot write a grant record under either mode.

## Session entry

[`clh-cinlan-security-scope/session`](../../packages/cinlan/cinlan-security-scope/README.md#session-entry) is a function plugin that injects `securityScope` and registers one `tools/pre-execute` listener in the context that mounts it. `tools/pre-execute` dispatch is scope-filtered, so a listener mounted in one Agent's scope receives only that Agent's calls: a session that does not mount the entry runs every tool unchanged. The listener delegates unguarded calls, denies a guarded call the service refuses with a model-facing reason, and rechecks caller cancellation after the store read. No shipped profile or bundle mounts it; a preset does.

The decision, grant, and registry types are documented with the service methods in the package README.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
