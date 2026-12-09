---
description: "安全证据账本：内容寻址的证据、演练的未决问题，以及每次台账写入都要经过的脱敏。"
---

# Security research evidence

[English](security-evidence.md) | 中文

## Evidence ledger

[`clh-cinlan-security-evidence`](../../packages/cinlan/cinlan-security-evidence/README.zh.md) 拥有 `ctx.securityEvidence`：`ctx.securityStore` 持有的[台账](../../packages/cinlan/cinlan-security-store/README.zh.md)里的证据行与未决问题。证据行是内容寻址的，所以重复记录同一条证据会返回台账已持有的那一行；每次读取都会重算摘要，内容不再哈希到自身 id 的行不会被返回而是被报告。`observed` 证据需要 verified result，`subagent-report` 永远不能是 `observed`；一次核实把声称确认成 observed（在它旁边加一行 observed 证据），或把一行标记为 contradicted，两种情况都写一行审计记录。未决问题是演练还没有用证据回答的问题；它的 id 哈希空白归一化后的问题与其 domain，已 resolved 或 withdrawn 的问题不能重新打开。

它的[会话入口](../../packages/cinlan/cinlan-security-evidence/README.zh.md#session-entry)注入 `securityEvidence`、`securityScope` 与 `tools`，声明 `security_evidence_record` 与 `security_evidence_verify` 受守卫 —— target 参数 `target`，action 参数 `action` —— 并注册 `security_evidence_record`、`security_evidence_verify`、`security_residual_record`、`security_residual_update` 与 `security_evidence_query`；两个受守卫的工具体在写入前自己询问授权守卫。没有任何出厂 profile 或 bundle 挂载该入口；由预设挂载。

## Redaction

每个自由文本字段在落库前都在写入的那个操作里经过同一个纯函数：地址、域名、端口、账号名、token、API key 与口令哈希变成固定占位符，`redactPatterns` 里的部署规则在内置规则之后运行，脱敏后仍像凭据的值被整值扣下并存为 `{redacted}`。`target` 列保持明文，因为它是台账的主体。台账文件 `$CLH_HOME/security/ledger.db` 禁止提交到仓库，也禁止放在同步盘上。

线类型随 Remote 调用与证据工具一起写在各包 README 里：证据与核实记录、未决问题，以及台账页。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
