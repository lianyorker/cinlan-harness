---
description: "The securityRange Remote namespace and the read-only panel that lists engagements, assets, findings, evidence, residual unknowns, the machine score, the POC library, and the exported report."
---

# Security research engagements

English | [中文](security-range.zh.md)

One Host service serves the listings of the Security research panel. It is not model-visible: it answers browser calls over its Remote namespace and registers no prompt, tool, or session event.

## Engagement listings

[`clh-cinlan-security-range`](../../packages/cinlan/cinlan-security-range/README.md) owns `ctx.securityRange` and the Host side of the `securityRange` Remote namespace, and reads the [ledger](../../packages/cinlan/cinlan-security-store/README.md) `ctx.securityStore` holds. `listEngagements()` returns the engagement summaries newest first, capped by the `maxEngagements` config; `listAssets(engagementId, options)`, `listFindings(engagementId, options)`, `listEvidence(engagementId, options)`, `listResidualUnknowns(engagementId, options)`, `listScoreHits(engagementId, options)`, and `listPocs(options)` answer one bounded page with a continuation cursor; `getScoreBoard(engagementId)` returns the machine-score board; `getReport(engagementId)` returns the exported report bounded by `maxReportBytes`. A store refusal becomes `security-range/unknown-engagement`, `security-range/invalid-request`, or `security-range/read-failed`; an absent report is `security-range/report-missing`.

The browser half [`clh-client-ui-security-range`](../../packages/cinlan/client-ui-security-range/README.md) mounts that namespace and registers the sidebar entry and the main panel while the current Peer may call `securityRange/listEngagements`, and each of the seven tab bodies while it may call the endpoint that fills it. The panel is read-only over the ledger: it selects an engagement, switches between the asset, finding, evidence, residual-unknown, score, knowledge-base, and report tabs, offers a refresh that reads the ledger again, and starts a security-research Session with an editable opening prompt. While the Session on screen runs the security-research preset, the same browser half registers two read-only right-column pages — target details and score details — over the engagement the panel selected; that selection is owned once per plugin fiber and shared with the pages.

The wire types are documented with the Remote calls in the package README: the engagement summary, the ledger records, the ledger page, the score board, and the report.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
