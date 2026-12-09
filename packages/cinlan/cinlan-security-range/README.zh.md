---
description: "安全台账的 Host 侧列表：通过 securityRange Remote 命名空间读取演练、资产、战果、证据、未决问题、得分命中、得分盘、POC 库与已导出的报告。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-range

[English](README.md) | 中文

## Summary
用这个包从 Host 读取安全研究台账。该服务是 `securityRange` Remote 命名空间的 Host 所有者：它列出 `ctx.securityStore` 持有的内容——演练，以及某个演练的资产、战果、证据、未决问题、得分命中与 POC 记录——读取 `ctx.securityScore` 算出的机评得分盘，并读取台账已导出的报告，且不暴露任何写操作，所以展示台账的面板只能读。
## Table of Contents
- [使用本包](#use-this-package)
- [台账列表](#ledger-listings)
- [报告](#report)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把本包与它所读取台账的 `@cinlan/clh-cinlan-security-store` 并列挂载，并挂在任何为浏览器提供 Remote 的组合旁边；它不注入其他服务，也不需要 provider。浏览器半边调用 `remote.securityRange.listEngagements()`、`listAssets()`、`listFindings()`、`listEvidence()`、`listResidualUnknowns()`、`getScoreBoard()`、`listScoreHits()`、`listPocs()` 与 `getReport()`。
| 方法 | 返回 | 用途 |
|---|---|---|
| `listEngagements()` | `readonly EngagementSummary[]` | 全部演练，从新到旧，上限为 `maxEngagements` |
| `listAssets(engagementId, { limit?, cursor? })` | `LedgerPage<AssetRecord>` | 某个演练资产的一页有界结果 |
| `listFindings(engagementId, { limit?, cursor? })` | `LedgerPage<FindingRecord>` | 某个演练战果的一页有界结果 |
| `listEvidence(engagementId, { status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord>` | 某个演练证据的一页有界结果 |
| `listResidualUnknowns(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ResidualUnknownRecord>` | 某个演练未决问题的一页有界结果 |
| `getScoreBoard(engagementId)` | `ScoreBoard` | 得分服务算出的机评得分盘 |
| `listScoreHits(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ScoreHitRecord>` | 某个演练得分命中的一页有界结果 |
| `listPocs({ engagementId?, fingerprint?, kind?, limit?, cursor? })` | `LedgerPage<PocRecord>` | POC 库的一页有界结果 |
| `getReport(engagementId)` | `ReportView` | 台账为该演练导出的 Markdown 报告 |

`EngagementSummary` 带 `id`、`name`、`status` 与 `createdAt`；四者都是 JSON 字符串，`status` 原样读取、不解释。列表回答一页，只有还有更多行时才带 `nextCursor`。
### 部署旋钮
`maxEngagements` 是本包的 `Config`：一次列表最多返回的摘要条数，默认 500。台账里更多时只返回最新的那些，超限会记入 Host 日志。`maxReportBytes` 是一次 `getReport()` 最多回答的字节数，默认 1 MiB；更大的文件在字符边界处截断并标 `truncated`。所有列表的页大小是存储的 `maxPageSize`。

<a id="ledger-listings"></a>
## 台账列表
每次调用都读取存储服务持有的台账数据库，所以 Host 运行期间台账工具写入的记录会在下一次调用出现。存储的拒绝会变成该命名空间自己的 Remote 错误：演练不在台账里时是 `security-range/unknown-engagement`，页请求不可用时是 `security-range/invalid-request`，其余失败是 `security-range/read-failed`，每个都带存储自己的理由作为 `detail`。组合里没有挂得分服务时，`getScoreBoard()` 回答 `security-range/score-unavailable`。

<a id="report"></a>
## 报告
`getReport(engagementId)` 读取 `$CLH_HOME/security/reports/<engagementId>/report.md`，也就是 `security_report_export` 写下的那份文件，并回答它的绝对路径、文件字节数、文本是否被截断，以及 Markdown 文本。id 必须是纯目录名——1 到 64 个小写字母、数字、点、下划线或连字符，并以字母或数字开头——所以读取不会离开报告目录；其他 id 在拼路径之前就被 `security-range/invalid-request` 拒绝。演练没有导出过报告时回答 `security-range/report-missing`。

<a id="model-experience"></a>
## 模型体验

None, as this package answers browser calls over the `securityRange` Remote namespace and touches no prompt, message, schema, stream, or tool result.

#### KV Cache 影响

None; the package never assembles or sends provider requests.

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 列表与报告读取都是只读的：本包不创建、编辑或删除任何演练、资产、战果、证据行、未决问题、得分命中、POC 记录或报告。
- `getScoreBoard()` 只回答机评；操作员的人评不通过这个命名空间暴露，只留在台账导出的报告里。
- 连接属于存储服务，因此另一个 CLH 进程打开同一个 Harness home 时经自己的连接写入，并会在下一次调用被看到。
- `listEngagements()` 逐页读取台账直到凑够 `maxEngagements` 条摘要，因此大于存储页大小的台账要读好几次。
- `getReport()` 把文件的有界前缀整段读进内存；超过 `maxReportBytes` 的报告只回答截断后的文本，不做流式读取。
