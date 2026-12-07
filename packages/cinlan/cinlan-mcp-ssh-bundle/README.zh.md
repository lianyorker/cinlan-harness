---
description: "Profile bundle：把 cinlanMcpSsh Host 服务及其 SSH 与 MCP 设置分区挂进 Cordis profile。"
kind: "package-reference"
---
# @cinlan/cinlan-mcp-ssh-bundle

[English](README.md) | 中文

## Summary

用这个包给 Cordis profile 加上 MCP over SSH。bundle patch 插入一行插件，挂载 `@cinlan/clh-cinlan-mcp-ssh`——`cinlanMcpSsh` Remote 命名空间的 Host 所有者，其浏览器半边注册 SSH 与 MCP 设置分区。在 `@cinlan/clh-base` 之后列出这个 bundle 的 profile 会得到带连接测试和指纹固定的 SSH 主机列表，以及一个 MCP 服务器列表：除 MCP 管理器已挂载的本地与 HTTP 服务器外，还能通过 SSH 启动服务器。
## Dev Note

- bundle 自身不含代码：`cordis.patch.yml` 插入插件行，实现包来自与运行中的 clh 同一套安装。

## Model Experience

无。这个 bundle 只插入一行插件，不涉及任何提示词、消息、schema、流或工具结果。

#### KV Cache effect

无；这个 bundle 从不组装或发送 provider 请求。

## Known Limitations and Deferred Work

- **没有随附的 profile 模板列出这个 bundle** — 只有 profile 自己的 bundle 列表写出它时才拥有这两个分区，安装包通过 `apps/cli` 携带它。
- **服务需要 MCP 管理器和 subprocess provider** — 这一行会等待 `subprocess` seam 和 `mcp-manager` 行，缺少它们的 profile 不显示任何分区。
