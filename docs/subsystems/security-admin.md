---
description: "The securityAdmin Remote namespace: the settings page's reads and writes of the grant store, the execution backends, the egress records, the toolchain findings, the score points, and the human score."
---

# Security research settings

English | [中文](security-admin.zh.md)

One Host service serves the security-research settings page. It is not model-visible: it answers browser calls over its Remote namespace and registers no prompt, tool, or session event.

## Settings reads and writes

[`clh-cinlan-security-admin`](../../packages/cinlan/cinlan-security-admin/README.md) owns `ctx.securityAdmin` and the Host side of the `securityAdmin` Remote namespace. It holds no rule of its own: every method forwards to the service that owns the data and reports a missing owner as `security-admin/service-unavailable`, so a composition that mounts only part of the security tree still loads it. `listGrants()`, `saveGrant(grant)`, and `removeGrant(id)` read and write the [grant store](../../packages/cinlan/cinlan-security-scope/README.md); `listBackends()`, `describeBackendConfig()`, `describeEgressConfig()`, `verifyEgress(backendId?)`, and `invalidateEgress(backendId?)` read the [backend](../../packages/cinlan/cinlan-security-backend/README.md) registry and the [egress](../../packages/cinlan/cinlan-security-egress/README.md) declaration, trigger its verification, and drop its cached record; `describeToolkit()`, `describeToolkitConfig()`, `preflight(backendId?, options?)`, and `invalidateToolkit()` read the [toolchain](../../packages/cinlan/cinlan-security-toolkit/README.md) declaration and findings and re-probe it; `listScorePoints()`, `saveScorePoint(point)`, `getHumanScore(engagementId)`, and `recordHumanScore(engagementId, input)` read and write the [score](../../packages/cinlan/cinlan-security-score/README.md) service. `describeSessionPreset(sessionId)` reads one session's stored log through the official session-persistence channel and answers the preset it records; nothing in this namespace switches a session's preset. An unusable request is `security-admin/invalid-request`, an absent grant is `security-admin/grant-missing`, an undeclared backend is `security-admin/unknown-backend`, and any other failure is `security-admin/failed`.

The wire types are documented with the Remote calls in the package README: the grant record and listing, the backend view and limits, the egress verification and declaration, the toolchain view, declaration, and preflight report, the score point, the human score, and the session preset view.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
