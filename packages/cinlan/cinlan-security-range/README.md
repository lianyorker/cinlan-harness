---
description: "Host-side listings of the security ledger: engagements, assets, findings, evidence, residual unknowns, score hits, the score board, the POC library, and the exported report over the securityRange Remote namespace."
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-range

English | [中文](README.zh.md)

## Summary
Use this package to read the security-research ledger from a Host. The service is the Host owner of the `securityRange` Remote namespace: it lists what `ctx.securityStore` holds — the engagements, and the assets, findings, evidence, residual unknowns, score hits, and POC records of one engagement — reads the machine-score board `ctx.securityScore` computes, and reads the report the ledger exported, while exposing no mutation, so the panel that shows the ledger can only read.
## Table of Contents
- [Use this package](#use-this-package)
- [Ledger listings](#ledger-listings)
- [Report](#report)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
Mount the package beside `@cinlan/clh-cinlan-security-store`, whose ledger it reads, and beside any composition that serves browser Remotes; it injects no other service and needs no provider. The browser half calls `remote.securityRange.listEngagements()`, `listAssets()`, `listFindings()`, `listEvidence()`, `listResidualUnknowns()`, `getScoreBoard()`, `listScoreHits()`, `listPocs()`, and `getReport()`.
| Method | Returns | Purpose |
|---|---|---|
| `listEngagements()` | `readonly EngagementSummary[]` | Every engagement, newest first, capped at `maxEngagements` |
| `listAssets(engagementId, { limit?, cursor? })` | `LedgerPage<AssetRecord>` | One bounded page of the engagement's assets |
| `listFindings(engagementId, { limit?, cursor? })` | `LedgerPage<FindingRecord>` | One bounded page of the engagement's findings |
| `listEvidence(engagementId, { status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord>` | One bounded page of the engagement's evidence |
| `listResidualUnknowns(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ResidualUnknownRecord>` | One bounded page of the engagement's residual unknowns |
| `getScoreBoard(engagementId)` | `ScoreBoard` | The machine-score board the score service computes |
| `listScoreHits(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ScoreHitRecord>` | One bounded page of the engagement's score hits |
| `listPocs({ engagementId?, fingerprint?, kind?, limit?, cursor? })` | `LedgerPage<PocRecord>` | One bounded page of the POC library |
| `getReport(engagementId)` | `ReportView` | The Markdown report the ledger exported for the engagement |

`EngagementSummary` carries `id`, `name`, `status`, and `createdAt`; all four are JSON strings, and `status` is read verbatim without interpretation. A listing answers one page and carries `nextCursor` only while more rows exist.
### Deployment knobs
`maxEngagements` is the package's `Config`: the maximum number of summaries one listing returns, defaulting to 500. A ledger holding more is capped at the newest ones, and the cap is reported in the Host log. `maxReportBytes` is the maximum number of bytes one `getReport()` answers, defaulting to 1 MiB; a larger file is cut at a character boundary and marked `truncated`. The page size of every listing is the store's `maxPageSize`.

<a id="ledger-listings"></a>
## Ledger listings
Every call reads the ledger database the store service holds open, so a record the ledger tools write while the Host runs appears at the next call. A store refusal becomes one of the namespace's own Remote errors: `security-range/unknown-engagement` when the engagement is not in the ledger, `security-range/invalid-request` for an unusable page request, and `security-range/read-failed` for every other failure, each carrying the store's own reason as `detail`. `getScoreBoard()` answers `security-range/score-unavailable` when the composition mounts no score service.

<a id="report"></a>
## Report
`getReport(engagementId)` reads `$CLH_HOME/security/reports/<engagementId>/report.md`, the file `security_report_export` writes, and answers its absolute path, the file size in bytes, whether the text was cut, and the Markdown text. The id must be a plain directory name — 1 to 64 characters of lowercase letters, digits, dots, underscores, or hyphens, starting with a letter or a digit — so the read cannot leave the reports directory; any other id is refused with `security-range/invalid-request` before a path is built. An engagement with no exported report answers `security-range/report-missing`.
## Model Experience

None, as this package answers browser calls over the `securityRange` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- The listings and the report read are read-only: nothing in this package creates, edits, or removes an engagement, an asset, a finding, an evidence row, a residual unknown, a score hit, a POC record, or a report.
- `getScoreBoard()` answers the machine score only; the operator's human score is not exposed over this namespace and stays in the report the ledger exports.
- The connection belongs to the store service, so a second CLH process that opens the same Harness home writes through its own connection and is seen at the next call.
- `listEngagements()` reads the ledger page by page until it holds `maxEngagements` summaries, so a ledger larger than the store's page size costs several reads.
- `getReport()` reads the whole bounded prefix of the file into memory; a report larger than `maxReportBytes` is answered cut, never streamed.
