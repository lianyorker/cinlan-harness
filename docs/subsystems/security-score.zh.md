---
description: "安全机评得分：作为数据的 25 个得分点、去重与封顶引擎、凭 observed 证据记录的命中、得分面板，以及操作者的人评分。"
---

# Security research score

[English](security-score.md) | 中文

## Machine score

[`clh-cinlan-security-score`](../../packages/cinlan/cinlan-security-score/README.zh.md) 拥有 `ctx.securityScore`：得分点、得分命中，以及决定哪些命中计分的面板。25 个出厂得分点是数据，播种进 [台账](../../packages/cinlan/cinlan-security-store/README.zh.md) `ctx.securityStore` 持有的 `score_point` 表，行一旦存在就永不被覆盖；部署通过 `scorePoints` 或 `saveScorePoint()` 覆盖、停用或新增得分点，没有任何模型工具能编辑它们。一条命中点名它的得分点、它达到的档位、它所针对的主机，以及证明它的证据，只有当引用的证据里至少一行是同一演练里 `observed` 且 active、并且命中回答了该得分点的验收口径时才会落库。

所有总分都由一个纯引擎判定：它先搁置永远不计分的命中，每个（得分点, 口径键）桶里保留最好的一条，再按分值从高到低给每个得分点封顶。无法与另一条命中区分开的命中不参与去重，所以认不出的服务或系统永远不会吃掉真实成果。档位分值按单位计一次，大数据规模让它翻倍，IPv6 成果让它乘三而不抬高上限。

它的[会话入口](../../packages/cinlan/cinlan-security-score/README.zh.md#session-entry)注入 `securityScore`、`securityScope` 与 `tools`，把 `security_score_record` 声明为受守卫 —— target 参数 `target`，action 参数 `action` —— 并注册 `security_score_record` 与 `security_score_board`；受守卫的工具体在写入前自己再问一次授权守卫。没有任何出厂 profile 或 bundle 挂载该入口；预设会挂载。

## Human score

人评分是操作者对一次任务质量的判断：五个阶段分减去 OPSEC 扣分，不设下限，按自己的刻度定级。它存在自己的表里，只能通过 `recordHumanScore()` 写入，且永远不与机评分相加；面板永远不含它，[报告](../../packages/cinlan/cinlan-security-ledger/README.zh.md) 把两者并列打印并写明这一点。G2 数据成果与 G8 兜底条款不自动计分，留给人。

线类型与 Remote 调用、得分工具一起写在包 README 里：得分点、得分命中、面板与人评分。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
