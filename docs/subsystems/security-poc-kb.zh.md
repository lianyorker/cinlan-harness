---
description: "安全 POC 知识库：绑定指纹的可复用记录、三层只读检索，以及带证据闸门的回填。"
---

# 安全研究 POC 知识库

[English](security-poc-kb.md) | 中文

## 知识库

[`clh-cinlan-security-poc-kb`](../../packages/cinlan/cinlan-security-poc-kb/README.zh.md) 拥有 `ctx.securityPocKb`：可复用的 POC 记录、对它们的检索，以及记录某条记录实际表现如何的回填。一条记录写明它所绑定的指纹——它针对的产品、版本或 banner——并且可以不写 engagement，因为一个 POC 可能在多个 engagement 之间复用。行存放在 `ctx.securityStore` 持有的[账本](../../packages/cinlan/cinlan-security-store/README.zh.md)的 `poc`、`poc_fts` 与 `poc_use` 表中；`poc_fts` 是覆盖 title、body 与 tags 的 FTS5 索引，每次写入都会维护。若运行时的 SQLite 无法创建 FTS5 表，加载会以 `SECURITY_POC_FTS_UNAVAILABLE` 失败，而不会退化成更慢的检索。

## 三层只读检索

一次检索会读三层，并报告每层各自答了什么。知识库最先被读：绑定该指纹的记录、然后是查询在全文中命中的记录、调用未带查询时则是最近更新的记录。随后是部署配置的 playbook 文件，最后是本机的 nuclei 模板；这两层都按同样的词作为文本匹配。每条命中都写明它来自哪一层、来自哪里，每条知识库命中都如实带上它成功过多少次——账本怎么计数就怎么暴露——任何记录都不会被自动禁用或降权。读不到的一层写进 `skipped`，被上限截断的一层写进 `truncated`；两者都不会阻断其它层。任何一层都不触达目标，也永远不会执行模板：`security_exec` 仍是唯一的执行入口。

## 会话入口

它的[会话入口](../../packages/cinlan/cinlan-security-poc-kb/README.zh.md#session-entry) 注入 `securityPocKb`、`securityScope` 与 `tools`，声明 `security_poc_record` 与 `security_poc_backfill` 受守卫——目标参数 `target`，动作参数 `action`——并注册这两个工具与 `security_poc_search`；受守卫的工具体在写入前自己再问一次授权守卫。检索只读本机，因此不受守卫。没有任何出厂 profile 或 bundle 挂载这个入口；preset 才会挂。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
