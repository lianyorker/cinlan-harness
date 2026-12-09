---
description: "安全台账：演练与资产的记账、有界的台账查询与演练报告，以及其会话入口的四个台账工具。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-ledger

[English](README.md) | 中文

## Summary
用这个包保存一次安全研究演练的台账：打开演练、记录观察到的资产、以有界分页读回台账，并导出演练报告。Host 服务拥有这些记账与报告；会话入口向模型提供四个台账工具，并声明 `security_asset_record` 受守卫。
## Table of Contents
- [使用本包](#use-this-package)
- [台账工具](#ledger-tools)
- [会话入口](#session-entry)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把 Host 服务挂在安全研究组合所在的位置，与 `@cinlan/clh-cinlan-security-store`、`@cinlan/clh-cinlan-security-scope` 并列，并且只在它应当提供调用的那个 context 里挂 `@cinlan/clh-cinlan-security-ledger/session`——Agent 的 setup context 或某个预设行。该服务自身不注册任何工具，也不注册任何 `tools/pre-execute` 监听。
| 方法 | 返回 | 用途 |
|---|---|---|
| `openEngagement({ id, name, scope })` | `EngagementRecord` | 打开一个演练 |
| `recordAsset({ engagementId, target, kind, ports?, …, grantId? })` | `AssetRecord` | 记录或更新一个资产 |
| `query({ kind, engagementId?, limit?, cursor? })` | `LedgerPage<…>` | 回答演练、资产或战果的一页有界结果 |
| `exportReport(engagementId)` | `{ path, bytes, truncated }` | 写出某个演练的 Markdown 报告 |

每个方法都在执行写入的那个操作里校验自己的参数，因此绕过工具的调用方也无法存下工具会拒绝的记录。`exportReport` 写出 `$CLH_HOME/security/reports/<engagementId>/report.md` 并返回其路径、大小以及是否被大小上限截断；服务不自造 deliverable 事件，模型用 `present` 工具把文件交给用户。
### 部署旋钮
`maxReportBytes` 是一份导出报告的大小上限，默认 1 MiB；更长的报告会在字符边界处截断、标记，并以 `truncated` 报告。

<a id="ledger-tools"></a>
## 台账工具
| 工具 | 受守卫 | 用途 |
|---|---|---|
| `security_engagement_open` | 否 | 打开一个演练；`id` 必须是 1 到 64 个小写字母、数字、点、下划线或连字符且以字母或数字开头，`scope` 必须是 `external`、`lab`、`self-owned` 或 `loopback` |
| `security_asset_record` | 是 | 记录某个演练的一个资产：裸主机、类别与观察到的端口 |
| `security_ledger_query` | 否 | 读取演练、某个演练的资产或某个演练的战果，每次一页有界结果 |
| `security_report_export` | 否 | 写出某个演练的 Markdown 报告并返回其路径 |

`security_asset_record` 受守卫：目标参数 `target`，动作参数 `action`。它的工具体在写入之前自己询问 `ctx.securityScope.evaluate()`，因此没有挂守卫监听的会话同样被闸门拦下；放行这次调用的授权会随资产一起落库。`security_ledger_query` 与 `security_report_export` 只读本机台账、不触达任何目标，因此不需要授权。每次写入在 Host 日志里记一行，列出工具、演练、目标与授权；不记录任何其他参数。

<a id="session-entry"></a>
## 会话入口
`@cinlan/clh-cinlan-security-ledger/session` 是函数插件，注入 `securityLedger`、`securityScope` 与 `tools`。它先声明 `security_asset_record` 受守卫，再在挂载它的 context 里注册四个工具；缺少注入会让该入口保持未激活。没有挂载该入口的会话没有任何台账工具。没有任何出厂 profile 或 bundle 挂载该入口；由预设挂载。
<a id="model-experience"></a>
## 模型体验

### 四个台账工具

#### 模型看到什么

会话入口的四个工具，以及它们的定义所声明的参数与结果字段。它们不在生成的[工具目录](../../../docs/tool-catalog.zh.md)里，因为没有任何出厂 profile 挂载该入口；由预设挂载。不向系统提示添加任何内容，没有挂载该入口的会话一个也看不到。

#### Token 影响

在模型调用台账工具之前为零 token。每次调用向该会话的历史追加它自己的结果：一行演练、记录下的资产、一页有界结果，或报告路径与大小。

#### KV Cache 影响

仅追加；只要入口保持挂载，schema 就留在可复用的请求前缀里，每个结果都是其后的一条新工具结果，因此不会使现有 KV Cache 条目失效。

### 被拒绝的资产记录

#### 模型看到什么

当会话调用 `security_asset_record` 而没有授权放行时，该调用失败，其结果内容就是守卫自己的理由，例如：

##### 未获授权的资产记录的拒绝理由

```markdown
Tool "security_asset_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token 影响

每次被拒绝的调用产生一条失败的工具结果；不向会话添加其他内容。

#### KV Cache 影响

仅追加；拒绝是位于可复用前缀之后的一条新工具结果，不会使现有 KV Cache 条目失效。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 报告只有 Markdown 一种形式，并且每次按页大小读取资产与战果直到台账读完，因此非常大的演练会产出被大小上限截断的报告。
- 台账工具只能通过台账查询读取战果；记录战果由 `@cinlan/clh-cinlan-security-finding` 拥有。
- `exportReport` 只写文件并返回路径；把文件交给用户是模型的 `present` 调用，本包无法替它完成。
