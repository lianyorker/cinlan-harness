---
description: "安全研究工具链：ctx.securityToolkit 背后声明式工具清单、按后端的能力探测与 preflight 报告，以及 security_exec 工具在执行前咨询的闸门。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-toolkit

[English](README.md) | 中文

## Summary
用这个包把 `security_exec` 限制在部署声明过的工具之内，并知道每个后端实际装了什么。Host 服务持有声明式工具清单、为这些工具探测每个后端，并为每个后端报告一个 preflight 状态。它只报告，不安装也不修复。它自己不注册工具、不注册监听；它只在 `ctx.securityBackend` 上注册一个闸门，由 `security_exec` 工具体在真正执行前咨询。

## Table of Contents
- [Use this package](#use-this-package)
- [Probing](#probing)
- [Preflight](#preflight)
- [Decisions](#decisions)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 Host 服务挂在安全研究组合所在的位置。它注入 `securityBackend` 与 `securityEgress`；两者缺一的组合会加载失败。
| Method | Returns | Purpose |
|---|---|---|
| `probe(backendId, { force?, signal? })` | `BackendToolchain` | 为每个声明过的工具探测一个后端并缓存结论 |
| `describe(backendId)` | `BackendToolchain \| undefined` | 回答缓存的结论；从未探测过的后端得到 `undefined` |
| `invalidate(backendId)` | `void` | 丢弃某个后端的结论，下一次裁决重新探测 |
| `preflight(backendId, { force?, signal? })` | `PreflightReport` | 把连通性、host-key、跳板链路、逐跳信任、出口身份、后端声明的口池、工具链、资源报告为一个状态 |
| `authorize(request)` | `SecurityExecGateDecision` | `security_exec` 咨询的闸门：`allow`，或带 `SecurityToolkitError` 的 `deny` |

每次拒绝都是一个 `SecurityToolkitError`，带以下稳定码之一：`SECURITY_TOOLKIT_INVALID_CONFIG`、`SECURITY_TOOL_NOT_DECLARED`、`SECURITY_TOOL_MISSING`、`SECURITY_TOOL_UNKNOWN`。
### Deployment knobs
| Field | Default | Meaning |
|---|---|---|
| `tools` | `[]` | 声明过的工具；默认不声明任何工具 |
| `probeTtlMs` | `600000` | 一次探测的结论保持新鲜的时间 |
| `probeTimeoutMs` | `15000` | 一条探测命令可用的时间 |

### Declared tools
一条声明是 `{ name, probeArgv, versionArgv?, requiredFor, proxyArgs? }`。`probeArgv` 证明该工具在后端上可用：退出码为零表示 present，其他退出码表示 missing。其中的字面量 `{locator}` 在 Windows 上被替换为 `where.exe`，在 POSIX 上被替换为 `which`。声明了 `versionArgv` 时它也必须作答：读不到版本的工具是 `unknown`，绝不算 present。`requiredFor` 列出该工具服务的 action 类别，只用于给出等价工具。一个名字只能声明一次；同名第二次声明会让服务在加载时失败。

`proxyArgs` 列出隧道调用为跑在本机的命令追加的词：词里的字面量 `{socks}` 被替换为隧道的 SOCKS 端点，其余词原样传入，其中任何一个词都不经过任何 shell。至少要有一个词包含 `{socks}`，否则该声明会让服务在加载时失败——带不了端点的声明会让隧道调用在完全没有代理的情况下运行。声明 `proxyArgs` 等于向系统断言该工具会把流量发往这些参数指定的代理；没有任何东西能强制这条断言。

<a id="probing"></a>
## Probing
一次探测经 `ctx.securityBackend.run()` 在一个后端上运行每个声明工具的命令。本机上的后端运行本机平台的定位器；另一台主机上的后端——没有任何声明说明它的平台——两种平台形式都试。任一形式退出码为零则 `present`；所有形式都跑完且退出码非零则 `missing`；有形式读不到——命令起不来、超时、被繁忙的后端拒绝、或被信号结束——则 `unknown`。结论按后端缓存 `probeTtlMs`；同一后端的并发裁决共用一次探测。

<a id="preflight"></a>
## Preflight
每个后端一份报告，含八项——连通性、host-key、跳板链路、逐跳信任、出口身份、口池、工具链、资源——每项是 `ok`、`need-config`、`blocked` 或 `unknown`。口池一项读取后端声明的口池：没有声明口池的后端是 `ok`；声明了口池的后端，只有当它的包裹程序——以及配置了出口 DNS 探针时该探针的程序——是已声明且在该后端上 `present` 的工具时才是 `ok`。没有声明的程序是 `need-config`，已声明但 `missing` 的是 `blocked`，存在性读不到的是 `unknown`。跳板链路一项读取后端解析出的跳：直接到达的后端是 `ok`，某一跳走不通的链路是 `blocked`，嵌套链路会说明命令与输出经过跳板 shell。逐跳信任一项只有在每一跳都以被接受的主机密钥完成连接时才是 `ok`。总状态取最差的一项：`blocked`、然后 `need-config`、然后 `unknown`、最后 `ok`。读不到的一项是 `unknown`，绝不是 `ok`：没有声明工具的部署没有东西可跑，因此连通性、host-key 与资源读作 `unknown`，工具链读作 `need-config`。出口一项读取出口服务自己的验证结果。preflight 不安装、不修复、不配置任何东西。

<a id="decisions"></a>
## Decisions
闸门在真正执行的那个操作里、`ctx.securityBackend.run()` 之前被询问。命令的第一个 `argv` 条目必须等于某个声明过的工具名，否则以 `SECURITY_TOOL_NOT_DECLARED` 拒绝，理由里列出已声明的工具。声明过的工具在所选后端上必须是 `present`；`missing` 与 `unknown` 一律拒绝。拒绝文案给出三条出路：在该后端安装该工具、改用该工具 present 的后端（服务会探测其他已注册后端来回答）、或改用覆盖同一 action 类别且在该后端 present 的另一个声明工具。每次裁决写一行 Host 日志，记后端、action、target、grant、工具、状态与版本。

在 `open` 授权下请求带 `open: true`，清单不再是白名单：清单未声明的程序不做存在性检查直接放行，因为没有授权记录约束这次调用。已声明的工具在两种模式下都保留存在性检查，所以已声明但在该后端上 `missing` 或 `unknown` 的工具仍以同样的理由被拒。preflight 没有请求可读，于是向授权服务询问模式：服务报告 `open` 时，已声明工具缺失的工具链项为 `ok` 并在 detail 里点名该工具，清单为空时也是 `ok`，因为两者都不妨碍该后端执行命令。存在性无法读取的工具仍是 `unknown`；没有声明任何工具时，连通性、host-key 与资源同样是 `unknown`，因为什么都没有运行。没有授权服务的组合保持 strict 的判读。

经后端口池某个条目离开的命令由后端服务包裹，本闸门仍然读命令自己的第一个 `argv` 条目：包裹程序是否存在属于 preflight 的口池项与出口服务的职责，不是第二份白名单。

服务还在 `ctx.securityBackend` 上注册一条代理策略，回答某个已声明工具写明的 `proxyArgs`；没有写明的工具、以及没有任何声明点名的程序，回答 `undefined`。`security_exec` 工具体在打开隧道之前询问它，所以没有代理参数的工具的隧道调用，会在本来要执行它的那个操作里被拒。

## Model Experience

### A refused security_exec call

#### What the model sees

本包不新增工具、schema 或提示段。模型只在 `security_exec` 拒绝一次调用时看到它：拒绝文案就是那条失败工具结果的正文，并给出三条出路。

##### Refusal of a tool the selected backend does not have

```markdown
Tool "security_exec" cannot run "nmap" on backend "ops-vm": that tool is not installed there. Three ways forward: (1) ask the user to install "nmap" on backend "ops-vm"; (2) call it again with "backend" set to one where "nmap" is present: lab-local; (3) use another declared tool that covers the "scan" action and is present on "ops-vm": masscan.
```

##### Refusal of a program this deployment does not declare

```markdown
Tool "security_exec" cannot run "curl": only the tools this deployment declares may be run, and "curl" is not one of them. Declared tools: nmap, masscan. Call it again with one of those, or ask the user to declare "curl" in the security toolchain configuration.
```

#### Token effect

模型调用 `security_exec` 之前零 token。每次拒绝给该会话的历史增加一条失败的工具结果；拒绝文案最多列出其他后端与等价工具，绝不含地址或凭据。

#### KV Cache effect

只追加；拒绝是复用前缀之后的一条新工具结果，不使任何已有 KV-cache 条目失效。

## Known Limitations and Deferred Work
- 结论缓存 `probeTtlMs`，因此探测之后才装上的工具，要等这段预算结束或用 `invalidate()` 失效该后端才会被看到。
- 声明的工具名必须与命令的第一个 `argv` 条目完全相等：绝对路径或带可执行后缀的名字会被拒绝，而不是被匹配。
- 拒绝时会探测其他已注册后端以给出替代方案，因此变更之后的第一次拒绝可能每个后端各花一次探测。
- 没有任何后端声明说明平台，因此另一台主机上的后端总是两种定位器形式都试。

- `open` 授权下未声明的程序不做存在性检查就运行，本包不陈述它是否已安装；没装时由命令本身失败。
- 本服务只报告：从不安装缺失的工具、从不改动后端配置、从不修复被拒的 host key。
- `proxyArgs` 声明是本包无法核实的断言：它点名工具会拿到哪些参数，而不是工具确实把流量路由到这些参数的证明。写错的声明会让隧道调用的流量从本机离开，这是隧道路径的残留风险。
- 工具的 `proxyArgs` 追加在模型写下的命令之后；从环境变量或自己的配置文件读取代理的工具不在声明的覆盖范围内。
