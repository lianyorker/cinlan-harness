# 安全研究执行后端

[English](security-backend.md) | 中文

一个 Host 服务拥有声明的执行后端，并在时间、输出与并发界限内，在其中一个后端上运行一条命令；一个会话入口把这份能力作为受守卫的 `security_exec` 工具提供给会话。没有该入口的会话不存在这个工具。

## 后端与执行

[`clh-cinlan-security-backend`](../../packages/cinlan/cinlan-security-backend/README.zh.md) 拥有 `ctx.securityBackend`。后端要么是 `local`——本机——要么是 `ssh-exec`，后者针对 OpenSSH 别名或 `user@host[:port]` 目标运行原生 `ssh` 客户端，所以远端主机不需要安装任何 helper。`describe()` 回答解析后的连接以及它前面的主机链路——直连、`-J` 跳板链路，或在跳板上启动第二个 ssh 的嵌套链路——`run()` 执行一条命令：预算以 `maxTimeoutMs` 为上限，每条输出流保留 `maxOutputBytes`，一个后端同时接纳 `maxConcurrentPerBackend` 条命令。ssh-exec 执行先逐跳走完链路，检查每一跳的主机密钥、pin 的指纹与有效 ssh 配置，任何一跳不应答就什么也不执行。`putFile()` 与 `getFile()` 用 `scp` 在同一条链路上搬运一个有界文件，执行请求还可以开一个 `-R` 反向转发。`openTunnel()` 在走完同一条链路之后打开一条动态转发隧道——本机回环上的一个 SOCKS 端口，其连接从 `ssh-exec` 后端的最终主机出去——并在调用方用完时连同整个进程范围一起关闭。每次失败都是带稳定错误码的 `SecurityBackendError`。

后端还可以声明口池——已经在它上面监听的 SOCKS 端点、让命令使用其中之一的包裹程序、每个动作类别默认走哪个条目，以及后端上已经存在的包裹程序配置文件的路径模板。点名 `proxyEntryId` 的命令由 `run()` 用该包裹程序逐词裹起来，在最终一跳执行，并且不在那里写任何文件；endpoint 形态、条目 id、阶段映射、包裹程序或配置路径模板不可用的声明在加载期被拒。

`ssh-helper` 后端经官方 ssh 服务与装在其主机上的版本匹配 helper 运行命令、文件与终端，并且在打开任何连接之前拒绝官方连接无法承载的每个声明：跳板链、`accept-new`、以及 OpenSSH 配置没有声明的身份文件或端口。`openTerminal()` 在后端上打开一个受管的持久会话；它是服务能力，没有任何工具把它提供给模型。

## 会话入口

[`clh-cinlan-security-backend/session`](../../packages/cinlan/cinlan-security-backend/README.zh.md#session-entry) 是函数插件，注入 `securityBackend`、`securityScope`、`tools`、`securityEgress` 与 `securityToolkit`。它声明 `security_exec` 受守卫，并在挂载它的 context 里注册该工具；缺少注入会让该入口保持未激活。工具体自己询问授权守卫，应用授权存储只记录、不解释的那一条规则——授权必须点名后端——随后询问注册在 `ctx.securityBackend` 上的每个闸门该命令是否可以运行。[出口](security-egress.zh.md)与[工具链](security-toolkit.zh.md)服务拥有这些闸门、它们的稳定码与面向模型的理由；工具体原样抛出拒绝的闸门交回的错误。所选后端声明了口池时，调用经它动作类别映射到的条目离开——先看授权自己的 `proxyEntries`，再看后端的阶段默认值，两者都没有点名就不走代理——而口池没有声明的条目在询问任何闸门之前被拒；授权把该动作映射到某个条目、而这次调用无法经口池条目离开——所选后端没有口池，或这是一次隧道调用——时同样被拒。调用可以点名 `tunnelBackend`，此时命令跑在本机、流量经隧道从那台主机出去：工具体把这条路径限制在侦察，拒绝声明里没有代理参数的工具，为这次调用开一条隧道，追加声明的代理参数，并在任何结局里关闭隧道。在 `open` 授权下（放行结果带 `open: true`）授权的任何字段都不约束这次调用：所有已注册后端都可以执行它；点名的后端 id 不在注册表里时，如果恰好只注册了一个 `local` 后端就回退到本机后端；交给每个闸门的请求带 `open: true`。 没有任何出厂 profile 或 bundle 挂载该入口；由预设挂载。

后端、请求与结果类型随服务方法一起记录在包 README 里。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
