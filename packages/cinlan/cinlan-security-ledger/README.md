---
description: "Security ledger: engagement and asset bookkeeping, bounded ledger queries, and the Markdown engagement report, with the four ledger tools of its session entry."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-ledger

English | [中文](README.zh.md)

## Summary
Use this package to keep the ledger of a security-research engagement: open the engagement, record the assets you observe, read the ledger back in bounded pages, and export the engagement report. The Host service owns that bookkeeping and the report; the session entry offers the model the four ledger tools and declares `security_asset_record` guarded.
## Table of Contents
- [Use this package](#use-this-package)
- [Ledger tools](#ledger-tools)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the Host service wherever the security-research composition lives, beside `@cinlan/clh-cinlan-security-store` and `@cinlan/clh-cinlan-security-scope`, and mount `@cinlan/clh-cinlan-security-ledger/session` only in the context whose calls it should offer — an Agent's setup context or a preset row. The service registers no tool and no `tools/pre-execute` listener of its own.
| Method | Returns | Purpose |
|---|---|---|
| `openEngagement({ id, name, scope })` | `EngagementRecord` | Opens one engagement |
| `recordAsset({ engagementId, target, kind, ports?, …, grantId? })` | `AssetRecord` | Records or updates one asset |
| `query({ kind, engagementId?, limit?, cursor? })` | `LedgerPage<…>` | Answers one bounded page of engagements, assets, or findings |
| `exportReport(engagementId)` | `{ path, bytes, truncated }` | Writes the Markdown report of one engagement |

Every method validates its own arguments in the operation that writes, so a caller that bypasses the tools cannot store a record the tools refuse. `exportReport` writes `$CLH_HOME/security/reports/<engagementId>/report.md` and returns its path, size, and whether the size limit cut it; the service emits no deliverable event, and the model hands the file over with the `present` tool.
### Deployment knobs
`maxReportBytes` is the maximum size of one exported report, defaulting to 1 MiB; a longer report is cut at a character boundary, marked, and reported as `truncated`.

<a id="ledger-tools"></a>
## Ledger tools
| Tool | Guarded | Purpose |
|---|---|---|
| `security_engagement_open` | no | Opens one engagement; `id` must be 1 to 64 lowercase letters, digits, dots, underscores, or hyphens starting with a letter or a digit, and `scope` must be `external`, `lab`, `self-owned`, or `loopback` |
| `security_asset_record` | yes | Records one asset of one engagement: a bare host, a kind, and the ports observed |
| `security_ledger_query` | no | Reads engagements, the assets of one engagement, or the findings of one engagement, one bounded page at a time |
| `security_report_export` | no | Writes the Markdown report of one engagement and returns its path |

`security_asset_record` is guarded with target argument `target` and action argument `action`. Its body asks `ctx.securityScope.evaluate()` itself before it writes, so a session without the guard's listener is gated as well; the grant that authorized the call is stored with the asset. `security_ledger_query` and `security_report_export` read this machine's ledger only and contact no target, so they need no authorization. Every write is one Host log line naming the tool, the engagement, the target, and the grant; no other argument is logged.

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-ledger/session` is a function plugin that injects `securityLedger`, `securityScope`, and `tools`. It declares `security_asset_record` guarded and then registers the four tools in the context that mounts it; a missing injection keeps the entry inactive. A session that does not mount this entry has no ledger tool at all. No shipped profile or bundle mounts the entry; a preset does.
## Model Experience

### The four ledger tools

#### What the model sees

The four tools of the session entry, with the arguments and result fields their definitions declare. They are absent from the generated [tool catalog](../../../docs/tool-catalog.md) because no shipped profile mounts the entry; a preset does. Nothing is added to the system prompt, and a session that does not mount the entry sees none of them.

#### Token effect

Zero tokens until the model calls a ledger tool. Each call adds its own result to that session's history: one row of the engagement, the recorded asset, one bounded page of rows, or the report path and size.

#### KV Cache effect

Append-only; the schemas stay in the reusable request prefix while the entry stays mounted, and every result is a new tool result after it, so no existing KV-cache entry is invalidated.

### Denied asset recording

#### What the model sees

When a session calls `security_asset_record` and no grant authorizes the call, the call fails and its result content is the guard's own reason, for example:

##### Denial reason for an unauthorized asset recording

```markdown
Tool "security_asset_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

One failed tool result per denied call; nothing else is added to the session.

#### KV Cache effect

Append-only; the denial is a new tool result after the reusable prefix and does not invalidate existing KV-cache entries.

## Known Limitations and Deferred Work
- The report is Markdown only, and it reads the first page size of assets and findings at a time until the ledger is exhausted, so a very large engagement produces a report the size limit cuts.
- The ledger tools write findings through the ledger query only; `@cinlan/clh-cinlan-security-finding` owns recording them.
- `exportReport` writes a file and returns its path; handing the file to the user is the model's `present` call, which this package cannot make on its own.
