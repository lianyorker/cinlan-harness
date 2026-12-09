---
description: "Security findings: the finding records of the local ledger and the guarded security_finding_record tool of its session entry."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-finding

English | [中文](README.zh.md)

## Summary
Use this package to record what a security-research engagement found. The Host service owns the finding records of the ledger; the session entry offers the model `security_finding_record`, a guarded tool that stores one finding with the grant that authorized it. Findings are read back through the ledger query, so this package exposes no listing of its own.
## Table of Contents
- [Use this package](#use-this-package)
- [Finding tool](#finding-tool)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service beside `@cinlan/clh-cinlan-security-store` and `@cinlan/clh-cinlan-security-scope`, and mount `@cinlan/clh-cinlan-security-finding/session` only in the context whose calls it should offer — an Agent's setup context or a preset row. The service registers no tool and no `tools/pre-execute` listener of its own.
| Method | Returns | Purpose |
|---|---|---|
| `recordFinding({ engagementId, target, title, severity, action, status?, evidenceRefs?, notes?, grantId? })` | `FindingRecord` | Adds one finding to the ledger |

`recordFinding` validates its own arguments in the operation that writes: the target must be a bare host, the title must be non-empty, the severity must be `info`, `low`, `medium`, `high`, or `critical`, and every evidence id must be non-empty. The engagement must already exist.

<a id="finding-tool"></a>
## Finding tool
`security_finding_record` is guarded with target argument `target` and action argument `action`. Its body asks `ctx.securityScope.evaluate()` itself before it writes, so a session without the guard's listener is gated as well, and the grant that authorized the call is stored with the finding. `evidenceRefs` holds opaque evidence ids; the ledger stores them without interpreting them. Every call adds a new finding: nothing is merged with an earlier one, and deduplication belongs to a later milestone. Every write is one Host log line naming the tool, the engagement, the target, the action class, the severity, and the grant.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-finding/session` is a function plugin that injects `securityFinding`, `securityScope`, and `tools`. It declares `security_finding_record` guarded and then registers the tool in the context that mounts it; a missing injection keeps the entry inactive. A session that does not mount this entry has no finding tool at all. No shipped profile or bundle mounts the entry; a preset does.
## Model Experience

### The finding tool

#### What the model sees

The `security_finding_record` tool of the session entry, with the arguments and result fields its definition declares. It is absent from the generated [tool catalog](../../../docs/tool-catalog.md) because no shipped profile mounts the entry; a preset does. Nothing is added to the system prompt, and a session that does not mount the entry sees no finding tool.

#### Token effect

Zero tokens until the model calls the tool. Each call adds its own result to that session's history: the recorded finding's id, target, title, severity, and evidence ids.

#### KV Cache effect

Append-only; the schema stays in the reusable request prefix while the entry stays mounted, and every result is a new tool result after it, so no existing KV-cache entry is invalidated.

### Denied finding recording

#### What the model sees

When a session calls `security_finding_record` and no grant authorizes the call, the call fails and its result content is the guard's own reason, for example:

##### Denial reason for an unauthorized finding recording

```markdown
Tool "security_finding_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

One failed tool result per denied call; nothing else is added to the session.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work
- Findings are never deduplicated or merged: two recordings of the same issue stay two rows until the deduplication milestone owns that decision.
- `evidenceRefs` holds opaque ids; nothing in this package resolves, verifies, or stores the evidence they name.
- Findings are read through `security_ledger_query` of the ledger package, so a composition without that session entry can record findings but not list them from the model side.
