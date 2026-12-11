---
description: "安全研究设置的浏览器界面：独立的「安全研究」设置页及其六张卡片、只读的「编排」设置页、会话面板的「安全研究」section 与预设回落告警、以及环境行，全部走 securityAdmin Remote 命名空间。"
kind: "package-reference"
---
# @cinlan/clh-client-ui-security-admin

[English](README.md) | 中文

## Summary
用这个包给 Cordis profile 加上安全研究设置界面。浏览器半边挂载生成的 `securityAdmin` Remote 贡献，注册独立的「安全研究」设置页及其六张卡片，注册只读的「编排」设置页，注册会话面板的「安全研究」section，并注册安全研究会话的环境行。

## Table of Contents
- [Use this package](#use-this-package)
- [Settings page](#settings-page)
- [Orchestration page](#orchestration-page)
- [Session panel section](#session-panel-section)
- [Environment row](#environment-row)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把这个包与 `@cinlan/clh-cinlan-security-admin`（其 Host 服务应答本入口挂载的命名空间）、`@cinlan/clh-client-ui-workspace`（其导航负责起会话）和 `@cinlan/clh-client-ui-session`（其适配器报告主视图会话）一起挂载。入口注入 `remote`，挂载 `securityAdmin`，然后注册各个界面；没有该 Host 行的 profile 没有命名空间可挂，这一行会在加载时失败。`securityRange` 与 `agentPresets` 命名空间属于挂载它们的包：本入口只读取已挂载的命名空间服务，绝不挂第二份，所以没有主面板或没有预设界面的装配仍能加载，并显示这些读取不可用。

<a id="settings-page"></a>
## Settings page
该页是一条 `settings.section` 记录，id 为 `security-research`，order 为 5：排在通用设置（0）之后、模型（10）之前，所以官方各 section 的相对顺序不变。它按固定顺序渲染六张卡片，每张卡片各占一个卡片框。每张卡片都注册在填充它的端点的 Remote 门控之内，所以当前 Peer 不能调用的卡片仍留在页面上，并显示当前会话不能读取它；页面本身从不消失。

| 卡片 | 读 | 写 |
|---|---|---|
| 授权范围 | `listGrants`，含每个被跳过的文件及原因 | `saveGrant`、`removeGrant` |
| 执行主机与出口 | `listBackends`、`describeEgress` | 无；`verifyEgress` 重新跑探测 |
| 配置体检 | `preflight`、`listBackends`、`listGrants`、`describeEgress`、`describeToolkitConfig`、`describeEgressConfig`、`describeBackendConfig` | 无；带 `force` 的 `preflight` 会重探工具链并重验出口，`invalidateEgress` 之后接 `verifyEgress` 会重新验证出口 |
| 工具箱 | `describeToolkit` | 无 |
| 评分 | `listScorePoints`、`getHumanScore`、`listEngagements` | `saveScorePoint`、`recordHumanScore` |
| 知识库 | `listPocs` | 无 |

授权范围卡片是唯一写授权记录的地方。它的对话框限制高度并自行滚动正文，所以保存与取消始终可见；被拒绝时在操作上方显示本地化前缀加服务自己的 `detail`，改动任一字段即清除该提示。保存之前，卡片先判断浏览器能判断的字段——id 的字符集、名称、至少一行目标、至少一个动作、以及要么留空要么是两个可解析且先后正确的时间——并逐个点名不在位的字段；整条记录仍由拥有该数据的服务校验，包括大小、后端名与高级字段。目标的每一行在提交前都按主机读取：粘来的 URL 或 `host:端口` 会去掉协议、账号、端口与路径，`*.` 前缀原样保留、绝不并入 apex，读不出主机的行原样提交由服务拒绝，表单并逐行回显将按什么提交。两个时间框都可以留空，留空即删除之前一直有效；此时对话框显示「长期有效」徽标、一句警示与一键填 30 天，只填一个时间则被拒绝。保存是整条替换，所以对话框在加载到的那条记录之上编辑草稿，表单不拥有的字段原样随行；`proxyEntries`、`egressPolicy` 与 `evidencePolicy` 以只读方式展示。表单提供 `listBackends` 声明的后端供勾选，一条都不选的记录不授权任何后端。保存或删除后会重新读取列表。体检卡片可以请这张卡片打开对话框：两张卡片是各自独立的注册，所以这个请求是 `apply` 拥有的一个裸可观察源，经 `hooks` 舱位到达这张卡片。 在 `open` 授权下，卡片的标题带有「可选」，并说明不写授权也能执行、这里的记录只用于标注范围与备注；「不选执行主机就不放行任何执行」的警示只在 `strict` 下显示。

配置体检卡片在 `open` 授权下开头是三步——声明执行主机、声明工具、开始探测——在 `strict` 下于第二步与最后一步之间多出一步：写授权并勾执行主机。每步一个状态点、一句白话、一个操作：前两步复制 lab-local 环境模板的 `cordis.yml` 片段，授权一步请授权范围卡片打开对话框，探测一步在没有探测报告的机器上开始首次探测，否则强制重新探测。完整证据收在「详细信息」里：为每个声明项、授权项与探测项给出四种状态之一——已配置、未配置、不适用、需处理——并写明在哪配，以及不在位时的下一步；还按执行主机把每项检查重复成一张矩阵。在 `strict` 下，没有失效时间的授权被标成需处理，并给出下一步（给它设失效时间）；在 `open` 下，每个授权项按原样显示，空的授权存储不适用，没有任何一项要求处理。它不修改任何配置：只有授权记录可以在这里改，执行主机、工具与出口策略的声明只能在 `cordis.yml` 里改。

评分卡片在操作者动手的那一刻就保存评分点：开关点击即保存，名称与封顶两个输入框失焦或回车即保存。保存进行中的那一行被禁用，并丢弃第二次操作。被拒绝的写入显示拥有数据的服务自己的原因，并把被编辑的字段弹回账本里的值；被接受的写入重新读取列表，并把该行标为已保存。这张卡片还记录操作者对主面板命名空间所列演练的人评。当前会话不能调用某个端点时，对应的写控件隐藏。

<a id="orchestration-page"></a>
## Orchestration page
该页是第二条 `settings.section` 记录，id 为 `security-orchestration`，order 为 6：紧跟「安全研究」（5），仍在模型（10）之前，所以官方各 section 的相对顺序不变。它按固定顺序平铺展示安全研究这条线上六个预设声明的编排——指挥（`security-research`）、侦察（`security-recon`）、攻击面梳理（`security-assess`）、漏洞验证（`security-vuln`）、利用（`security-exploit`）、内网横向（`security-internal`）——每个预设一个小节，显示该预设的本地化名称、本地化描述，以及声明的子插件列表纯文本。每个小节默认折叠，各带一个展开/收起的开关；编排正文只在该小节展开时存在，页面不提供其它控件，因为编排是部署的声明，改 `cordis.yml` 必须重启 Host，所以刷新只能答出页面已经显示的那份文本。小节的读取状态在头部显示，无论折叠还是展开，所以正在读取或读取失败都不会被开关藏起来。展开状态只属于挂载中的小节：跨重挂载不保留，重新打开页面时六个小节仍然是折叠的。视图注册在 `agentPresets/list` 的 Remote 门控之内，所以当前会话不能读取预设列表时，页面在视图的位置显示自己的不可用状态；页面本身从不消失。某个预设的编排读取失败时，原因显示在该预设自己的小节里，其余五个照常显示。官方的「Agent 预设」页已经覆盖部署的全部预设，所以本页只展示安全研究这条线。

<a id="session-panel-section"></a>
## Session panel section
该 section 排 order 210，在子智能体之后、共享任务之前。它显示活会话当前运行的预设，以及它的直接子智能体中有多少个活跃；不显示演练、得分与阶段。当前预设取自活的 `agentPreset` 投影，绝不取自存储日志。存储日志只在会话 id 变化时读一次，只为判断该会话是否以 `security-research` 创建、或曾经选过它；若满足其一而活预设已是别的预设，section 就告警「授权守卫与安全工具已不在」，并提供新建安全研究会话的动作。存储日志读取失败证明不了任何事，所以 section 保持静默。

<a id="environment-row"></a>
## Environment row
只有主视图会话运行 `security-research` 预设时才注册这一行。它显示已声明的执行主机数、出口记录证明了什么、当前的授权模式（`strict` 下是授权条数，`open` 下显示「授权 开放」），以及最近一次探测找到了多少声明工具。当前会话不能读的事实、读取失败、以及什么都没声明的部署，各有各的状态。

## Model Experience

None，因为本包只在浏览器里渲染 `securityAdmin` Remote 命名空间之上的设置界面，不触碰任何提示词、消息、schema、流或工具结果。

#### KV Cache effect

None；本包从不组装或发送 provider 请求。

## Known Limitations and Deferred Work
- 六张卡片里五张只读；只有授权范围卡片的授权写入，以及评分卡片的评分点与人评写入是写路径，且都经过拥有数据的服务。编排页只读。
- 评分点在操作当下就保存，所以被拒绝的值不会留在输入框里：那一行回到存储的值，服务的原因显示在列表下方。服务会去掉首尾空白的名称，以账本读回的值为准，而不是以输入框为准。
- 卡片与列表的注册各按一个端点门控：缺了它该卡片或该列表就没有意义的那个端点。卡片调用的其余端点在卡片内用访问 seat 门控，只隐藏该控件或只显示该部分的不可用状态。
- 授权对话框的字段校验只是早提示：记录的大小、后端名、高级字段以及存储是否接受写入，仍由拥有该数据的服务决定；浏览器读不出主机的目标行原样提交，由服务以自己的原因拒绝。
- 知识库与人评读取依赖主面板的 `securityRange` 命名空间，编排视图依赖 `agentPresets` 命名空间；没有它们的装配显示读取不可用，而不是失败。
- 人评表单把 OPSEC 扣分条款当自由文本录入，因为没有端点列出部署声明的条款；未知条款由拥有数据的服务拒绝，并显示其原因。
- 预设回落告警需要存储日志：没有存储日志的活会话、未知会话 id、以及读取失败都会让 section 保持静默；活投影没有携带预设时告警也不会出现。以 security-research 预设创建的会话不会记录对它的选择，所以告警同时读取创建头里的预设与选择记录。
- 环境行只从主视图会话注册；在别的界面里显示的会话保留自己的面板 section，但没有这一行。
- section 与环境行不跨重挂载保留状态；每次挂载都重新读取各自的事实。
