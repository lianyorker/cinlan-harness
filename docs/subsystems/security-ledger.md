---
description: "The security ledger store, the ledger service with its four tools, and the finding service with its guarded recording tool."
---

# Security research ledger

English | [中文](security-ledger.zh.md)

Three Host services keep the ledger of a security-research engagement. The store owns the database, the ledger service owns engagement and asset bookkeeping and the report, and the finding service owns the finding records. Two of them are model-visible only where a preset mounts their session entries; the store is never model-visible.

## Ledger store

[`clh-cinlan-security-store`](../../packages/cinlan/cinlan-security-store/README.md) owns `ctx.securityStore` and the SQLite database `$CLH_HOME/security/ledger.db`, which holds the `engagement`, `asset`, `finding`, `evidence`, `evidence_verification`, and `residual_unknown` tables. It stamps a monotonic schema version and an application id, upgrades an older version one ordered step at a time, and refuses a database of another application, a newer version, a version no step reads, or a database without its tables. Every write and every scoped read requires the engagement to exist, and every listing is one bounded page with a continuation cursor the store validates. The connection belongs to the service instance and closes with the mounting fiber. On every open it imports the engagement files of the first milestone idempotently and never overwrites a row the table already holds, so the table is the authority.

## Ledger and findings

[`clh-cinlan-security-ledger`](../../packages/cinlan/cinlan-security-ledger/README.md) owns `ctx.securityLedger`: opening an engagement, recording an asset, answering one bounded ledger query, and writing the Markdown report of one engagement to `$CLH_HOME/security/reports/<engagementId>/report.md`. Its [session entry](../../packages/cinlan/cinlan-security-ledger/README.md#session-entry) injects `securityLedger`, `securityScope`, and `tools`, declares `security_asset_record` guarded — target argument `target`, action argument `action` — and registers `security_engagement_open`, `security_asset_record`, `security_ledger_query`, and `security_report_export`; the asset tool body asks the authorization guard itself before it writes, and the authorizing grant is stored with the asset.

[`clh-cinlan-security-finding`](../../packages/cinlan/cinlan-security-finding/README.md) owns `ctx.securityFinding`: recording one finding with its severity and its opaque evidence ids. Its [session entry](../../packages/cinlan/cinlan-security-finding/README.md#session-entry) declares `security_finding_record` guarded and registers it the same way; findings are read back through the ledger query, so no listing tool exists here. Neither entry is mounted by a shipped profile or bundle; a preset mounts them.

The wire types are documented with the Remote calls and the ledger tools in the package READMEs: the engagement summary, the asset and finding records, and the ledger page. The [evidence subsystem](security-evidence.md) owns the evidence rows and the residual unknowns the same database holds.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
