# MCP over SSH

[English](mcp-ssh.md) | 中文

一个 Host 服务支撑 Cinlan 的 SSH 与 MCP 设置分区。它对模型不可见：只通过自己的 Remote 命名空间应答浏览器调用，不注册任何提示词、工具或会话事件，并把自己负责的 SSH 传输 MCP 服务器交给 [MCP 管理器](mcp.zh.md)，由管理器挂载的客户端决定模型看到什么。

## SSH 主机与服务器

[`clh-cinlan-mcp-ssh`](../../packages/cinlan/cinlan-mcp-ssh/README.zh.md) 拥有 `ctx.cinlanMcpSsh`，即 `cinlanMcpSsh` Remote 命名空间的 Host 一侧。它列出 SSH 设置分区显示的主机——OpenSSH 客户端配置里每个具体别名及其解析后的 `user@host:port` 和 `ProxyJump`（经 [`clh-ssh-config`](../../packages/util/ssh-config/README.zh.md) 读取），然后是手动添加的主机——并以批处理模式通过 SSH 执行 `true` 来探测一个主机，把结果归类为可连接、密钥未知（附带对方提供的指纹）、密钥已变更，或不可达（附带 ssh 自己的输出）。固定的指纹保存在插件的设置里；只有当主机提供的指纹等于固定值时，服务才把该主机的密钥记录到 Harness home 下的 known_hosts 文件，而每次连接已固定的别名都只查这个文件，因此之后不一致的密钥会被 ssh 自己拒绝。

同一个服务拥有 SSH 传输的 MCP 服务器。对每个已启用的服务器，它向 MCP 管理器注册一个 stdio 条目，其命令是 ssh，带上连接选项、目标和加好引号的远端命令行；管理器像对待其他服务器一样挂载、测试、重启它并推送状态。被修改、禁用或删除的服务器会被注销；主机密钥与固定值不符时什么都不记录，因此连接会拒绝该主机。

线上类型随 Remote 调用一起记录在包 README 中：主机视图、探测结果、手动主机和 SSH 服务器条目。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
