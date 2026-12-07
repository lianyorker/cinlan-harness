---
description: "Cinlan 组地图：Cinlan 账号中继 bundle、任务来源服务及其面板，供用户和维护者浏览本组。"
kind: "package-group"
---

# packages/cinlan

[English](README.md) | 中文

## Summary

Cinlan 组放的是 Cinlan 自有、不属于上游 harness 的包：profile 叠加的 Cinlan API 中继网关，以及任务来源及其浏览器面板。它们都对模型不可见：网关只改 provider 组合，任务来源只通过 Remote 命名空间响应浏览器调用，不注册任何 prompt、工具或会话事件。这里的每个包都由 profile 自己的 bundle 列表挂载，或由 web bundle 里的工作区 Git 服务行挂载；没有任何出厂 profile 模板会选中 Cinlan 的 bundle。

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`cinlan-account`](cinlan-account/README.md) | patch-only bundle，为 profile 加入 Cinlan API 中继路由 | 无 |
| [`cinlan-tasks`](cinlan-tasks/README.md) | GitHub、GitLab、Gitee 任务来源与议题—会话关联的 Host 服务 | `ctx.cinlanTasks` |
| [`cinlan-tasks-bundle`](cinlan-tasks-bundle/README.md) | patch-only bundle，挂载任务来源服务及其面板 | 无 |
| [`client-ui-tasks`](client-ui-tasks/README.md) | 任务来源面板与工作区变更页 | 无 |

-----

<a id="related-documentation"></a>
## Related documentation

- [Git 与任务来源子系统](../../docs/subsystems/git.zh.md) — `workspaceGit` 与 `cinlanTasks` 服务及其生成的 API。
- [Cinlan 账号子系统](../../docs/subsystems/account.md) — 账号与请求认证服务。
- [Git 侧栏与任务来源设计方案](../../docs/dev/git与任务来源-设计方案.md) — 已确认的方向、已落地内容和延后事项。
