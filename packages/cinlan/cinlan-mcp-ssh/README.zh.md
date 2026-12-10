---
description: "MCP over SSH：带连接测试和指纹固定的 SSH 主机列表，以及 SSH 与 MCP 设置分区，经 cinlanMcpSsh Remote 命名空间提供。"
kind: "package-reference"
---

# @cinlan/clh-cinlan-mcp-ssh

[English](README.md) | 中文

## Summary

用这个包通过 SSH 在远端主机上运行 MCP 服务器，并在设置里统一管理两者。`cinlanMcpSsh` Remote 命名空间背后的 Host 服务读取 OpenSSH 客户端配置，探测每个主机，保存固定的主机密钥指纹，并把每个已启用的 SSH 传输 MCP 服务器以 `ssh` 为命令的 stdio 条目注册给 [MCP 管理器](../../mcp/mcp-manager/README.zh.md)。浏览器半边以八种语言注册 SSH 与 MCP 设置分区。这里没有任何模型可见的内容：模型看到的工具由管理器挂载的客户端负责。

## Table of Contents

- [Use this package](#use-this-package)
- [SSH transport design](#ssh-transport-design)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

通过 [`clh-cinlan-mcp-ssh-bundle`](../cinlan-mcp-ssh-bundle/README.zh.md) 挂载这个包，它插入 `cinlan-mcp-ssh` 行。服务等待 `subprocess` seam 和 `mcp-manager` 行，经该 seam 运行 `ssh` 而从不经过 shell，并经 [`clh-ssh-config`](../../util/ssh-config/README.zh.md) 读取 OpenSSH 配置。浏览器半边挂载生成的 Remote 贡献，并注册两个设置分区：SSH（order 27）和 MCP（order 28）。

| Remote 方法 | 返回 | 用途 |
|---|---|---|
| `listHosts()` | `SshHostView[]` | OpenSSH 配置里每个具体别名及其解析后的 `user@host:port`、`IdentityFile` 和 `ProxyJump`，然后是手动主机；每次调用都会重新读文件 |
| `probeHost(alias)` | `SshProbeResult` | 以 `ssh -o BatchMode=yes … <alias> true` 探测，归类为 `reachable`、`unknown-key`（附带对方提供的 SHA256 指纹）、`changed-key` 或 `unreachable`（附带 ssh 的输出） |

### Settings

每项设置都是 volatile 的，设置页通过 `cinlan-mcp-ssh` 条目的共享配置表单编辑。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `connectTimeoutSec` | `10` | ssh 等待 TCP 连接的秒数 |
| `keepaliveSec` | `30` | 保活消息的间隔秒数；`0` 表示不发送 |
| `defaultHost` | 空 | 新建 SSH MCP 服务器时预选的主机 |
| `extraSshOptions` | `[]` | 每次连接附加的 `-o` 选项，每行 `Keyword=value`；本包自行设置的选项会被拒绝 |
| `unknownKeyPolicy` | `confirm` | `confirm` 只连接用户已记录密钥的未固定主机；`pin` 在首次使用时记录未知密钥 |
| `changedKeyPolicy` | `reject` | 密钥与记录或固定值不一致的主机一律拒绝 |
| `hostKeyPins` | `{}` | 按别名固定的 SHA256 指纹 |
| `manualHosts` | `[]` | 手动添加的主机：别名、`user@host:port`，以及可选的 `label`、`identityFile`（`-i`）和 `proxyJump`（`ProxyJump`） |
| `sshServers` | `{}` | 按服务器名存放的 SSH 传输 MCP 服务器；`host`、`command`、`args`、`env`、`enabled`、`startupTimeoutMs`、`toolLoading` |
| `sshExecutable` / `sshConfigFile` / `maxOutputBytes` / `graceMs` / `probeTimeoutMs` | `ssh`、`~/.ssh/config`、… | 部署参数：可执行文件、配置文件，以及一次 ssh 运行的各项上限 |

SSH 分区把主机分成「来自配置」和「手动添加」两组列出，每行显示别名、等宽的 `user@host:port · 身份文件 · 跳板` 一行，以及测试之后才出现的探测结果。**测试连接**立即执行；密钥尚未信任的主机会显示指纹和**信任此密钥**操作，行菜单里有**取消信任**、**编辑主机**和**移除**（手动主机）。**添加主机**打开一个弹窗，填别名和 `user@host:port`，可选标签，「高级」里是身份文件和跳板主机。超时、未知密钥策略、变更密钥策略和额外选项这些高级设置是一个暂存表单，由一次保存写入；该区块默认折叠在展开开关之后，折叠不会丢失已暂存的修改，已固定的指纹列表始终显示在折叠区之外。离开分区即丢弃暂存的修改。MCP 分区列出管理器的服务器和本包的 SSH 服务器，并显示管理器推送的状态；测试和重启立即执行，添加和编辑打开弹窗、弹窗里的保存立即写入，删除和启用开关就地写入——本地与 HTTP 服务器写入管理器的 `servers` Map，SSH 服务器写入本包的 `sshServers` Map——每次写入后由管理器挂载。

### Host keys

已固定的别名以 `-o UserKnownHostsFile=<Harness home>/state/cinlan-mcp-ssh/known_hosts -o HostKeyAlias=<alias> -o StrictHostKeyChecking=yes` 连接。注册某个已固定别名的 SSH 服务器之前，服务会探测该主机；当对方提供的指纹等于固定值且尚未记录密钥时，再以 `StrictHostKeyChecking=accept-new` 连接一次把密钥记录下来。不一致时什么都不记录，因此 ssh 会拒绝连接。取消固定会删除该别名已记录的密钥。未固定的别名按 `unknownKeyPolicy` 对照用户自己的 `known_hosts` 处理。

<a id="ssh-transport-design"></a>
## SSH transport design

SSH 传输的服务器做成向 MCP 管理器注册的条目，而不是新增一种 mcp-client 传输。注册的条目是 `transport: stdio`，`command` 为 `ssh`，`args` 为连接选项、目标、`--` 和远端命令行：先是带服务器环境变量的 `env`，然后是命令及其参数，每个词都按远端登录 shell 的规则加引号，由它重新解析 ssh 拼接的命令行。`${credential:REF}` 模板在 ssh 启动前于每个参数内解析，与任何 stdio 服务器相同。

这样 mcp-client 和管理器保持不变：它们的条目校验、热挂载、状态、测试、重启和凭据模板原样适用于 SSH 服务器，而 SSH 的具体细节——连接选项、密钥固定与策略、远端环境变量的引号——留在本包。代价是 SSH 服务器存放在本包的 `sshServers` Map 而不是管理器的 `servers` Map 中，并且在启用期间处于注册状态：启用开关注册或注销服务器，而不是切换管理器里的条目。若做成专用传输，就要为一个使用方把 SSH 字段塞进 mcp-client 的配置联合类型、凭据绑定、探测、管理器的扁平条目 schema 和生成的配置目录。

## Model Experience

Indirectly, through the MCP manager instances it registers: their server-qualified tools and server instructions enter requests exactly as the [mcp-client README](../../mcp/mcp-client/README.zh.md#model-experience) documents; this package adds no prompt section, tool, or session event.

#### KV Cache effect

No direct invalidation; registering, re-registering, or unregistering an SSH server changes tool definitions as the mcp-client README documents for a mount, rebuild, or unmount.

## Known Limitations and Deferred Work

- **远端主机需要 POSIX 登录 shell** — 远端命令行按 POSIX shell 加引号并经 `env` 启动；登录 shell 是 `cmd.exe` 的主机无法运行 SSH 传输服务器。
- **固定值在注册前校验，而不是每次连接都校验** — 连接信任固定文件里记录的密钥；注册后变化的密钥会被 ssh 拒绝，而在记录固定的探测与首次连接之间变化的密钥会被记录下来。
- **SSH 服务器不在管理器的 `servers` Map 里** — 设置页在本包的 `sshServers` Map 中编辑它们，设置管理器 `servers` 的 profile 补丁不会列出它们。
- **手动主机只接受 `user@host:port`** — IPv6 字面量和用户名含空格的主机会被拒绝。
