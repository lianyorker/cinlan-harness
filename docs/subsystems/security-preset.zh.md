---
description: "六个安全研究 Agent 预设：每个预设组合了什么、它们自带的工具子集守卫，以及声明它们的 bundle 的并发闸门。"
kind: "subsystem-reference"
---

# 安全研究预设

[English](security-preset.md) | 中文

## Summary

一个指挥预设与五个角色预设，由 `@cinlan/cinlan-security-bundle` 在 `presets/security-research.patch.yml` 里声明。每个预设都组合七个安全 `/session` 入口、只读研究工具、编排工具、工具子集守卫与该角色的 persona。只有指挥能派活，且只能派给这五个角色。

## The presets

| Preset | Role | Delegates |
|---|---|---|
| `security-research` | 指挥：授权核对、派活、验收、收口报告 | 派给下面五个角色 |
| `security-recon` | 侦察与资产测绘 | 否 |
| `security-assess` | 攻击面梳理 | 否 |
| `security-vuln` | 漏洞验证 | 否 |
| `security-exploit` | 利用与权限获取 | 否 |
| `security-internal` | 内网横向 | 否 |

每个预设都带同样的行，因为在父 Agent 的 setup context 里做的注册到不了子 Agent：scope、backend、ledger、finding、evidence、score 与 POC 包的七个 `/session` 入口；只注册 `read` 的 `tool-fs`；`tool-fs-search`；`tool-web`；`tool-todo`；`tool-subagent-control`；`@cinlan/clh-cinlan-security-preset`；以及 `@cinlan/clh-persona`。指挥额外挂 `tool-subagent`，其 `allowedAgentPresets` 列出五个角色，派活树因此保持两层。

没有任何预设挂 PTC root、插件管理器，或任何能改组合或改授权的行。

## The tool subset

[`clh-cinlan-security-preset`](../../packages/cinlan/cinlan-security-preset/README.zh.md) 在预设的 scope 里装两层。deny 列表喂给 `ctx.tools.restrict({ deny })`，把一个名字从由该预设组合出的每个 Agent 的目录与系统提示里移除，无论它来自 Host 平面还是来自预设自己的行。白名单喂给 `ctx.tools.guard()`，在执行点拒绝白名单之外的每次调用——包括 Agent 自己 context 注册的工具，那种工具任何限制都遮蔽不到。两个列表都命中的名字以 deny 为准。

默认白名单装十六个安全工具、`read`、`glob`、`grep`、`web_search`、`web_fetch`、`skill`、`subagent`、`list_agents`、`send_message` 与 `todo_write`；角色预设传的是同一份列表去掉 `subagent`。`present` 除非设置 `allowPresent` 否则被拒；`run_code` 由守卫拒绝，因为 `restrict()` 不能点名保留的 PTC 入口。

## The concurrency gate

subagent registry 是 Host 服务，所以预设带不了自己的上限。bundle patch 用 `maxActiveSubagents: 3` 覆盖 base 的 `subagent` 行：叠了 `@cinlan/cinlan-security-bundle` 的 profile，其每棵 subagent 树最多三个活跃子 agent。

## Further exploration

- [安全研究授权范围](security-scope.zh.md) —— 每个预设都挂的授权存储与按会话生效的闸门。
- [安全研究执行后端](security-backend.zh.md) —— `security_exec`，角色唯一的执行入口。
- [Subagent 子系统](subagent.zh.md) —— 指挥派活所经过的提供者 registry、激活与深度预算。
