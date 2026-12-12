---
description: "The Cinlan group map: the Cinlan account relay bundle and the task-source services and panel, for users and maintainers navigating the group."
kind: "package-group"
---

# packages/cinlan

English | [中文](README.zh.md)

## Summary

The Cinlan group holds the packages that are Cinlan's own rather than the upstream harness: the relay gateway, the task sources with their panel, and the security-research services with theirs. The gateway changes provider composition only and the task sources answer browser calls; neither registers a prompt, tool, or session event. The authorization-scope guard adds no prompt or schema, but a guarded call it denies becomes a failed tool result the model reads. Every package here is mounted by a profile's bundle list or by the web bundle's workspace git row; no shipped template selects a Cinlan bundle.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`cinlan-account`](cinlan-account/README.md) | Patch-only bundle adding the Cinlan API relay route to a profile | none |
| [`cinlan-tasks`](cinlan-tasks/README.md) | Host service for GitHub, GitLab, and Gitee task sources and the issue-to-session links | `ctx.cinlanTasks` |
| [`cinlan-tasks-bundle`](cinlan-tasks-bundle/README.md) | Patch-only bundle mounting the task-source service and its panel | none |
| [`client-ui-tasks`](client-ui-tasks/README.md) | Browser panel for task sources and the workspace changes page | none |
| [`cinlan-security-range`](cinlan-security-range/README.md) | Host service behind the securityRange Remote namespace, listing the ledger and reading the score board and the exported report | `ctx.securityRange` |
| [`cinlan-security-admin`](cinlan-security-admin/README.md) | Host service behind the securityAdmin Remote namespace, forwarding the settings page's reads and writes to the security services that own them | `ctx.securityAdmin` |
| [`cinlan-security-store`](cinlan-security-store/README.md) | Host service owning the SQLite ledger database of engagements, assets, and findings | `ctx.securityStore` |
| [`cinlan-security-ledger`](cinlan-security-ledger/README.md) | Host service for engagement and asset bookkeeping, ledger queries, and the engagement report, with its four ledger tools | `ctx.securityLedger` |
| [`cinlan-security-finding`](cinlan-security-finding/README.md) | Host service for the finding records, with the guarded `security_finding_record` tool | `ctx.securityFinding` |
| [`cinlan-security-evidence`](cinlan-security-evidence/README.md) | Host service for the evidence ledger and the residual unknowns, with the redaction every write passes through and the five evidence tools | `ctx.securityEvidence` |
| [`cinlan-security-score`](cinlan-security-score/README.md) | Host service for the score points, the score hits, the machine-score board, and the operator's human score, with the two score tools | `ctx.securityScore` |
| [`cinlan-security-poc-kb`](cinlan-security-poc-kb/README.md) | Host service for the POC knowledge base, its three-layer read-only search, and the evidence-gated backfill, with the three POC tools | `ctx.securityPocKb` |
| [`cinlan-security-scope`](cinlan-security-scope/README.md) | Host service and grant store behind the authorization-scope guard, with its per-session tool gate | `ctx.securityScope` |
| [`cinlan-security-backend`](cinlan-security-backend/README.md) | Host service for the local and ssh-exec execution backends, with the guarded `security_exec` tool | `ctx.securityBackend` |
| [`cinlan-security-egress`](cinlan-security-egress/README.md) | Host service for the egress policy and the gate `security_exec` consults before it runs | `ctx.securityEgress` |
| [`cinlan-security-toolkit`](cinlan-security-toolkit/README.md) | Host service for the declared security tools, their per-backend probe and preflight, and the toolchain gate | `ctx.securityToolkit` |
| [`cinlan-security-preset`](cinlan-security-preset/README.md) | Preset row that removes denied tools from the catalog and guards every Agent of a preset with an allowlist | none |
| [`cinlan-security-bundle`](cinlan-security-bundle/README.md) | Patch-only bundle mounting the security-research services, their panel, and the six security-research Agent presets | none |
| [`client-ui-security-range`](client-ui-security-range/README.md) | Browser sidebar entry, seven read-only tabs, and the new-session control for security research | none |
| [`client-ui-security-admin`](client-ui-security-admin/README.md) | Browser Security research settings page with its seven cards, the Session panel section with its preset-fallback alert, and the Environment row | none |
| [`cinlan-redaction`](cinlan-redaction/README.md) | Host service behind the `redaction` Remote namespace: masks secrets and personal data in outbound model requests, restores the placeholders in model replies, and records each rewritten request | `ctx.redaction` |
| [`cinlan-redaction-bundle`](cinlan-redaction-bundle/README.md) | Patch-only bundle mounting the outbound request redaction service and its browser surfaces | none |
| [`client-ui-redaction`](client-ui-redaction/README.md) | Browser surfaces of outbound request redaction: the Redaction settings section and the Redaction right-column tab | none |

-----

<a id="related-documentation"></a>
## Related documentation

- [Git and task sources subsystem](../../docs/subsystems/git.md) — the `workspaceGit` and `cinlanTasks` services and their generated API.
- [Cinlan Account subsystem](../../docs/subsystems/account.md) — the account and request-authentication services.
- [Security research engagements subsystem](../../docs/subsystems/security-range.md) — the `securityRange` service and its generated API.
- [Security research settings subsystem](../../docs/subsystems/security-admin.md) — the `securityAdmin` service and its generated API.
- [Security research ledger subsystem](../../docs/subsystems/security-ledger.md) — the `securityStore`, `securityLedger`, and `securityFinding` services and their generated API.
- [Security research evidence subsystem](../../docs/subsystems/security-evidence.md) — the `securityEvidence` service, its evidence tools, and its generated API.
- [Security research score subsystem](../../docs/subsystems/security-score.md) — the `securityScore` service, its score tools, and its generated API.
- [Security research POC knowledge base subsystem](../../docs/subsystems/security-poc-kb.md) — the `securityPocKb` service, its three read-only layers, its POC tools, and its generated API.
- [Security research authorization scope subsystem](../../docs/subsystems/security-scope.md) — the `securityScope` service and its generated API.
- [Security research execution backends subsystem](../../docs/subsystems/security-backend.md) — the `securityBackend` service and its generated API.
- [Security research egress policy subsystem](../../docs/subsystems/security-egress.md) — the `securityEgress` service and its generated API.
- [Security research toolchain subsystem](../../docs/subsystems/security-toolkit.md) — the `securityToolkit` service and its generated API.
- [Security research presets subsystem](../../docs/subsystems/security-preset.md) — the six Agent presets, the tool-subset guard they carry, and the concurrency gate of the bundle.
- [Outbound request redaction subsystem](../../docs/subsystems/redaction.md) — the `redaction` service, its request rewriting, and its records.
- [Git sidebar and task sources design](../../docs/dev/git与任务来源-设计方案.md) — the confirmed direction, what landed, and what is deferred.
