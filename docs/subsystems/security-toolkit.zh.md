# 安全研究工具链

[English](security-toolkit.md) | 中文

一个 Host 服务把 `security_exec` 限制在部署声明过的工具之内，并报告每个后端实际装了什么。它不安装也不修复，并且不新增工具、schema、提示段或会话事件。

## Probe and preflight

[`clh-cinlan-security-toolkit`](../../packages/cinlan/cinlan-security-toolkit/README.zh.md) 拥有 `ctx.securityToolkit` 与声明式工具清单。一次探测在一个后端上运行每个声明工具的命令：命令退出码为零则 `present`，所有命令都跑完且退出码非零则 `missing`，有命令读不到则 `unknown`——声明了版本命令而版本读不到时，该工具是 `unknown` 而不是 present。结论按后端缓存 `probeTtlMs`。`preflight()` 把连通性、host-key、出口身份、后端声明的口池、工具链与资源折成每个后端一个状态，其中读不到的一项是 `unknown`，绝不是 `ok`。口池一项只有在口池的包裹程序——以及配置了出口 DNS 探针时该探针的程序——是已声明且在该后端上 present 的工具时才是 `ok`。当[授权范围](security-scope.zh.md)服务报告 `open` 时，已声明工具缺失的工具链项为 `ok`（并点名该工具），清单为空时也是 `ok`，因为两者都不妨碍该后端执行命令；读不到的工具仍是 `unknown`。

## Decisions

该服务在 `ctx.securityBackend` 上注册一个闸门，由 `security_exec` 工具体在真正执行前咨询。命令的第一个 `argv` 条目必须等于某个声明过的工具名，且该工具在所选后端上必须是 `present`；`missing` 与 `unknown` 一律拒绝。拒绝文案给出三条出路：在该后端安装该工具、改用该工具 present 的后端（服务会探测其他已注册后端来回答）、或改用覆盖同一 action 类别且在该后端 present 的另一个声明工具。服务还注册一条代理策略，回答某个已声明工具为「在本机运行、流量经隧道离开」的命令写明的 `proxyArgs`；没有写明的工具不回答，因此这样的隧道调用被拒。请求带 `open: true` 时，清单未声明的程序不做存在性检查直接放行，因为没有授权记录约束这次调用；已声明的工具在两种模式下都保留存在性检查。

清单、结论与 preflight 类型随服务方法一起记录在包 README 里。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
