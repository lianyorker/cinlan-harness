---
description: "出站请求脱敏的浏览器界面：「脱敏」设置分区与右侧栏「脱敏」页签，都走 redaction Remote 命名空间。"
kind: "package-reference"
---
# @cinlan/clh-client-ui-redaction

[English](README.md) | 中文

## Summary
用这个包给 Cordis profile 加上脱敏界面。浏览器半边挂载生成的 `redaction` Remote 贡献，并在其上注册两个界面：设置页的「脱敏」分区，用户在那里打开脱敏并编辑脱敏的内容；右侧栏的「脱敏」页签，显示当前会话在请求到达模型之前脱敏了什么。本包自己不运行任何规则：每一次预览和每一项设置都由 `@cinlan/clh-cinlan-redaction` 的宿主服务计算和保存。

## Table of Contents
- [使用本包](#use-this-package)
- [设置分区](#settings-section)
- [右侧栏页签](#right-column-tab)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
通过 `@cinlan/cinlan-redaction-bundle` 挂载本包，它把本包的行插在 `@cinlan/clh-cinlan-redaction` 的行旁边，后者的服务应答本入口挂载的命名空间。没有该服务的组合应答 `redaction/service-unavailable`，两个界面随即显示这一失败，而不是显示空页面。

<a id="settings-section"></a>
## 设置分区
本分区是一个 `settings.section` 条目，id 为 `redaction`，order 为 7：排在两个安全研究页面（5 和 6）之后、模型（10）之前。只有当前 Peer 可以调用 `redaction/describe` 时才注册它；可以读设置但不能调用 `redaction/update` 的 Peer 看到的是只读页面，所有控件禁用，并有一句说明原因。

| 卡片 | 读取 | 写入 |
|---|---|---|
| 状态 | `describe`：是否已开启、规则指纹的前八位、占位符密钥是否已保存、近 7 天的请求数、替换数、提醒数与拦截数 | 无 |
| 总开关 | `describe` | `secrets`、`personal` |
| 类别细项 | `describe` | `kinds.<类别>` |
| 关键字 | `describe` | `words`、`wordsAnyCase`、`wordsWhole` |
| 自定义规则 | `describe` | `rules` |
| 从不脱敏 | `describe` | `allow` |
| 命中后的动作 | `describe` | `actions`，整对象写入 |
| 试一试 | `preview` | 无 |

开关与动作在改变的那一刻保存。关键字、规则与例外在字段失焦或收到回车时保存；用户新增后留空的条目不保存。每次写入都带上页面最近一次读取的版本号。

主机名与公网 IP 两类的开关旁各有一句提示：两者在渗透测试会话里都容易误判，默认关闭。

动作卡片列出宿主服务能产生的每一个占位符类别、关键字类别，以及自定义规则声明的每个类别名。不在 `actions` 里的类别按脱敏处理。

<a id="right-column-tab"></a>
## 右侧栏页签
页签类型对每个会话注册，并出现在引导页上。页签主体显示当前会话的四项事实：列出的请求数、它们累计的替换处数、其中被拦截的次数，以及当前生效的规则版本。下方列出最近 50 条请求记录，每条显示时间、模型、命中个数、替换处数、耗时，以及这次请求是否被拦截。

页签主体在挂载时读取一次，此后在每次点击刷新按钮时、每次收到会话通知（一轮开始或结束、用户消息到达）时重新读取。它不轮询。

记录不含值文本。所选记录的详情在记录带有摘录时有三个视图：每个被改写字段的改写后文本（占位符高亮）、同样的文本（每个占位符显示为值的打头字符与长度），以及明细表（类别、所在字段、打头字符、长度、占位符、次数、动作，以及占位符前后的改写后文本）。早于摘录功能的记录只有明细表。摘录从改写后的文本截取，所以页签不显示原文，也不显示二者的对照。

脱敏未开启时，页签主体保留汇总，并用一句话说明到哪里打开脱敏。没有记录的会话显示空状态。

只有当前 Peer 可以调用 `redaction/listRequests` 时才注册页签主体；否则页签显示当前会话不能读取这些记录。

## Model Experience

无。本包只渲染走 `redaction` Remote 命名空间的浏览器界面，不接触提示词、消息、schema、流或工具结果。

#### KV Cache effect

无；本包从不组装或发送 provider 请求。

## Known Limitations and Deferred Work
- 设置分区在重新挂载后不保留状态，每次挂载都重新读取设置。
- 一次会话通知会推进所有会话共用的页签计数器，所以不在屏幕上的会话收到通知后，页签主体也可能重新读取。
- 页签最多列出 50 条记录，不提供翻页；记录更多的会话显示最近的 50 条。
- 脱敏未开启时，页签只说明到哪里打开脱敏，不打开设置面板：没有框架座位能让功能插件打开另一个包的设置面板。
- 规则编辑器在保存前只检查类别名是否已填写；前缀、正则表达式与类别名由所属服务校验，服务给出的原因显示在页面下方。
