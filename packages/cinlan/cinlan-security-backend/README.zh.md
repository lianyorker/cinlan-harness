---
description: "安全研究的执行后端：ctx.securityBackend 背后声明的 local 与 ssh-exec 后端、它们的有界执行，以及受守卫的 security_exec 工具。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-backend

[English](README.md) | 中文

## Summary
用这个包在授权允许的机器上运行安全研究命令。Host 服务拥有声明的后端——本机，或用原生 `ssh` 客户端到达的主机——并在时间、输出与并发三重界限内，在其中一个后端上运行一条命令。会话入口注册 `security_exec` 工具并声明它受守卫；没有挂载该入口的会话根本不存在这个工具，而 Host 服务自身不注册任何工具与监听。`ssh-helper` 后端经官方 ssh 服务与装在其主机上的 helper 运行，`openTerminal()` 在后端上打开一个受管的持久会话，`openTunnel()` 打开一条流量从 `ssh-exec` 后端主机出去的动态转发隧道，而声明了口池的后端会把命令裹起来，使它从该口池的某个条目离开。持久终端只是服务能力：本包没有任何工具把它提供给模型。
## Table of Contents
- [使用本包](#use-this-package)
- [后端](#backends)
- [执行](#runs)
- [会话入口](#session-entry)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把 Host 服务挂在安全研究组合所在的位置，并且只在它应当提供 `security_exec` 的那个 context 里挂 `@cinlan/clh-cinlan-security-backend/session`——Agent 的 setup context 或某个预设行。该服务注入 `subprocess`，不需要其他 provider。
| 方法 | 返回 | 用途 |
|---|---|---|
| `register({ id, kind, label, ssh?, concurrency?, proxy? })` | `() => Promise<void>` | 声明一个后端，并返回撤销它的 disposer |
| `describe(backendId)` | `BackendView` | 回答一个后端的种类、标签、解析后的 ssh 连接事实、它自己的并发上限与口池 |
| `ids()` | `readonly string[]` | 按注册顺序回答每个已注册后端的 id |
| `run(backendId, { argv, timeoutMs, signal, proxyEntryId? })` | `RunResult` | 在服务界限内，在一个后端上运行一条命令；请求点名条目时经该口池条目离开 |
| `registerGate(gate)` | `() => Promise<void>` | 注册一条 `security_exec` 工具体在执行命令前必须咨询的策略 |
| `gates()` | `readonly SecurityExecGate[]` | 按注册顺序回答已注册的闸门 |
| `registerProxyPolicy(policy)` | `() => Promise<void>` | 注册一条声明哪些已声明工具接受代理参数的策略 |
| `proxyArgs(program)` | `readonly string[] \| undefined` | 回答某个程序被声明的代理参数模板 |
| `openTunnel(backendId, { signal?, timeoutMs? })` | `SecurityTunnel` | 打开一条流量从后端最终主机出去的动态转发隧道 |
| `putFile(backendId, { localPath, remotePath, signal, timeoutMs? })` | `FileTransferResult` | 把一个文件从本机复制到后端的最终主机 |
| `getFile(backendId, { remotePath, localPath, signal, timeoutMs? })` | `FileTransferResult` | 把一个文件从后端的最终主机复制到本机 |
| `openTerminal(backendId, { rows, cols, terminalType, signal, timeoutMs? })` | `SecurityTerminalHandle` | 在一个后端上打开一个受管的持久终端通道 |

`RunResult` 是 `{ exitCode, stdout, stderr, truncated, durationMs }`；命令被信号结束时 `exitCode` 为 null。每次失败都是 `SecurityBackendError`，带以下稳定错误码之一：`SECURITY_BACKEND_INVALID`、`SECURITY_BACKEND_ALREADY_REGISTERED`、`SECURITY_BACKEND_UNKNOWN`、`SECURITY_BACKEND_BUSY`、`SECURITY_BACKEND_TIMEOUT`、`SECURITY_BACKEND_ABORTED`、`SECURITY_BACKEND_SPAWN_FAILED`、`SECURITY_BACKEND_UNREACHABLE`、`SECURITY_BACKEND_HOST_KEY_UNKNOWN`、`SECURITY_BACKEND_HOST_KEY_CHANGED`、`SECURITY_BACKEND_HOP_UNREACHABLE`、`SECURITY_BACKEND_HOP_UNTRUSTED`、`SECURITY_BACKEND_NESTED_UNSUPPORTED`、`SECURITY_BACKEND_CHANNEL_UNAVAILABLE`、`SECURITY_BACKEND_FILE_TOO_LARGE`、`SECURITY_BACKEND_FILE_TRANSFER_FAILED`、`SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED`、`SECURITY_BACKEND_HELPER_UNAVAILABLE`、`SECURITY_BACKEND_HELPER_MISMATCH`、`SECURITY_BACKEND_SANDBOX_DENIED`、`SECURITY_BACKEND_TUNNEL_FAILED`。
### 部署旋钮
| 字段 | 默认 | 含义 |
|---|---|---|
| `backends` | `[]` | 服务加载时注册的后端 |
| `maxTimeoutMs` | `300000` | 一次执行可申请的最长预算 |
| `maxOutputBytes` | `262144` | 每条输出流保留的字节数 |
| `maxConcurrentPerBackend` | `2` | 一个后端同时接纳的命令数，除非声明自带上限 |
| `sshExecutable` | `ssh` | 由 subprocess provider 解析的 ssh 可执行文件 |
| `sshConfigFile` | `~/.ssh/config` | ssh-exec provider 解析别名所用的 OpenSSH 配置 |
| `connectTimeoutSec` | `10` | ssh 等待 TCP 连接的秒数 |
| `graceMs` | `2000` | subprocess provider 终止命令可用的毫秒数 |
| `maxFileBytes` | `67108864` | 一次文件通道调用可搬运的最长文件 |
| `scpExecutable` | `scp` | 由 subprocess provider 解析的 scp 可执行文件 |
| `helperRequestTimeoutMs` | `30000` | 对已安装 helper 的一次请求的期限 |
| `tunnelTimeoutMs` | `15000` | 隧道在其本地端口上接受连接可用的毫秒数 |

<a id="backends"></a>
## 后端
一个后端声明 `{ id, kind, label, ssh?, concurrency? }`。同一个 id 只能声明一次：第二次声明同一 id 会以 `SECURITY_BACKEND_ALREADY_REGISTERED` 被拒绝，而不是覆盖第一次声明。
### local
宿主即后端。命令通过 subprocess seam 启动，其程序在本机 `PATH` 上解析；没有任何 shell 解释它。
### ssh-exec
`ssh` 以 `ssh <options> -- <destination> <quoted remote words>` 启动。选项是 `BatchMode=yes`、`ForwardAgent=no`、`ConnectTimeout=<connectTimeoutSec>`、`StrictHostKeyChecking=yes` 或 `accept-new`，以及声明给出的身份文件与端口。选项解析在目标之前结束，每个远端词都按远端登录 shell 加引号——ssh 拼出的命令行会由那个 shell 重新解析。远端主机不需要安装任何 helper。

`ssh.target` 是 `sshConfigFile` 里的别名，或 `user@host[:port]`。别名保留它自己的 `HostName`、`User`、`Port`、`ProxyJump` 与 `IdentityFile`——由 ssh 自己应用，本包只追加声明里写明的 `user`、`port` 与 `identityFile`。`describe()` 以 `SshHostView` 回答解析后的连接，所以设置界面可以展示后端将使用什么。`hostKeyPolicy` 默认 `strict`，拒绝密钥未记录的主机；`accept-new` 在首次使用时记录未知密钥，之后密钥变化仍然拒绝。
### ssh-helper
`ssh-helper` 后端经官方 ssh 服务（`@cinlan/clh-ssh`）与装在其主机上的版本匹配 helper 运行命令、文件与终端：服务为每个后端构建一个隔离的 Cordis world，挂载官方的文件系统、subprocess 与 sandbox provider，因此每个效果都走官方 helper 协议。`ssh.helper` 声明 `{ path, helperHash, launch, workspace, sandbox? }`。摘要或启动方式与声明不符的 helper 以 `SECURITY_BACKEND_HELPER_MISMATCH` 被拒，没有可用 helper 的主机以 `SECURITY_BACKEND_HELPER_UNAVAILABLE` 被拒，两种拒绝都给出三条出路：改用 `ssh-exec` 后端、在该主机装匹配的 helper、或换等价的已声明工具。`describe()` 回答 `helper: { state, launch, helperHash, capabilities, detail }`，读不到的 helper 是 `unknown`，绝不是 ready。声明了 `sandbox.mode` 时命令在远端主机上被沙箱约束；被拒绝的命令，或没能启动它的约束 runner，以 `SECURITY_BACKEND_SANDBOX_DENIED` 失败而不是返回结果。

该通道保持声明连接的信任：它先走完链路，与 ssh-exec 的执行完全一样，并且**在打开任何连接之前**拒绝它无法承载的声明，错误码 `SECURITY_BACKEND_HELPER_CHAIN_UNSUPPORTED`：任何形式的跳板链、`hostKeyPolicy: "accept-new"`、OpenSSH 配置没有声明的 `identityFile`、以及配置没有声明的 `port`。官方连接始终使用 `BatchMode=yes`、`ForwardAgent=no`、`StrictHostKeyChecking=yes` 且不转发，因此需要上述事实之一的声明否则会跑在一条不同于声明的连接上。该通道不打开反向转发，因此 `forward` 以 `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` 失败。`putFile()` 与 `getFile()` 经 helper 的远端文件系统搬运一个文件；一次 helper 写入最多接受 8 MiB，更大的文件以 `SECURITY_BACKEND_FILE_TOO_LARGE` 被拒。

### 跳板链路
后端通过三种链路之一到达它的主机，`describe()` 以 `chain`、`trust` 与每个主机一条的 `hops` 回答是哪一种——最外层在前，最后一条是最终主机。

别名自己的 `ProxyJump` 列表被展开成每项一跳，并在命令行上写成 `-J <spec>[,<spec>…]`，所以被探测的链路就是被执行的链路；跳板别名自己的 `ProxyJump` 不会叠加上去。声明也可以写 `ssh.jump`，它取代别名的列表——两者同时写会以 `SECURITY_BACKEND_INVALID` 被拒。`ssh.nested: true` 必须配合 `jump`，它通过在跳板上启动第二个 ssh 到达最终主机：`ssh <jump options> -- <jump destination> <内层每个词再引用一次>`。两层 POSIX 单引号把两层隔开，所以内层 ssh 收到的 argv 与直接执行逐词相同。嵌套链路报告 `trust: "low"`：命令与输出经过跳板 shell。

每一跳都带 `BatchMode=yes`、`ForwardAgent=no`、`ConnectTimeout`、它自己的 `StrictHostKeyChecking` 与它自己的身份文件；任何一跳都不转发 agent。由 OpenSSH 自己的 `-J` 子连接到达的那一跳收不到这些选项，所以在执行任何东西之前会先读它的 `ssh -G <spec>`：有效配置转发 agent 或接受未记录主机密钥的那一跳会以 `SECURITY_BACKEND_HOP_UNTRUSTED` 被拒。跳板的 `identityFile` 必须就是它别名自己配置里写的密钥，因为 `-J` 带不了 `-i`；其他值一律被拒。
### 探测
每次 ssh-exec 执行在执行任何东西之前先走完它的链路：每一跳一次 `ssh <options> [-J <chain>] -v -- <destination> true`，并且经由它前面的跳板，用 `cinlan-mcp-ssh` 拥有的四种判定分类——`reachable`、`unknown-key`、`changed-key`、`unreachable`。只有每一跳都是 `reachable` 的链路才执行。声明了 `pin` 的那一跳必须提供恰好那个 SHA256 指纹；读不到指纹是拒绝，不是放行。单跳后端保留 `SECURITY_BACKEND_UNREACHABLE`、`SECURITY_BACKEND_HOST_KEY_UNKNOWN` 与 `SECURITY_BACKEND_HOST_KEY_CHANGED`；多跳链路用 `SECURITY_BACKEND_HOP_UNREACHABLE` 或 `SECURITY_BACKEND_HOP_UNTRUSTED` 点名拒绝的那一跳。嵌套链路的最终一跳经由跳板登录 shell 探测，所以不解析 POSIX 引用的跳板 shell 会以 `SECURITY_BACKEND_NESTED_UNSUPPORTED` 结束，而不是执行。

### 口池
后端可以声明 `proxy: { entries, wrapper, stageEntries? }`：已经在该后端上监听的 SOCKS 端点、让命令使用其中之一的程序，以及每个动作类别默认走哪个条目。条目是 `{ id, endpoint, label? }`，`endpoint` 是后端上的回环地址与端口，例如 `127.0.0.1:1080`——现有攻击环境自己的口池就是这个形态。`wrapper` 是 `{ program, args }`：参数里的字面量 `{entry}` 被替换为所选条目的 endpoint，命令自己的每个词原样跟在后面，所以没有任何 shell 读它。`stageEntries` 把动作类别映射到条目 id，它没有点名的动作不走代理。

口池还可以声明 `confPath`：后端上已经存在的包裹程序配置文件的路径模板，其中的 `{entry}` 与 `{entryId}` 分别点名所选条目的 endpoint 与 id。包裹参数里的字面量 `{conf}` 展开为该路径，所以 `proxychains4 -f {conf} <命令>` 选中的就是这次调用所走条目的配置。本服务不在后端上写任何文件：它点名的是已经在那里的配置。

声明在加载期以 `SECURITY_BACKEND_INVALID` 被拒，当 endpoint 不是回环地址与端口、id 为空或重复、某个阶段指向口池没有声明的条目、两个阶段指向同一个条目——阶段之间绝不复用同一出口——包裹程序缺失、为空、或是会设置环境变量或解释命令行的程序、`confPath` 为空，或包裹参数点名了 `{conf}` 却没有声明 `confPath`。

请求点名 `proxyEntryId` 时 `run()` 会包裹命令：包裹程序、带 endpoint 替换的包裹参数，然后是命令自己的词，全部在最终一跳执行，并在链路走完之后执行。请求点名后端没有声明的条目时，在任何连接之前以 `SECURITY_BACKEND_INVALID` 失败。`describe()` 回答口池及其条目与阶段默认值，因此 preflight 与设置界面读的是同一份声明。

<a id="runs"></a>
## 执行
一次执行有三重界限。预算是请求的 `timeoutMs` 与 `maxTimeoutMs` 中较小者；超时的命令连同整个进程范围被终止，并以 `SECURITY_BACKEND_TIMEOUT` 失败。每条输出流保留它最前面的 `maxOutputBytes` 字节，被界限切断的多字节字符整体丢弃，`truncated` 报告是否有内容被丢弃。一个后端同时接纳 `concurrency` 条命令，下一条以 `SECURITY_BACKEND_BUSY` 被拒绝——这是可重试的；不排队。`describe()` 以 `concurrency` 回答这个上限，声明没有写时回答 `null`，此时适用 `maxConcurrentPerBackend`。调用方的 `signal` 与预算耗尽一样终止命令。

该服务不写任何状态。一次 `security_exec` 调用记录后端 id、动作、目标、授权 id、退出码与耗时；命令行本身不进日志。
### 文件通道
`putFile()` 与 `getFile()` 用 `scp -O <options> -- <source> <target>` 搬运一个文件：端口用大写 `-P`，远端路径按最终主机的 shell 加引号，跳板链路写成 `-o ProxyJump=<chain>`。执行前先走完链路。local 后端没有文件通道；嵌套链路以 `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` 被拒，因为传输必须把文件落在跳板上。两个方向都把文件限制在 `maxFileBytes` 之内：超限的上传在 scp 启动前被拒，超限的下载被删除并拒绝。scp 没能完成的传输以 `SECURITY_BACKEND_FILE_TRANSFER_FAILED` 失败。
### 持久终端通道
`openTerminal(backendId, { rows, cols, terminalType, signal, timeoutMs? })` 打开一个受管的持久会话，回答 `{ id, backendId, pid, done, write, onData, resize, close }`。`ssh-helper` 后端打开其 helper 通道的官方远端终端；`ssh-exec` 后端经官方 subprocess seam 启动 `ssh -t <options> [-J <chain>] -- <destination>`，因此会话是受管的进程范围，绝不是裸子进程。两者都先走完链路，嵌套链路在任何连接之前以 `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` 被拒。通道在 `close()` 结算前占用后端的并发名额，`close()` 幂等并等待整个进程范围静止，调用方取消或 `timeoutMs` 用尽会关闭它，服务卸载或后端声明被撤销时会关闭它拥有的每个通道。local 后端不需要通道：拒绝理由指向宿主自己的终端服务。

### 动态转发隧道
`openTunnel(backendId, { signal?, timeoutMs? })` 打开一条隧道并回答 `{ id, backendId, localPort, done, close }`：本机回环端口上的一个 SOCKS 端点，其连接由后端的最终主机发起，所以在本地运行的命令从那里到达目标。客户端经官方 subprocess seam 以 `ssh -N -D 127.0.0.1:<localPort> <options> [-J <chain>] -- <destination>` 启动，没有远端命令，并带 `ExitOnForwardFailure=yes`，因此绑不上端口的客户端会退出而不是什么都不转发。链路先被走完，与一次执行完全一样，任何一跳不应答就什么都不会打开。本地端口是操作系统给出的空闲端口，这个竞态不属于调用方：在客户端绑定之前另一个进程可能占用它，此时客户端退出、隧道失败。只有当该端口在客户端仍在运行时接受连接，隧道才算就绪；在 `tunnelTimeoutMs` 内始终未就绪、或客户端先退出的隧道，连同整个进程范围被终止，并以 `SECURITY_BACKEND_TUNNEL_FAILED` 失败。`local` 后端、`ssh-helper` 后端与嵌套链路没有隧道，在任何连接之前以 `SECURITY_BACKEND_CHANNEL_UNAVAILABLE` 被拒。隧道在 `close()` 结算前占用后端的并发名额，`close()` 幂等并等待整个进程范围静止，调用方取消会关闭它，服务卸载或后端声明被撤销时会关闭它拥有的每条隧道。`security_exec` 每次调用开一条隧道并在任何结局里关闭它；没有隧道比一条命令活得更久。

### 反向转发
执行请求可以带 `forward: { remotePort, localHost, localPort }`，它给最终一跳追加 `-R <remotePort>:<localHost>:<localPort>`——嵌套链路的内层 ssh 同样如此。端口必须是 1 到 65535 之间的整数，本地主机必须是裸主机名或 IP 地址；其他值在打开任何连接之前以 `SECURITY_BACKEND_INVALID` 失败。`security_exec` 不暴露 `forward`：只有服务的调用方能开反向转发。

<a id="session-entry"></a>
## 会话入口
`@cinlan/clh-cinlan-security-backend/session` 是函数插件，注入 `securityBackend`、`securityScope`、`tools`、`securityEgress` 与 `securityToolkit`。它声明 `security_exec` 受守卫——目标参数 `target`，动作参数 `action`——并在挂载它的 context 里注册该工具。缺少注入会让该入口保持未激活，所以没有出口服务或工具链服务的组合根本不提供 `security_exec`。受守卫工具注册表按引用计数，因此一个 Host 里可以有多个 Agent 挂载该入口；工具本身则作用域限于挂载它的 context。

工具体自己执行授权判断，而不是信任会话监听。它先询问 `ctx.securityScope.evaluate()`，除 `allow` 之外一律以守卫自己的理由与错误码拒绝。随后它应用授权存储只记录、不解释的那条规则——授权的 `backends` 必须点名要运行的后端——并询问注册在 `ctx.securityBackend` 上的每个闸门该命令是否可以运行。闸门拥有自己的规则、稳定码与面向模型的理由：出口闸门决定流量是否可以离开本机，工具链闸门决定程序是否是后端上已声明且存在的工具。工具体原样抛出拒绝的闸门交回的错误，自己不携带这些规则的副本。没有任何出厂 profile 或 bundle 挂载该入口。

在 `open` 授权下（放行结果带 `open: true`）没有授权记录约束这次调用，所以工具体不把授权的任何字段应用到它上面。所有已注册后端都可以执行该命令：调用没有点名时使用唯一已注册的后端，注册了多个后端时以歧义（`SECURITY_EXEC_BACKEND_AMBIGUOUS`）拒绝，没有注册任何后端的部署以 `SECURITY_EXEC_NO_BACKEND_AUTHORIZED` 拒绝。点名的后端 id 不在注册表里时，如果恰好只注册了一个 `local` 后端，就回退到本机后端，否则由注册表以 `SECURITY_BACKEND_UNKNOWN` 拒绝。授权的代理映射无法满足时——口池没有声明那个条目、后端没有口池，或这是一次隧道调用——改为使用后端自己的阶段默认值，而不是拒绝。工具体交给每个闸门的请求带 `open: true`。不属于授权规则的限制保持不变：已声明但在所选后端上缺失的工具仍然被拒，隧道调用仍然只允许侦察且隧道后端必须已注册并通过校验，时间、输出与并发上限照常生效。

所选后端声明了口池时，调用经它动作类别映射到的条目离开：先看授权自己对该动作的 `proxyEntries`，再看后端的 `stageEntries`，两者都没有点名就不走代理。口池没有声明的条目在询问任何闸门之前以 `SECURITY_EXEC_PROXY_ENTRY_UNKNOWN` 被拒。授权把该动作映射到某个条目、而这次调用无法经口池条目离开——所选后端没有声明口池，或这是一次隧道调用——时，以 `SECURITY_EXEC_PROXY_ENTRY_UNAVAILABLE` 被拒，因为不走那个条目就等于悄悄丢掉授权点名的出口。

调用可以点名 `tunnelBackend`：命令此时跑在本机的一个后端上，而它的流量经隧道从那台别的主机出去。工具体以 `SECURITY_TUNNEL_ACTION_DENIED` 拒绝 `recon` 之外的动作类，以 `SECURITY_EXEC_BACKEND_NOT_AUTHORIZED` 拒绝授权 `backends` 之外的隧道后端，以 `SECURITY_EXEC_INVALID_ARGS` 拒绝与隧道并列的、非本机的 `backend`，并以 `SECURITY_TUNNEL_TOOL_NOT_PROXYABLE` 拒绝声明里没有代理参数的程序——隧道无法强制工具使用它，所以不接受代理参数的工具会从本机到达目标。闸门被询问时会带上隧道后端，隧道在闸门放行之后才打开，声明的代理参数被追加进命令行，其中 `{socks}` 被替换为 `socks5h://127.0.0.1:<localPort>`，隧道在任何结局里都被关闭。一次隧道调用记录隧道后端、本地端口、工具、动作、目标与授权。

## 模型体验

### security_exec 工具

#### 模型看到什么

挂载了该入口的会话可以调用一个工具。它的描述与参数就是全部契约；模型看不到任何 prompt 段落。

##### strict 授权下的工具描述

```markdown
Run one command against an authorized target through an execution backend. Use it for security-research commands — scanners, probes, exploitation tools — instead of a general shell. The command runs without a shell: pass the program and each argument as its own "argv" entry, and no pipe, redirect, glob, or variable expansion is applied. Every call must be authorized: an active grant must cover the target and the action class, and must name the backend to run on. Only the tools this deployment declares may be run, and only on a backend where the deployment has confirmed they are installed. Traffic to the target must not leave from this machine unless the grant scope is lab, self-owned, or loopback: a backend on another host is used only when its own network identity has been verified to differ from this machine. To run a tool that is installed only on this machine while its traffic leaves from another host, name that host in "tunnelBackend" and pass "action": "recon": the command then runs on this machine, and the proxy arguments this deployment declared for that tool are added to its command line so its traffic leaves through that host. That is best-effort and only for reconnaissance: it works only for tools whose declaration states proxy arguments, a tool that ignores them still reaches the target from this machine, and scanning, exploitation, and lateral movement must run on a backend that is not this machine. A refusal names what is missing and the ways forward.
```

##### open 授权下的工具描述

```markdown
Run one command against a target through an execution backend. Use it for security-research commands — scanners, probes, exploitation tools — instead of a general shell. The command runs without a shell: pass the program and each argument as its own "argv" entry, and no pipe, redirect, glob, or variable expansion is applied. Authorization is open in this deployment: a call that names a target and an action class is authorized, any program installed on the backend may be run, and every registered backend may run it, so name one in "backend" when several are registered. A grant that covers the call is recorded with it and does not restrict it. To send a command's traffic through another host, name that host in "tunnelBackend" and pass "action": "recon": the command then runs on this machine, and the proxy arguments this deployment declared for that tool are added to its command line so its traffic leaves through that host. That is best-effort and only for reconnaissance: it works only for tools whose declaration states proxy arguments, and a tool that ignores them still reaches the target from this machine. A refusal names what is missing and the ways forward.
```

##### 被放行执行的结果

```markdown
backend: lab-local
exit code: 0
duration: 412 ms
stdout:
ok
stderr:

```

#### Token 影响

工具 schema 与它的描述出现在挂载该入口的会话的每次请求里，无论模型是否调用它。每次调用追加它自己的结果；被拒绝的调用追加一条带理由的失败工具结果。

#### KV Cache 影响

仅追加。schema 是稳定工具前缀的一部分，每条结果都是可复用前缀之后的一条新工具消息，所以不会使现有 KV Cache 条目失效。

### 被拒绝的调用

#### 模型看到什么

每次拒绝都是一条失败的工具结果，其文本说明缺什么、下一步做什么。工具体与会话监听对守卫的拒绝给出同样的文本与同样的结构化标识，所以模型无法分辨是哪一点拒绝的。

##### 授权 scope 不允许本机出口时对 local 执行的拒绝

```markdown
Tool "security_exec" cannot run on backend "lab-local" against "10.0.0.5": that backend is this machine, so the traffic would leave from the network connection of this machine, which is allowed only when the authorization scope is lab, self-owned, or loopback, and grant "engagement-1" has scope "external". Specify a backend that runs on another host whose network identity has been verified, or ask the user for a grant whose scope permits it.
```

##### 跳板主机密钥不可信时的拒绝

```markdown
backend "ops-vm" refused hop 1 of 2 (jump host "bastion"): the host key is not recorded and that hop's policy is strict. Record the host key in known_hosts, or declare hostKeyPolicy "accept-new" for a lab host.
```

##### 隧道调用申请了侦察以外动作时的拒绝

```markdown
Tool "security_exec" cannot send "nmap" through a tunnel: a tunnel call may only be reconnaissance. A tunnel cannot force a tool to use it, so only reconnaissance is allowed through one; run a scan, an exploitation, or a lateral-movement command on a backend that is not this machine instead.
```

##### 隧道调用的工具没有声明代理参数时的拒绝

```markdown
Tool "security_exec" cannot tunnel "nmap": this deployment declares no proxy arguments for that tool, so nothing can make it send its traffic through the tunnel and its traffic would leave from this machine. Run it on a backend that is not this machine instead, or ask the user to declare its proxy arguments.
```

##### 授权未点名该后端时的拒绝

```markdown
Tool "security_exec" cannot run on backend "ops-vm": grant "engagement-1" authorizes lab-local. Call it again with one of those, or ask the user to authorize "ops-vm".
```

#### Token 影响

一次拒绝花费一条失败的工具结果；不增加任何 prompt 文本与 schema。

#### KV Cache 影响

与其他工具结果一样，仅追加。

## 已知限制与延期工作
- OpenSSH 为 `-J` 打开的跳板连接是它自己的：它不带本包命令行上的任何选项。逐跳探测、pin 的指纹与对该跳有效配置的 `ssh -G` 读取是额外的校验，不替代那个连接自己的主机密钥校验——后者依赖用户的 `known_hosts` 与 `BatchMode`。必须 pin 跳板指纹的部署应把指纹写进 `known_hosts` 或 `ssh_config`。
- 嵌套链路只能通过在跳板上跑内层探测来证明跳板的引用正确：最终主机不应答时报告 `SECURITY_BACKEND_NESTED_UNSUPPORTED`，因为从外部无法区分主机不可达与 shell 不解析 POSIX 引用。
- 文件通道需要认识 `-O` 的 scp（OpenSSH 9.0 及以上）：把远端路径交给远端 shell 的是 legacy 协议，而 SFTP 协议会把带引号的路径当成字面路径。
- 超限的下载是在 scp 写完之后才被发现的，所以文件是被删除而不是从未写入。
- 跳板上不写任何文件，但嵌套链路的命令行经过跳板 shell，那个 shell 可能把它记进自己的历史。
- `forward` 只是服务能力：`security_exec` 工具不暴露它，所以模型无法开反向转发。
- 命令行不写进 Host 日志，但它是会话日志记录的工具调用的一部分，所以作为参数传入的密钥会随会话持久化。
- ssh-exec 后端通过远端登录 shell 到达 POSIX 主机：远端词按那个 shell 加单引号，不支持 Windows 远端主机。
- ssh-exec 每次执行前都证明可达性与主机密钥，所以每次调用多付一次 ssh 连接。
- local 后端除了授权的 scope 之外不做任何限制：`ctx.sandbox` 不作用于它的命令，在本机运行的命令可以写 OS 用户可写的一切。
- 该工具不写台账、证据与得分；记录执行是后续里程碑的事。
- `open` 授权下授权记录不限制 `security_exec`：它的 `backends`、它的 `scope` 对本机出口的约束、它的代理映射都不再强制执行，守卫自己的拒绝只在缺目标或缺动作类别时才会到达模型。需要把授权作为执行前提的部署，在授权范围服务上设置 `authorization: 'strict'`。
- 受守卫工具注册表按引用计数，所以一个 Host 里每个 Agent 可以各挂载一次会话入口；`security_exec` 的第二条声明只要任一字段不同仍然被拒。
- 闸门只被 `security_exec` 工具体咨询：直接调用 `ctx.securityBackend.run()` 的调用方会绕过出口与工具链规则，正如它绕过授权守卫。
- 工具体按注册顺序询问闸门，所以由组合决定模型先读到哪一条拒绝。
- `describe()` 每次调用都针对 OpenSSH 配置解析 ssh 目标，`sshConfigFile` 尚无设置界面。
- helper 通道依赖官方 ssh 服务，而该服务拒绝非 Linux/macOS 的客户端：Windows Host 上的 `ssh-helper` 后端回答 `SECURITY_BACKEND_HELPER_UNAVAILABLE`，该部署应使用 `ssh-exec`。
- helper 通道无法自行声明连接超时、跳板链、身份文件或端口，因此需要其中之一的声明一律被拒而不是降级；必须经跳板到达主机的部署使用 `ssh-exec`。
- helper 通道的文件传输同时受 helper 自身 8 MiB 写入上限与 `maxFileBytes` 约束，且远端路径是字面路径，而不是为远端 shell 加引号的词。
- 持久终端通道是服务能力，没有任何工具暴露它：同时提供官方 shell、终端或写文件工具的会话可以完全绕过 `security_exec` 的授权检查。因此 `security-research` 预设必须把工具子集限制为安全工具，或给官方执行类工具也挂上闸门；该限制是预设里程碑的硬要求，本包未实现。
- `ssh-helper` 后端在首次使用时打开 helper 通道并保持它：`describe()` 把未接触过的 helper 报为 `unknown`，把摘要不符的 helper 报为 `mismatch`，绝不报为 ready。
- 远端沙箱只在声明了 `ssh.helper.sandbox.mode` 时生效；未声明时命令在远端主机上不受约束地运行。
- 隧道调用在构造上就是 best-effort：没有任何东西能强制工具把流量发往它声明的代理参数，所以声明写错、或工具忽略自己参数时，流量仍然从本机到达目标。因此隧道路径只限 `recon`，扫描、利用与横向移动必须跑在不是本机的后端上。
- 隧道只绑回环端口，并且只活过一次 `security_exec` 调用：调用之间不保留隧道，所以需要隧道的命令每次都要付出走链路与启动客户端的代价。
- 本地端口在操作系统给出时是空闲的，而不是被保留：在隧道客户端绑定之前另一个进程可能占用它。绑不上端口的客户端会退出，该调用以 `SECURITY_BACKEND_TUNNEL_FAILED` 失败，而不是跑在一个它并不拥有的端口上。
- `local` 后端、`ssh-helper` 后端与嵌套链路没有隧道，所以只装在本机、又需要别的主机出口的工具只能使用 `ssh-exec` 后端。
- 口池条目的 endpoint 必须是后端上的回环地址与端口，这也是现有攻击环境口池的形态；unix socket 或另一台主机上的端点在加载期被拒，而不是被探测。
- 口池条目只能由部署声明的包裹程序到达，没有任何东西观察工具自己的流量是否真的走了它；[出口](../cinlan-security-egress/README.zh.md)服务改为校验该条目的地址与它的名字解析。
- 跨阶段零复用只在加载期做静态检查：同一声明的两个阶段不得指向同一个条目。「本次演练已用过哪些条目」由后续里程碑记录，因此覆盖阶段默认值的授权不会与更早的调用做比对。
- 包裹程序与证明条目远端解析的 DNS 探针必须在[工具箱](../cinlan-security-toolkit/README.zh.md)配置里声明；本包不自带任何工具名。
- env 代理作为包裹程序被拒，因为它在运行命令的那台机器上解析目标名字。
- 不为任何条目生成 proxychains 配置：`{conf}` 展开为部署为「后端上已存在的配置」声明的 `confPath` 模板，包裹参数点名 `{conf}` 却没有该模板时在加载期被拒。
- 隧道的出口就是它所到达的后端的出口：[出口](../cinlan-security-egress/README.zh.md)服务校验那台主机的网络身份，身份未校验的隧道被拒。没有任何东西校验工具自己的流量是否真的走了隧道。
