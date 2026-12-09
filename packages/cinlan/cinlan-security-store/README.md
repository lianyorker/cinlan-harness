---
description: "Security ledger store: the SQLite database under $CLH_HOME/security/ledger.db holding engagements, assets, findings, evidence, and residual unknowns."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-store

English | [中文](README.zh.md)

## Summary
Use this package to give every security-research package one place to keep engagements, assets, findings, evidence, and residual unknowns. The service owns the SQLite database under `$CLH_HOME/security/ledger.db`, its schema and migrations, the bounded listings, and the one-time import of the engagement files the first milestone wrote; nothing else reads or writes that database.
## Table of Contents
- [Use this package](#use-this-package)
- [Ledger database](#ledger-database)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package wherever the security-research composition lives; it injects no service and needs no provider, and the packages that read or write the ledger inject `securityStore`.
| Method | Returns | Purpose |
|---|---|---|
| `createEngagement({ id, name, status, scope?, createdAt })` | `EngagementRecord` | Creates one engagement; a second id is refused |
| `getEngagement(id)` | `EngagementRecord \| undefined` | Reads one engagement |
| `listEngagements({ limit?, cursor? })` | `LedgerPage<EngagementRecord>` | Lists engagements newest first |
| `recordAsset({ engagementId, target, kind, ports?, …, seenAt })` | `AssetRecord` | Creates or updates the asset of one engagement, target, and kind |
| `listAssets(engagementId, { limit?, cursor? })` | `LedgerPage<AssetRecord>` | Lists the assets of one engagement by target and kind |
| `recordFinding({ engagementId, target, title, severity, action, …, createdAt })` | `FindingRecord` | Adds one finding |
| `listFindings(engagementId, { limit?, cursor? })` | `LedgerPage<FindingRecord>` | Lists the findings of one engagement newest first |
| `recordEvidence({ engagementId, target, operation, parameters, result, confidence, source, …, createdAt })` | `EvidenceWriteResult` | Adds one content-addressed evidence row, or returns the row the ledger already holds |
| `getEvidence(id)` | `EvidenceRecord \| undefined` | Reads one evidence row after proving it still hashes to its id |
| `listEvidence(engagementId, { status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord>` | Lists the evidence of one engagement newest first |
| `verifyEvidence({ evidenceId, target, verdict, verifiedResult, at })` | `EvidenceVerificationResult` | Confirms a claim to observed or marks a row contradicted, and writes one audit row |
| `recordResidualUnknown({ engagementId, question, domain, …, createdAt })` | `ResidualUnknownWriteResult` | Adds one residual unknown, or returns the question the ledger already holds |
| `updateResidualUnknown({ unkId, status, recommendedProbe?, updatedAt })` | `ResidualUnknownRecord` | Moves one residual unknown to another state |
| `listResidualUnknowns(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ResidualUnknownRecord>` | Lists the residual unknowns of one engagement newest first |

Every write and every scoped read requires the engagement to exist; an unknown id fails with `SECURITY_STORE_ENGAGEMENT_UNKNOWN` and writes nothing. A listing returns `{ items, nextCursor? }`: `nextCursor` is present only while more rows exist, and a cursor that is unreadable, belongs to another listing, or points past the end fails with `SECURITY_STORE_CURSOR_INVALID`. A cursor is a `LedgerCursor`, a branded string no consumer reads inside, so a caller brands the text it passes back. A repeated asset recording keeps `firstSeen`, moves `lastSeen`, merges `ports`, and replaces only the optional fields the call carries.
### Deployment knobs
`busyTimeoutMs` is how long SQLite waits for a lock another process holds before the open fails, defaulting to 5000. `maxPageSize` caps the items one listing page returns whatever the caller asks for, defaulting to 200.

<a id="ledger-database"></a>
## Ledger database
The database is the file `$CLH_HOME/security/ledger.db`; its WAL files sit beside it. It holds six tables — `engagement`, `asset`, `finding`, `evidence`, `evidence_verification`, and `residual_unknown` — stamped with a monotonic `SCHEMA_VERSION` and an `application_id`. An evidence row is content-addressed: its id is `ev_` plus the SHA-256 digest of the canonical form of its operation, parameters, result, confidence, authority, limitations, and sorted supporting ids, and every read recomputes that digest and fails with `SECURITY_STORE_EVIDENCE_INTEGRITY` instead of returning a row whose content no longer hashes to its id. `observed` evidence needs a verified result, a `subagent-report` can never be `observed`, and every supporting id must name evidence of the same engagement; a violation fails with `SECURITY_STORE_EVIDENCE_INVALID` and writes nothing. The file holds target names in clear, so it must never be committed to a repository or placed on a synchronized drive. An empty file becomes a current database, an older version is upgraded one ordered step at a time, and a database of another application, a version newer than this build, a version no step reads, or a database without its tables is refused and left unchanged. A row or JSON column that does not hold the value its table declares fails the read with `SECURITY_STORE_CORRUPT` instead of returning a wrong record. A transaction that cannot be committed or rolled back latches `SECURITY_STORE_UNKNOWN_OUTCOME` on the connection, so no later statement writes on top of an unknown state.

The first accessor opens the database, and the connection then belongs to the service instance: a record written while the Host runs appears at the next call, and the fiber that mounts the service closes the connection when it unloads.

On every open the service imports `$CLH_HOME/security/engagements/<id>/engagement.json`, the layout the first milestone wrote. Each record is validated; a directory without the file, a file that is not JSON, a file whose top-level value is not an object, and a record whose `id`, `name`, `status`, or `createdAt` is missing, empty, or not an ISO-8601 instant are each left out and reported in the Host log with the reason. An id the table already holds is never overwritten, so the import is idempotent and the table stays the authority.
## Model Experience

None, as this package owns a database that other packages read and write and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- The connection belongs to the service instance instead of being opened per call: a second CLH process that opens the same Harness home writes through its own connection, and a lock it holds past `busyTimeoutMs` fails this process's open with `SECURITY_STORE_LOCKED`.
- Scores are not stored here; the scoring engine belongs to a later milestone.
- The engagement `status` and `scope` values are stored verbatim; the vocabulary belongs to the ledger tools that write them.
