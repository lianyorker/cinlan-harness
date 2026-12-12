---
description: "安全研究的浏览器面板：侧栏条目、它打开的只读演练页（含资产、战果、证据、未决问题、得分、知识库与报告页签），以及右栏两个只读页，走 securityRange Remote 命名空间。"
kind: "package-reference"
---
# @cinlan/clh-client-ui-security-range

[English](README.md) | 中文

## Summary
用这个包给 Cordis profile 加上「安全研究」面板。浏览器半边挂载生成的 `securityRange` Remote 贡献、注册侧栏条目，并注册该条目打开的主面板；面板选择一个演练、在它的七个只读页签之间切换、刷新所展示的内容，并用一段可编辑的起手式启动一个安全研究会话。
## Table of Contents
- [Use this package](#use-this-package)
- [Panel](#panel)
- [Right column](#right-column)
- [New security session](#new-security-session)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把它挂在 `@cinlan/clh-cinlan-security-range` 旁边，后者是本条目所挂命名空间的 Host 服务；并挂在 `@cinlan/clh-client-ui-workspace` 旁边，由它的导航启动会话。本条目注入 `remote`、挂载 `securityRange`，然后注册自己的面板；profile 里没有那行 Host 就没有命名空间可挂，该行会在加载时失败。

<a id="panel"></a>
## Panel
侧栏条目在 `sidebar.panellist` 里排第 8 位，选中 `security-range` 主面板。页面把 Host 台账里的演练列在记录条数旁边的选择器里，并用七个页签展示所选演练；每张表都由页签主体自绘。
| 页签 | 读取 | 展示 |
|---|---|---|
| 资产 | `listAssets` | 目标、类别、端口、指纹、优先级、状态与最近发现时刻 |
| 战果 | `listFindings` | 目标、标题、严重度、动作、状态、证据 id 与创建时刻 |
| 证据 | `listEvidence` | id、操作、置信度、来源、状态与创建时刻，可按审计状态筛选 |
| 未决问题 | `listResidualUnknowns` | 问题、领域、状态、严重度与建议探测，可按生命周期状态筛选 |
| 得分 | `getScoreBoard` 与 `listScoreHits` | 总分、按得分点与按分组的汇总、封顶使用量、去重桶、未核实证据数、待人工研判项，以及命中表 |
| 知识库 | `listPocs` | 标题、类别、指纹、成功与失败次数与最近使用时刻，可用指纹输入框收窄 |
| 报告 | `getReport` | 已导出的 Markdown 报告纯文本，带路径、字节数，以及被读取上限截断时的提示 |

证据页签只列出一行的操作与元数据，不列它的参数与结果。得分页签只显示机评，并写明人评在报告里、两套口径不相加。台账为空、某个页签没有记录、报告尚未导出、读取失败各有自己的状态文案。头部的刷新控件会重新读取演练与当前可见的页签；读取进行中该控件禁用。

每个界面都放在它所读端点的 Remote 访问闸门里：条目与页面在 `remoteAccess.whenAccess('securityRange/listEngagements')` 里，每个页签主体在填它的那个端点的闸门里——`listAssets`、`listFindings`、`listEvidence`、`listResidualUnknowns`、`getScoreBoard`、`listScoreHits`、`listPocs` 与 `getReport`。当前 Peer 不能调用的端点，其页签仍留在页签栏里并显示不可读，而不是消失。

<a id="right-column"></a>
## Right column
屏幕上的会话运行 `security-research` 预设时，本插件在右栏注册两个只读页签类型：**目标详情**读 `listAssets` 与 `listFindings`，**得分明细**读 `getScoreBoard` 与 `listScoreHits`。两者都展示主面板所选的演练，用的是主面板各页签自绘的那批表；得分页只显示机评，并写明人评在报告里、两套口径不相加。每个页签持有自己的刷新代次；当前 Peer 不能调用它所读端点时，该页签显示当前会话不能读取。预设变化或屏幕会话被替换时，两个页签一起撤销。

所选演练由每个插件 fiber 里的一个 owner 持有，并经各注册的 `hooks` 舱同时交给主面板与两个页签。面板通过该 owner 的回调写它：选择器挑一个，每份新列表都会把它落定——当前演练还在列表里就保留，否则由列表第一条接手，列表为空则清空。主面板注册在 root 作用域的槽里，两个页签注册在 session 作用域的槽里，而一个声明式 store 句柄不能跨两个作用域。

<a id="new-security-session"></a>
## New security session
头部按钮打开一个对话框，里面是一段可编辑的起手式——先写目标，再写阶段；起手式里不出现授权字样，一次调用是否被允许由 `security_*` 工具的返回决定——并通过 `ctx.uiWorkspace.startSession(undefined, { agentPreset: 'security-research', prompt, whenDraftExists: 'replace' })` 启动会话。工作区导航会复用空白会话或新建一个，而首轮锁定预设的会话只能在这两种会话上启动；被复用的空白会话里还留着的草稿会被起手式替换。对话框写明新会话使用 security-research 预设，即指挥角色。
## Model Experience

None, as this package renders a browser panel over the `securityRange` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache effect

None; the package never assembles or sends provider requests.
## Known Limitations and Deferred Work
- 面板对台账是只读的：不能创建、修改或删除演练及其任何记录。新建会话控件只启动会话，不往台账写任何东西。
- 报告在一个 `pre` 元素里以纯文本展示；Markdown 的任何部分都不会被渲染成 HTML。
- 得分页签只显示机评；操作员的人评不经这个命名空间读取，只留在报告里。
- 面板不注册设置区、不注册会话面板 section；右栏只有两个页签：目标详情与得分明细。
- 页面在本地状态里持有演练列表，每个页签主体持有自己的一页；选择只在插件 fiber 存活期间跨重新挂载保留，其余都不缓存。
- 右栏没有证据预览：展示证据行的参数或结果之前，要先确认脱敏覆盖面。右栏也没有 VM 终端：没有 Remote 端点、也没有客户端流通道承载它。
- 两个右栏页签只在屏幕上的会话投影出 `security-research` 预设时存在；主面板本身在任何会话里都列出演练。
- 页签主体只显示 Host 回答的第一页；台账里还有更多行时会显示只展示第一页的提示。
