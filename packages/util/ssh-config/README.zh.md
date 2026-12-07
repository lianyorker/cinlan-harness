---
description: "Reader for OpenSSH client configuration files: concrete Host aliases, their resolved options, and the directories to watch."
kind: "library"
---

# @cinlan/clh-ssh-config
[English](README.md) | 中文

## Summary

用这个包按设置界面需要的方式读取用户的 OpenSSH 客户端配置：文件及其 Include 文件声明的具体 `Host` 别名，OpenSSH 会应用到每个别名的 `HostName`、`User`、`Port` 和 `ProxyJump`，以及其内容变化会改变这份列表的目录。读取器只解析文件：不计算 `Match exec`，也不连接任何目标。[environment-ssh-config](../../experimental/environment-ssh-config/README.zh.md) 和 [cinlan-mcp-ssh](../../cinlan/cinlan-mcp-ssh/README.zh.md) 共用它，因此两者以同一种方式读取同一份配置。

## Use this package

`discoverSshHosts(file, { optional, directories })` 按声明顺序返回主机。通配模式和取反名称不声明任何主机。每个选项取第一个匹配的 `Host` 块给出的值，与 OpenSSH 的应用方式一致。发现过程跟随顶层 `Include` 指令以及恰好位于 `Host *` 之下的 Include；相对 Include 路径从用户的 `.ssh` 目录解析。Include 匹配按排序后的顺序读取，循环引用会失败。

`optional: true` 把缺失的文件视为不声明任何主机，与 OpenSSH 对默认用户配置的处理一致；否则缺失文件会失败。`directories` 收录每一个其内容可能改变结果的现存目录，调用方可以监听这些目录并在变化后重新读取。

## Known Limitations and Deferred Work

- **除恰好 `Host *` 之外的条件 Include 不会被跟随** — 仅在条件 Include 内定义的别名不会被发现。
- **`Match` 块不设置选项** — `Match` 块内的选项被忽略，别名展示的选项只来自其 `Host` 块。
- **监听由调用方负责** — 读取器报告目录并在被调用时重新读取；它自己不保存文件监听器。
