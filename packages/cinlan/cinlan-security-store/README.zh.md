---
description: "安全台账存储：$CLH_HOME/security/ledger.db 下保存演练、资产、战果、证据与未决问题的 SQLite 数据库。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-store

[English](README.md) | 中文

## Summary
用这个包给所有安全研究包一个保存演练、资产、战果、证据与未决问题的地方。该服务拥有 `$CLH_HOME/security/ledger.db` 下的 SQLite 数据库、它的 schema 与迁移、有界列表，以及对第一个里程碑所写演练文件的一次性导入；没有别的包读写这个数据库。
## Table of Contents
- [使用本包](#use-this-package)
- [台账数据库](#ledger-database)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把本包挂在安全研究组合所在的位置；它不注入任何服务，也不需要 provider，读写台账的包注入 `securityStore`。
| 方法 | 返回 | 用途 |
|---|---|---|
| `createEngagement({ id, name, status, scope?, createdAt })` | `EngagementRecord` | 创建一个演练；重复 id 被拒绝 |
| `getEngagement(id)` | `EngagementRecord \| undefined` | 读取一个演练 |
| `listEngagements({ limit?, cursor? })` | `LedgerPage<EngagementRecord>` | 按创建时间从新到旧列出演练 |
| `recordAsset({ engagementId, target, kind, ports?, …, seenAt })` | `AssetRecord` | 创建或更新某个演练、目标与类别对应的资产 |
| `listAssets(engagementId, { limit?, cursor? })` | `LedgerPage<AssetRecord>` | 按目标与类别列出某个演练的资产 |
| `recordFinding({ engagementId, target, title, severity, action, …, createdAt })` | `FindingRecord` | 新增一条战果 |
| `listFindings(engagementId, { limit?, cursor? })` | `LedgerPage<FindingRecord>` | 按创建时间从新到旧列出某个演练的战果 |
| `recordEvidence({ engagementId, target, operation, parameters, result, confidence, source, …, createdAt })` | `EvidenceWriteResult` | 新增一行内容寻址的证据，或返回台账已持有的那一行 |
| `getEvidence(id)` | `EvidenceRecord \| undefined` | 在证明该行仍哈希到自身 id 之后读取一条证据 |
| `listEvidence(engagementId, { status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord>` | 按创建时间从新到旧列出某个演练的证据 |
| `verifyEvidence({ evidenceId, target, verdict, verifiedResult, at })` | `EvidenceVerificationResult` | 把声称确认成 observed 或把一行标记为 contradicted，并写一行审计记录 |
| `recordResidualUnknown({ engagementId, question, domain, …, createdAt })` | `ResidualUnknownWriteResult` | 新增一个未决问题，或返回台账已持有的那个问题 |
| `updateResidualUnknown({ unkId, status, recommendedProbe?, updatedAt })` | `ResidualUnknownRecord` | 把一个未决问题移到另一个状态 |
| `listResidualUnknowns(engagementId, { status?, limit?, cursor? })` | `LedgerPage<ResidualUnknownRecord>` | 按创建时间从新到旧列出某个演练的未决问题 |

每次写入与每次按演练范围的读取都要求该演练已存在；未知 id 以 `SECURITY_STORE_ENGAGEMENT_UNKNOWN` 失败且不写入任何内容。列表返回 `{ items, nextCursor? }`：只有还有更多行时才带 `nextCursor`；不可读、属于别的列表或指向末尾之后的游标以 `SECURITY_STORE_CURSOR_INVALID` 失败。游标的类型是 `LedgerCursor`，一个没有任何消费方读其内部的 branded 字符串，调用方把自己传回的文本打上 brand。重复记录同一资产会保留 `firstSeen`、更新 `lastSeen`、合并 `ports`，并且只替换本次调用携带的可选字段。
### 部署旋钮
`busyTimeoutMs` 是 SQLite 等待另一个进程持有的锁的时长，超时即打开失败，默认 5000。`maxPageSize` 是一次列表页最多返回的条数，无论调用方要求多少，默认 200。

<a id="ledger-database"></a>
## 台账数据库
数据库是文件 `$CLH_HOME/security/ledger.db`，它的 WAL 文件在其旁边。它持有六张表——`engagement`、`asset`、`finding`、`evidence`、`evidence_verification` 与 `residual_unknown`——并打上单调的 `SCHEMA_VERSION` 与 `application_id`。证据行是内容寻址的：它的 id 是 `ev_` 加上 operation、parameters、result、confidence、authority、limitations 与排序后的 supporting id 的规范化形式的 SHA-256 摘要；每次读取都会重算该摘要，内容不再哈希到自身 id 的行不会被返回，而是以 `SECURITY_STORE_EVIDENCE_INTEGRITY` 失败。`observed` 证据需要 verified result，`subagent-report` 永远不能是 `observed`，每个 supporting id 必须指向同一演练的证据；违反时以 `SECURITY_STORE_EVIDENCE_INVALID` 失败且不写入任何内容。该文件明文保存 target 名，因此禁止提交到仓库，也禁止放在同步盘上。空文件会变成当前版本的数据库，旧版本按有序步骤逐级升级，而属于别的应用的数据库、比本构建更新的版本、没有对应升级步骤的版本，或缺少表结构的数据库都会被拒绝并保持原样。某一行或某个 JSON 列没有持有其表声明的值时，读取以 `SECURITY_STORE_CORRUPT` 失败，而不是返回错误的记录。无法提交或无法回滚的事务会在该连接上锁存 `SECURITY_STORE_UNKNOWN_OUTCOME`，因此之后的语句不会在未知状态之上继续写入。

第一次访问会打开数据库，此后连接属于服务实例：Host 运行期间写入的记录会在下一次调用出现，挂载该服务的 fiber 卸载时关闭连接。

每次打开时，服务都会导入 `$CLH_HOME/security/engagements/<id>/engagement.json`，即第一个里程碑写下的布局。每条记录都经过校验；缺少该文件的目录、不是 JSON 的文件、顶层值不是对象的文件，以及 `id`、`name`、`status`、`createdAt` 缺失、为空或不是 ISO-8601 时刻的记录，都会被排除并在 Host 日志里带上原因记录。表里已存在的 id 绝不会被覆盖，因此导入是幂等的，表始终是权威。

<a id="model-experience"></a>
## 模型体验

None, as this package owns a database that other packages read and write and touches no prompt, message, schema, stream, or tool result.

#### KV Cache 影响

None; the package never assembles or sends provider requests.

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 连接属于服务实例，而不是每次调用都打开：另一个 CLH 进程打开同一个 Harness home 时经自己的连接写入，它持有锁超过 `busyTimeoutMs` 会让本进程的打开以 `SECURITY_STORE_LOCKED` 失败。
- 得分不存在这里；得分引擎属于后续里程碑。
- 演练的 `status` 与 `scope` 原样存储；取值词表属于写入它们的台账工具。
