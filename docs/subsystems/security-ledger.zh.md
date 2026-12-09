---
description: "安全台账存储、带四个工具的台账服务，以及带受守卫记录工具的战果服务。"
---

# 安全研究台账

[English](security-ledger.md) | 中文

三个 Host 服务保存一次安全研究演练的台账。存储拥有数据库，台账服务拥有演练与资产的记账以及报告，战果服务拥有战果记录。其中两个只在预设挂载其会话入口的位置对模型可见；存储从不对模型可见。

## 台账存储

[`clh-cinlan-security-store`](../../packages/cinlan/cinlan-security-store/README.zh.md) 拥有 `ctx.securityStore` 与 SQLite 数据库 `$CLH_HOME/security/ledger.db`，其中持有 `engagement`、`asset`、`finding`、`evidence`、`evidence_verification` 与 `residual_unknown` 六张表。它打上单调的 schema 版本与应用 id，按有序步骤逐级升级旧版本，并拒绝属于别的应用的数据库、更新的版本、没有对应升级步骤的版本，或缺少表结构的数据库。每次写入与每次按演练范围的读取都要求该演练已存在，每次列表都是一页有界结果，其续页游标由存储校验。连接属于服务实例，并随挂载它的 fiber 一起关闭。每次打开时它都幂等地导入第一个里程碑的演练文件，且绝不覆盖表里已有的行，因此表是权威。

## 台账与战果

[`clh-cinlan-security-ledger`](../../packages/cinlan/cinlan-security-ledger/README.zh.md) 拥有 `ctx.securityLedger`：打开演练、记录资产、回答一次有界的台账查询，以及把某个演练的 Markdown 报告写到 `$CLH_HOME/security/reports/<engagementId>/report.md`。它的[会话入口](../../packages/cinlan/cinlan-security-ledger/README.zh.md#session-entry)注入 `securityLedger`、`securityScope` 与 `tools`，声明 `security_asset_record` 受守卫——目标参数 `target`，动作参数 `action`——并注册 `security_engagement_open`、`security_asset_record`、`security_ledger_query` 与 `security_report_export`；资产工具体在写入之前自己询问授权守卫，放行的授权随资产一起落库。

[`clh-cinlan-security-finding`](../../packages/cinlan/cinlan-security-finding/README.zh.md) 拥有 `ctx.securityFinding`：记录一条战果及其严重度与不透明证据 id。它的[会话入口](../../packages/cinlan/cinlan-security-finding/README.zh.md#session-entry)以同样方式声明 `security_finding_record` 受守卫并注册它；战果通过台账查询读回，因此这里没有列表工具。两个入口都没有被任何出厂 profile 或 bundle 挂载；由预设挂载。

线类型随 Remote 调用与台账工具记录在各包 README 里：演练摘要、资产与战果记录，以及台账页。[证据子系统](security-evidence.zh.md)拥有同一个数据库里的证据行与未决问题。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
