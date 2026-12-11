---
description: "安全研究设置页的 Host 侧：通过 securityAdmin Remote 命名空间读写授权存储、执行后端、出口策略、工具链，以及得分点与人评。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-admin

[English](README.md) | 中文

## Summary
用这个包从浏览器读写安全研究设置。该服务是 `securityAdmin` Remote 命名空间的 Host 所有者：它把每次调用都转发给拥有数据的服务——授权存储、执行后端、出口策略、工具链，以及得分点与人评——并且不注册任何工具、prompt 段落或会话入口，所以其中没有任何内容对模型可见。
## Table of Contents
- [使用本包](#use-this-package)
- [授权](#grants)
- [执行事实](#execution-facts)
- [得分点与人评](#score-points-and-human-score)
- [会话预设](#session-preset)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把本包与 `@cinlan/clh-cinlan-security-scope`（它唯一注入的服务）并列挂载，并挂在任何为浏览器提供 Remote 的组合旁边。其余服务都在调用时用 `ctx.get()` 读取，所以只挂了授权存储的组合照样能加载本服务，并对缺少所有者的方法回答 `security-admin/service-unavailable`。浏览器半边调用 `remote.securityAdmin.listGrants()`、`saveGrant(grant)`、`removeGrant(id)`、`listBackends()`、`describeBackendConfig()`、`describeEgress()`、`describeEgressConfig()`、`verifyEgress(backendId?)`、`invalidateEgress(backendId?)`、`describeToolkit()`、`describeToolkitConfig()`、`preflight(backendId?, options?)`、`invalidateToolkit()`、`listScorePoints()`、`saveScorePoint(point)`、`getHumanScore(engagementId)`、`recordHumanScore(engagementId, input)` 与 `describeSessionPreset(sessionId)`。
| 方法 | 返回 | 用途 |
|---|---|---|
| `listGrants()` | `GrantListingView` | 通过校验的授权记录、存储排除的每个文件及其原因，以及当前的授权模式 |
| `saveGrant(grant)` | `void` | 校验、写入并读回一条授权记录 |
| `removeGrant(id)` | `void` | 删除一条授权记录 |
| `listBackends()` | `readonly BackendView[]` | 每个已声明后端及其解析后的连接事实 |
| `describeBackendConfig()` | `BackendConfigView` | 注册表对每次运行施加的并发、运行时限、输出与隧道上限 |
| `describeEgress()` | `readonly EgressVerification[]` | 每个后端已缓存的出口记录，不发探测 |
| `describeEgressConfig()` | `EgressConfigView` | 已声明的出口探测端点、探测程序、DNS 探测与验证有效期 |
| `verifyEgress(backendId?)` | `readonly EgressVerification[]` | 验证一个或全部后端并回答记录 |
| `invalidateEgress(backendId?)` | `void` | 丢弃一个或全部已声明后端已缓存的出口验证 |
| `describeToolkit()` | `readonly ToolkitView[]` | 每个后端已缓存的工具链发现，不发探测 |
| `describeToolkitConfig()` | `ToolkitConfigView` | 已声明的工具、它们服务的动作类别与探测上限 |
| `preflight(backendId?, options?)` | `readonly PreflightReport[]` | 报告一个或全部后端的就绪情况；`force` 重新探测工具链并重新验证出口 |
| `invalidateToolkit()` | `void` | 丢弃每个已声明后端已缓存的发现 |
| `listScorePoints()` | `readonly ScoreRule[]` | 本部署生效的得分点 |
| `saveScorePoint(point)` | `ScoreRule` | 保存一条得分点定义 |
| `getHumanScore(engagementId)` | `HumanScoreView \| null` | 操作员的人评，没有记录时为 null |
| `recordHumanScore(engagementId, input)` | `HumanScoreView` | 记录操作员的人评 |
| `describeSessionPreset(sessionId)` | `SessionPresetView` | 会话已存日志记录的预设、创建头记录的预设，及其最近的若干次选择 |

所有者的拒绝会变成该命名空间自己的 Remote 错误：`security-admin/service-unavailable` 指出组合里没挂的服务，`security-admin/invalid-request` 带不可用请求的理由，`security-admin/grant-missing` 指出存储里没有的授权，`security-admin/unknown-backend` 指出注册表里没有的后端，`security-admin/failed` 带其余失败的理由。
### 部署旋钮
`maxPresetSelections` 是本包的 `Config`：一次 `describeSessionPreset()` 回答最多带的预设选择条数，默认 16。选择更多的会话回答最近的若干条，从旧到新。

<a id="grants"></a>
## 授权
`listGrants()` 返回授权守卫所执行的那次读取和授权存储运行的授权模式：通过校验的记录（文件从新到旧）、存储排除的每个文件及其不构成授权的原因，以及取值为 `open` 或 `strict` 的 `authorization`。在 `open` 下，授权记录只标注范围，不拦截任何调用；在 `strict` 下，没有有效授权记录覆盖的调用被拒绝。`saveGrant(grant)` 与 `removeGrant(id)` 是全仓对 `$CLH_HOME/security/grants` 唯一的写路径；守卫先按自己的规则校验每条记录再触碰目录，原子写入，并把目录读回。被删除的授权从下一次调用起不再放行，因为每次评估都重新读目录。

<a id="execution-facts"></a>
## 执行事实
`listBackends()` 经后端注册表读取每个已声明后端，连接事实已对照 OpenSSH 配置解析。`describeEgress()` 与 `describeToolkit()` 回答出口与工具链服务已经持有的内容，不发探测：从未验证或探测过的后端回答 `unknown` 记录或没有发现。`verifyEgress(backendId?)` 与 `preflight(backendId?)` 运行这两个服务自己的探测并回答产出的记录；不指明后端时按注册顺序覆盖全部已声明后端。`invalidateToolkit()` 丢弃每个已声明后端已缓存的发现，使下一次决策重新探测。`invalidateEgress(backendId?)` 丢弃一个后端及其声明的每个代理池条目已缓存的出口验证，或丢弃全部已声明后端的，使下一次决策重新验证；`preflight(backendId?, { force: true })` 在发现与记录仍新鲜时也重新探测工具链并重新验证出口。
`describeToolkitConfig()`、`describeEgressConfig()` 与 `describeBackendConfig()` 回答工具链、出口与后端服务声明了什么：工具及其服务的动作类别、是否声明了版本命令与隧道代理参数，出口探测端点及探测程序与 DNS 探测，以及注册表的并发、运行时限、输出与隧道上限。它们不带任何探测命令，也不发探测，所以在验证前后回答相同。这些方法都不改配置值：后端、出口端点与已声明工具都是组合事实，在 `cordis.yml` 里编辑。

<a id="score-points-and-human-score"></a>
## 得分点与人评
`listScorePoints()` 与 `saveScorePoint(point)` 读写得分服务生效的得分点；保存时省略的字段保留台账里的值。`getHumanScore(engagementId)` 与 `recordHumanScore(engagementId, input)` 读写操作员的人评，它与机评分开，任何模型工具都够不到。演练没有记录过人评时，`getHumanScore()` 回答 `null`。

<a id="session-preset"></a>
## 会话预设
`describeSessionPreset(sessionId)` 通过官方的会话持久化通道按有界分页读取一个会话已存的日志，回答其最后一条 `agent-preset/selected` 事件的预设——会话从未选择过时则是创建头里的预设——创建头自己记录的预设，以及按序号排列的最近若干次选择。因此，以某个预设创建、之后又选了另一个预设的会话，仍然报告它创建时的预设。存储里没有该会话是 `security-admin/unknown-session`；会话是活的但没有已存日志是 `security-admin/failed`，因为没有任何通道能读未落盘的日志。该方法只读：本包不切换会话预设，任何模型工具也够不到它。

<a id="model-experience"></a>
## 模型体验

None, as this package answers browser calls over the `securityAdmin` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache 影响

None; the package never assembles or sends provider requests.

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 本服务自身不含任何规则：授权、得分点或人评由拥有它的服务接受或拒绝，本包只把拒绝映射成 Remote 错误。
- 没挂 `securityScope` 的组合无法加载本服务，授权方法也没有替代所有者。
- `describeEgress()`、`verifyEgress()`、`invalidateEgress()`、`describeToolkit()`、`preflight()` 与 `invalidateToolkit()` 需要后端注册表才知道有哪些后端，因此缺少它时它们对 `securityBackend` 回答 `security-admin/service-unavailable`；三个声明读取只需要拥有该声明的服务。
- `describeBackendConfig()` 回答注册表级别的上限；后端自己的上限在它的 `BackendView.concurrency` 里，声明没有写时为 `null`，此时适用 `maxConcurrentPerBackend`。
- 不指明后端的调用按顺序覆盖全部已声明后端，所以有多个远端后端的组合要先为每个后端跑一次探测或 preflight 才回答。
- 本包不带浏览器半边；调用该命名空间的设置页是后续改动。
- `describeSessionPreset()` 只读已存日志，所以事件未落盘的会话读不到；日志没有指明预设时组合按默认值应用的预设不在日志里，这样的会话回答空文本。
