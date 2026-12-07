---
description: "The Cinlan group map: the Cinlan account relay bundle and the task-source services and panel, for users and maintainers navigating the group."
kind: "package-group"
---

# packages/cinlan

English | [中文](README.zh.md)

## Summary

The Cinlan group holds the packages that are Cinlan's own rather than the upstream harness: the relay gateway a profile stacks for the Cinlan API, and the task sources with their browser panel. None of them is model-visible: the gateway changes provider composition only, and the task sources answer browser calls over their Remote namespace and register no prompt, tool, or session event. Every package here is mounted by a profile's own bundle list or by the web bundle's row for the workspace git service; no shipped profile template selects a Cinlan bundle.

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

-----

<a id="related-documentation"></a>
## Related documentation

- [Git and task sources subsystem](../../docs/subsystems/git.md) — the `workspaceGit` and `cinlanTasks` services and their generated API.
- [Cinlan Account subsystem](../../docs/subsystems/account.md) — the account and request-authentication services.
- [Git sidebar and task sources design](../../docs/dev/git与任务来源-设计方案.md) — the confirmed direction, what landed, and what is deferred.
