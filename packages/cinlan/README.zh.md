---
description: "Cinlan 组地图：Cinlan 账号中继 bundle、任务来源服务及其面板，供用户和维护者浏览本组。"
kind: "package-group"
---

# packages/cinlan

[English](README.md) | 中文

## Summary

Cinlan 组放的是 Cinlan 自有、不属于上游 harness 的包：中继网关、带面板的任务来源，以及带面板的安全研究服务。网关只改 provider 组合，任务来源只响应浏览器调用；两者都不注册 prompt、工具或会话事件。授权范围守卫也不注册 prompt 或 schema，但它拒绝的受守卫调用会成为模型读到的失败工具结果。这里的每个包都由 profile 的 bundle 列表挂载，或由 web bundle 的工作区 Git 行挂载；没有出厂模板会选中 Cinlan 的 bundle。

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
| [`cinlan-security-range`](cinlan-security-range/README.zh.md) | securityRange Remote 命名空间背后的 Host 服务：列出台账、读取得分盘与已导出的报告 | `ctx.securityRange` |
| [`cinlan-security-admin`](cinlan-security-admin/README.zh.md) | securityAdmin Remote 命名空间背后的 Host 服务：把设置页的读写转发给拥有数据的安全服务 | `ctx.securityAdmin` |
| [`cinlan-security-store`](cinlan-security-store/README.zh.md) | 拥有演练、资产与战果的 SQLite 台账数据库的 Host 服务 | `ctx.securityStore` |
| [`cinlan-security-ledger`](cinlan-security-ledger/README.zh.md) | 演练与资产记账、台账查询与演练报告的 Host 服务，及其四个台账工具 | `ctx.securityLedger` |
| [`cinlan-security-finding`](cinlan-security-finding/README.zh.md) | 战果记录的 Host 服务，以及受守卫的 `security_finding_record` 工具 | `ctx.securityFinding` |
| [`cinlan-security-evidence`](cinlan-security-evidence/README.zh.md) | 证据账本与未决问题的 Host 服务，以及每次写入都经过的脱敏与五个证据工具 | `ctx.securityEvidence` |
| [`cinlan-security-score`](cinlan-security-score/README.zh.md) | 得分点、得分命中、机评得分面板与操作者人评分的 Host 服务，以及两个得分工具 | `ctx.securityScore` |
| [`cinlan-security-poc-kb`](cinlan-security-poc-kb/README.zh.md) | POC 知识库、三层只读检索与带证据闸门的回填的 Host 服务，以及三个 POC 工具 | `ctx.securityPocKb` |
| [`cinlan-security-scope`](cinlan-security-scope/README.zh.md) | 授权范围守卫背后的 Host 服务与授权存储，及其按会话生效的工具闸门 | `ctx.securityScope` |
| [`cinlan-security-backend`](cinlan-security-backend/README.zh.md) | local 与 ssh-exec 执行后端的 Host 服务，以及受守卫的 `security_exec` 工具 | `ctx.securityBackend` |
| [`cinlan-security-egress`](cinlan-security-egress/README.zh.md) | 出口策略的 Host 服务，以及 `security_exec` 执行前咨询的闸门 | `ctx.securityEgress` |
| [`cinlan-security-toolkit`](cinlan-security-toolkit/README.zh.md) | 声明式安全工具、按后端的能力探测与 preflight，以及工具链闸门的 Host 服务 | `ctx.securityToolkit` |
| [`cinlan-security-preset`](cinlan-security-preset/README.zh.md) | 把被 deny 的工具移出目录、并用白名单守卫预设每个 Agent 的预设行 | 无 |
| [`cinlan-security-bundle`](cinlan-security-bundle/README.zh.md) | patch-only bundle，挂载安全研究服务、它们的面板与六个安全研究 Agent 预设 | 无 |
| [`client-ui-security-range`](client-ui-security-range/README.zh.md) | 安全研究的浏览器侧栏条目、七个只读页签与新建安全会话控件 | 无 |
| [`client-ui-security-admin`](client-ui-security-admin/README.zh.md) | 浏览器「安全研究」设置页及其七张卡片、带预设回落告警的会话面板 section，以及环境行 | 无 |
| [`cinlan-redaction`](cinlan-redaction/README.zh.md) | `redaction` Remote 命名空间背后的 Host 服务：把出站模型请求里的密钥与个人信息换成占位符，把模型回复里的占位符换回原值，并记录每次改写的请求 | `ctx.redaction` |
| [`cinlan-redaction-bundle`](cinlan-redaction-bundle/README.zh.md) | 挂载出站请求脱敏服务及其浏览器界面的 patch-only bundle | 无 |
| [`client-ui-redaction`](client-ui-redaction/README.zh.md) | 出站请求脱敏的浏览器界面：「脱敏」设置分区与右侧栏「脱敏」页签 | 无 |

-----

<a id="related-documentation"></a>
## Related documentation

- [Git 与任务来源子系统](../../docs/subsystems/git.zh.md) — `workspaceGit` 与 `cinlanTasks` 服务及其生成的 API。
- [Cinlan 账号子系统](../../docs/subsystems/account.zh.md) — 账号与请求认证服务。
- [安全研究演练子系统](../../docs/subsystems/security-range.zh.md) — `securityRange` 服务及其生成的 API。
- [安全研究设置子系统](../../docs/subsystems/security-admin.zh.md) — `securityAdmin` 服务及其生成的 API。
- [安全研究台账子系统](../../docs/subsystems/security-ledger.zh.md) — `securityStore`、`securityLedger` 与 `securityFinding` 服务及其生成的 API。
- [安全研究证据子系统](../../docs/subsystems/security-evidence.zh.md) — `securityEvidence` 服务、它的证据工具及其生成的 API。
- [安全研究得分子系统](../../docs/subsystems/security-score.zh.md) — `securityScore` 服务、它的得分工具及其生成的 API。
- [安全研究 POC 知识库子系统](../../docs/subsystems/security-poc-kb.zh.md) — `securityPocKb` 服务、它的三层只读检索、它的 POC 工具及其生成的 API。
- [安全研究授权范围子系统](../../docs/subsystems/security-scope.zh.md) — `securityScope` 服务及其生成的 API。
- [安全研究执行后端子系统](../../docs/subsystems/security-backend.zh.md) — `securityBackend` 服务及其生成的 API。
- [安全研究出口策略子系统](../../docs/subsystems/security-egress.zh.md) — `securityEgress` 服务及其生成的 API。
- [安全研究工具链子系统](../../docs/subsystems/security-toolkit.zh.md) — `securityToolkit` 服务及其生成的 API。
- [安全研究预设子系统](../../docs/subsystems/security-preset.zh.md) — 六个 Agent 预设、它们自带的工具子集守卫，以及 bundle 的并发闸门。
- [出站请求脱敏子系统](../../docs/subsystems/redaction.zh.md) — `redaction` 服务、它的请求改写及其记录。
- [Git 侧栏与任务来源设计方案](../../docs/dev/git与任务来源-设计方案.md) — 已确认的方向、已落地内容和延后事项。
