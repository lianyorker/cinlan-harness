---
description: "securityRange Remote 命名空间，以及列出演练、资产、战果、证据、未决问题、机评得分、POC 库与已导出报告的只读面板。"
---

# 安全研究演练

[English](security-range.md) | 中文

一个 Host 服务为「安全研究」面板提供列表。它对模型不可见：它通过自己的 Remote 命名空间回答浏览器调用，不注册任何 prompt、工具或会话事件。

## 演练列表

[`clh-cinlan-security-range`](../../packages/cinlan/cinlan-security-range/README.zh.md) 拥有 `ctx.securityRange` 与 `securityRange` Remote 命名空间的 Host 侧，并读取 `ctx.securityStore` 持有的[台账](../../packages/cinlan/cinlan-security-store/README.zh.md)。`listEngagements()` 按创建时间从新到旧返回演练摘要，数量受 `maxEngagements` 配置上限约束；`listAssets(engagementId, options)`、`listFindings(engagementId, options)`、`listEvidence(engagementId, options)`、`listResidualUnknowns(engagementId, options)`、`listScoreHits(engagementId, options)` 与 `listPocs(options)` 各回答一页带续页游标的有界结果；`getScoreBoard(engagementId)` 返回机评得分盘；`getReport(engagementId)` 返回受 `maxReportBytes` 约束的已导出报告。存储的拒绝会变成 `security-range/unknown-engagement`、`security-range/invalid-request` 或 `security-range/read-failed`；报告不存在是 `security-range/report-missing`。

浏览器半边 [`clh-client-ui-security-range`](../../packages/cinlan/client-ui-security-range/README.zh.md) 挂载该命名空间，并在当前 Peer 可以调用 `securityRange/listEngagements` 期间注册侧栏条目与主面板，并在可以调用填某个页签的端点期间注册该页签主体。面板对台账是只读的：它选择演练、在资产、战果、证据、未决问题、得分、知识库与报告页签之间切换，提供一个重新读取台账的刷新，并用一段可编辑的起手式启动安全研究会话。屏幕上的会话运行 security-research 预设时，同一个浏览器半边还注册两个只读右栏页——目标详情与得分明细——展示面板所选的那个演练；该选择由每个插件 fiber 里的一个 owner 持有并与这两个页共享。

线类型随 Remote 调用记录在包 README 里：演练摘要、台账记录、台账页、得分盘与报告。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
