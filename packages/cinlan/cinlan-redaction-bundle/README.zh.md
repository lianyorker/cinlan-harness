---
description: "把出站请求脱敏的 Host 服务挂载进 Cordis profile 的 profile 功能包。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-redaction-bundle

[English](README.md) | 中文

## Summary
用这个包给 Cordis profile 加上出站请求脱敏。功能包补丁插入两行：`cinlan-redaction` 挂载 `@cinlan/clh-cinlan-redaction`，即 `redaction` Remote 命名空间背后的 Host 服务，它把发给模型提供商的文本里的密钥和个人信息换成占位符，把模型回复里的占位符换回原值，并把每次改写的请求记录在会话日志里；`client-ui-redaction` 挂载该服务的浏览器界面：设置页的「脱敏」分区与右侧栏的「脱敏」页签。
## Table of Contents
- [挂载](#mounting)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="mounting"></a>
## 挂载
出厂 web profile 模板在 `@cinlan/cinlan-account` 与 `@cinlan/clh-cinlan-security-bundle` 之后列出这个功能包，桌面端 profile 又从 web 模板派生，所以新安装自带该服务。在有人在设置里打开某个查找器之前，脱敏是关闭的，所以挂载这个功能包不会改变任何请求，也不写任何记录。不需要该服务的 profile 把这个功能包从自己的功能包清单里移除；模板早于该功能包的 profile 则把它加上。
这一行在功能包补丁里不带配置。设置位于该插件的 profile 条目中，即 `@cinlan/clh-cinlan-redaction` `Config` 的 volatile 字段，由设置页和 `redaction` Remote 命名空间写入。profile 的某一层补丁如果指向行 `cinlan-redaction`，会替换它的整个 `config`。
## Dev Note
- 功能包自身不带代码：`cordis.patch.yml` 插入插件行，`@cinlan/clh-cinlan-redaction`、`@cinlan/clh-client-ui-redaction` 与正在运行的 clh 来自同一份安装。
<a id="model-experience"></a>
## 模型体验

无，本功能包只插入插件行，不触及任何 prompt、消息、schema、流或工具结果。

#### KV Cache 影响

无；功能包从不组装或发送 provider 请求。
<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 功能包把 Host 服务及其浏览器界面一起挂载；只想要服务而不想要界面的 profile，在后续补丁层移除行 `client-ui-redaction`。
- 该服务需要基础组合里的模型运行时、会话存储和 Settings 服务；没有它们的 profile 挂载本功能包后不会改写任何请求，其设置方法返回 `redaction/service-unavailable`。
