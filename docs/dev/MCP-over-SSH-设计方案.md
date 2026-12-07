# MCP over SSH — 设计方案

> 状态：已实现（SSH 与 MCP 两个设置分区、`cinlanMcpSsh` Host 服务、`cinlan-mcp-ssh-bundle`）
> 日期：2026-12-07

## 1. 范围

Cinlan Harness 的「MCP over SSH」：在设置里管理 SSH 主机（别名、连接测试、主机密钥固定），并通过 SSH 运行 MCP 服务器。代码在 `packages/cinlan/cinlan-mcp-ssh`（Host 服务 + 浏览器半边）和 `packages/cinlan/cinlan-mcp-ssh-bundle`（profile 叠加的 bundle），OpenSSH 配置读取器抽到了 `packages/util/ssh-config`。

## 2. 三个决策

### 2.1 不做远程执行世界

上游已有 `packages/ssh` 的远程执行提供方（fs / subprocess / sandbox 经 SSH），本可以做成「把 MCP 客户端放到远程执行世界里」。没有这样做，原因是：

- MCP 客户端通过 SDK 自己 spawn 子进程，不走 `ctx.subprocess` seam；要复用远程执行世界就得改 mcp-client 的 spawn 路径。
- 远程执行世界假定远端装有 Harness 的守护进程（Node 运行时），而 MCP over SSH 的目标只是「远端有一条命令、它说 stdio」。
- 任务范围限定在设置分区和背后的 Host 服务，远程执行世界是另一个产品面。

因此本方案只做「ssh 作为 stdio 传输的载体」：Host 通过 `ctx.subprocess` 跑 `ssh` 做探测，MCP 管理器注册的条目以 `ssh` 为命令。

### 2.2 MCP 列表走 mcp-manager 配置

MCP 分区的服务器列表不自己存一份，而是：

- 运行状态、测试（probe）、重启（restart）直接订阅 `remote.mcpManager.watch` 并调用其 Remote 方法。
- 本地 stdio 与 HTTP 服务器写在管理器的 `servers` Map（`configForms.get('mcp-manager')`）。
- SSH 服务器写在本包的 `sshServers` Map（`configForms.get('cinlan-mcp-ssh')`）。

两种 Map 都走暂存表单，保存后各写一次，管理器对配置变化热挂载。

### 2.3 SSH 传输：向 mcp-manager 注册 entry，不给 mcp-client 新增 transport

两条路的核对结果：

| | 给 mcp-client 新增 `ssh-stdio` | 本包向 mcp-manager 注册 entry（采用） |
|---|---|---|
| 改动面 | mcp-client 的 `Config` 联合类型、`StdioSchema` 同构复制、`transport.ts`、`credentials.ts` 的模板字段与解析、`probe.ts`、mcp-manager 的扁平 entry schema 与跨传输校验、配置目录生成器 | 只在本包；mcp-client、mcp-manager 不改 |
| 状态 / 测试 / 重启 / 热挂载 | 全部复用 | 全部复用 |
| 凭据模板 | 要在新 transport 分支里再接一遍 | 复用 stdio 的 `${credential:REF}` 参数模板 |
| 代价 | 为一个使用方改两个上游包的核心 | SSH 服务器存在本包的 `sshServers`，不在管理器的 `servers` Map；启用开关等价于注册/注销 |

注册的 entry 为 `transport: 'stdio'`、`command: ssh`、`args: [-o … 连接选项, 目标, --, 远端命令]`，远端命令是 `env K=V … 命令 参数`，每个词按 POSIX 单引号转义。远端环境变量经 `env` 内联传递，因为 OpenSSH 不会把本地 env 转发到远端。

## 3. 主机密钥

- `hostKeyPins`（别名 → SHA256）是本包 Config 的 volatile 字段，卡片通过 `configForms.mutate` 直接写。
- 已固定的别名以 `UserKnownHostsFile=<CLH_HOME>/state/cinlan-mcp-ssh/known_hosts` + `HostKeyAlias=<别名>` + `StrictHostKeyChecking=yes` 连接。
- 注册 SSH 服务器前先探测：对方指纹等于固定值且尚未记录时，再以 `accept-new` 连接一次记录密钥；不一致时不记录，连接由 ssh 自己拒绝。
- `unknownKeyPolicy`：`confirm`（默认）只连接用户 `known_hosts` 已记录的未固定主机；`pin` 用 `accept-new` 首次使用即记录。变更密钥策略只有 `reject`。

## 4. 验证

- Host：`packages/cinlan/cinlan-mcp-ssh/tests/service.spec.ts` 经真实 subprocess seam 跑一个 ssh 替身，覆盖读 ssh config、探活四类结果、固定文件、向管理器注册的条目参数、注销。本机 localhost:22 没有 sshd，所以探活用替身而不用 localhost。
- 卡片：`tests/settings.client.spec.tsx`（jsdom）覆盖主机列表与测试/固定动作、暂存表单校验、MCP 列表状态、暂存与保存。
- 页面：`pnpm clh web` 叠加 bundle 后，设置页出现 SSH 与 MCP 两个分区。
