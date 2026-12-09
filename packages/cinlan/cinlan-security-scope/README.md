---
description: "Authorization-scope guard for security research: the grant store under $CLH_HOME/security/grants, the guarded-tool registry, and the per-session tool gate."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-scope

English | [中文](README.zh.md)

## Summary
Use this package to keep a security-research session inside the targets its user authorized. The Host service owns the grant store under `$CLH_HOME/security/grants` and a registry of guarded tools; the session entry denies a guarded call in the context that mounts it unless a grant covers the action, the target, and the current time. The Host service registers no tool policy of its own, so a composition that mounts it without the session entry leaves every session unchanged.
## Table of Contents
- [Use this package](#use-this-package)
- [Grant store](#grant-store)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service wherever the security-research composition lives, and mount `@cinlan/clh-cinlan-security-scope/session` only in the context whose calls it should govern — an Agent's setup context or a preset row. The service injects nothing and needs no provider.
| Method | Returns | Purpose |
|---|---|---|
| `registerTool({ name, action, targetArg })` or `registerTool({ name, actionArg, targetArg })` | `() => Promise<void>` | Declares one tool guarded and returns the disposer that withdraws the declaration |
| `evaluate({ tool, args, now? })` | `EvaluationDecision` | Answers whether one call is authorized; reads the store on every call |
| `listGrants()` | `GrantListing` | Lists the validated records and every file the read skipped with its reason |
| `saveGrant(grant)` | `Promise<void>` | Validates, writes, and reads back one grant record, replacing the record of the same id |
| `removeGrant(id)` | `Promise<void>` | Removes one grant record |

An `EvaluationDecision` is `{ kind: 'unguarded' }` for a tool the registry does not hold, `{ kind: 'allow', grantId, scope, … }` with the authorizing grant's identity, scope, and passed-through fields, or `{ kind: 'deny', code, action?, actionArg?, targetArg, target? }` with one of the stable codes `SECURITY_SCOPE_NO_GRANT`, `SECURITY_SCOPE_GRANTS_UNREADABLE`, `SECURITY_SCOPE_TARGET_MISSING`, `SECURITY_SCOPE_ACTION_MISSING`, `SECURITY_SCOPE_ACTION_NOT_AUTHORIZED`, `SECURITY_SCOPE_TARGET_NOT_AUTHORIZED`, and `SECURITY_SCOPE_WINDOW_CLOSED`. A denial carries `actionArg` when the tool reads its action class from an argument, and `action` whenever the call named one.
### Deployment knobs
`maxGrants` is the package's `Config`: the maximum number of grants one evaluation reads, defaulting to 200. A store holding more is capped at the files modified most recently, and the cap is reported in the Host log.
### Guarded tools
A guarded tool declares the action class it performs — `recon`, `scan`, `exploit`, or `lateral` — and the argument that carries its target. A tool whose class is fixed declares `action`; a tool that classifies each call declares `actionArg`, the argument the class is read from. Declaring both, or neither, is rejected with `SECURITY_SCOPE_TOOL_INVALID`. A call whose `actionArg` is absent or is not one of the four classes is denied with `SECURITY_SCOPE_ACTION_MISSING`, and the reason names the argument and the legal values. Registration is reference-counted, so one Host may mount the same guard in several sessions: a declaration that repeats the one the registry already holds — same `action`, `actionArg`, and `targetArg` — joins it as a second owner, and the tool stays guarded until the last owner withdraws. A declaration of the same name that differs in any field is rejected with `SECURITY_SCOPE_TOOL_ALREADY_REGISTERED` instead of replacing the first, so two owners cannot disagree about what a tool does.

<a id="grant-store"></a>
## Grant store
The store is the directory `$CLH_HOME/security/grants`. Each grant is one file `<id>.json`; an absent directory holds no grant. Every evaluation lists the directory, reads the newest `maxGrants` files, and validates each record, so a grant written or removed while the Host runs takes effect at the next call and an expired authorization is never reused.
### Writing and removing records
`saveGrant(grant)` and `removeGrant(id)` are the store's only write path. A save validates the record with the rule the read path applies before the directory is touched, so an invalid record never reaches disk; it writes the validated record to a temporary file in the same directory, reads that file back, and renames it over `<id>.json`, so a reader sees the old record or the new one. An id that is not 1 to 64 characters of lowercase letters, digits, dots, underscores, or hyphens starting with a letter or a digit is refused with `SECURITY_SCOPE_GRANT_INVALID` before a path is built, and so is a record larger than 64 KiB; a record that could not be written or is not in the store afterwards is `SECURITY_SCOPE_GRANT_WRITE_FAILED`. `removeGrant(id)` answers `SECURITY_SCOPE_GRANT_NOT_FOUND` when the store holds no record of that id. Each call logs one Host line; none of the three is a model tool, so no session log records them.
### Record fields
| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Non-empty string equal to the file name without `.json` |
| `name` | yes | Non-empty display name |
| `scope` | yes | `external`, `lab`, `self-owned`, or `loopback`; recorded and returned, never used to allow or deny |
| `targets` | yes | Non-empty list of exact IP addresses, CIDR blocks, or domain names |
| `actions` | yes | Non-empty list of `recon`, `scan`, `exploit`, `lateral` |
| `window` | no | `{ from, to }`, both ISO-8601 instants with an explicit zone and `from` earlier than `to`; an absent window authorizes at every instant until the record is removed, and a window that names only one of the two instants is invalid |
| `backends` | no | List of backend names; validated and returned, not interpreted |
| `proxyEntries` | no | Object whose keys are `recon`, `scan`, `exploit`, `lateral` and whose values are non-empty proxy pool entry ids; validated and returned, not interpreted |
| `egressPolicy` | no | `{ requireNonHostEgress?: boolean }`; validated and returned, not interpreted |
| `evidencePolicy` | no | String; validated and returned, not interpreted |

A file that is not JSON, is not an object, whose `id` differs from its file name, whose required field is missing or malformed, whose `window` is not an object or names only one of its two instants, or that holds one invalid `targets` entry is left out with its reason in the Host log, and the remaining grants are still evaluated. A record larger than 64 KiB is rejected without being read.
A record without `window` authorizes at every instant until its file is removed, so an authorization nobody revokes keeps authorizing work; give a record an end instant unless the authorization is meant to be permanent. An older release of this package requires `window` and leaves a record without one out with the reason `the field "window" is missing`, so a store shared with an older release must keep `window` on every record.
### Target matching
An entry is an exact IPv4 or IPv6 address, a CIDR block whose address and target share a family, or a domain name; a leading `*.` makes a domain entry match every name strictly below it. Domain comparison lowercases both sides and drops one trailing dot. An address entry never covers a domain target and a domain entry never covers an address target, so `::ffff:1.2.3.4` is not `1.2.3.4`. A target that is not a bare host — a URL, a `host:port` pair, an address with a zone identifier — matches no entry.
### Decision order
A call is authorized when one grant is valid at the evaluation instant — its window contains it (`from` inclusive, `to` exclusive) or it declares no window — its `actions` list the tool's action, and one of its `targets` entries covers the target. Otherwise the code names the first missing condition: no valid record at all, then a record that covers the action and target but is not valid now (or a store whose every record is outside its window), then no currently valid record listing the action, then no currently valid record covering the target. Every decision is one Host log line naming the tool, the action, the target, and the grant or the code; no other argument is logged.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-scope/session` is a function plugin that injects `securityScope` and registers one `tools/pre-execute` listener in the context that mounts it. `tools/pre-execute` dispatch is scope-filtered, so a listener mounted in one Agent's scope never sees another Agent's calls. The listener delegates every call the registry does not guard, denies a guarded call the service refuses with a model-facing reason and the stable code as structured error identity, and rechecks the caller's cancellation after the store read. No shipped profile or bundle mounts this entry.

## Model Experience

### Denied guarded tool call

#### What the model sees

When a session that mounts the session entry calls a guarded tool no grant authorizes, the call fails and its result content is the reason below: what is missing and what to do next. No tool schema, prompt section, or system prompt text is added.

##### Denial reason for a target outside every grant

```markdown
Tool "nmap_scan" is not authorized to act on "10.0.1.5": no grant covers this target. Ask the user to extend a grant to it, or stop and report that it is out of scope.
```

#### Token effect

Zero tokens until the model calls a guarded tool. Each denial adds one failed tool result to that session's history; an authorized call adds nothing beyond the tool's own result.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable request prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work
- The store is read-only: nothing in this package creates, edits, or removes a grant.
- `scope`, `backends`, `proxyEntries`, `egressPolicy`, and `evidencePolicy` are validated and returned but never decide a call; the execution backend owns egress and owns which pool entry a call leaves through.
- The session entry is mounted by no shipped profile or bundle; a preset must mount it before any session is gated.
- The guarded-tool registry belongs to the service, not to a scope: a tool that declares itself guarded is guarded in every session that mounts the session entry, and several owners may hold one identical declaration.
- Every evaluation re-reads the directory: one stat and one read per grant file on each guarded call, capped at `maxGrants` files.
