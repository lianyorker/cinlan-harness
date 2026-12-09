---
description: "securityAdmin Remote 命名空间：设置页对授权存储、执行后端、出口记录、工具链发现、得分点与人评的读写。"
---

# 安全研究设置

[English](security-admin.md) | 中文

一个 Host 服务支撑安全研究设置页。它对模型不可见：它通过自己的 Remote 命名空间回答浏览器调用，不注册任何 prompt、工具或会话事件。

## 设置的读写

[`clh-cinlan-security-admin`](../../packages/cinlan/cinlan-security-admin/README.zh.md) 拥有 `ctx.securityAdmin` 与 `securityAdmin` Remote 命名空间的 Host 侧。它自身不含任何规则：每个方法都转发给拥有数据的服务，并把缺少所有者报告为 `security-admin/service-unavailable`，所以只挂了安全树一部分的组合照样能加载它。`listGrants()`、`saveGrant(grant)` 与 `removeGrant(id)` 读写[授权存储](../../packages/cinlan/cinlan-security-scope/README.zh.md)；`listBackends()`、`describeBackendConfig()`、`describeEgressConfig()`、`verifyEgress(backendId?)` 与 `invalidateEgress(backendId?)` 读取[后端](../../packages/cinlan/cinlan-security-backend/README.zh.md)注册表与[出口](../../packages/cinlan/cinlan-security-egress/README.zh.md)声明、触发其验证并丢弃其已缓存记录；`describeToolkit()`、`describeToolkitConfig()`、`preflight(backendId?, options?)` 与 `invalidateToolkit()` 读取[工具链](../../packages/cinlan/cinlan-security-toolkit/README.zh.md)声明与发现并重新探测它；`listScorePoints()`、`saveScorePoint(point)`、`getHumanScore(engagementId)` 与 `recordHumanScore(engagementId, input)` 读写[得分](../../packages/cinlan/cinlan-security-score/README.zh.md)服务。`describeSessionPreset(sessionId)` 通过官方的会话持久化通道读取一个会话已存的日志并回答它记录的预设；该命名空间不切换会话预设。不可用的请求是 `security-admin/invalid-request`，不存在的授权是 `security-admin/grant-missing`，未声明的后端是 `security-admin/unknown-backend`，其余失败是 `security-admin/failed`。

线类型随 Remote 调用一起记在包 README 里：授权记录与列表、后端视图与上限、出口验证与声明、工具链视图、声明与 preflight 报告、得分点、人评，以及会话预设视图。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
