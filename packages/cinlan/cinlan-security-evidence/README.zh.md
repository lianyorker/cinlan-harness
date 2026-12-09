---
description: "安全证据账本：本地台账里内容寻址的证据与未决问题、每次写入前的脱敏，以及会话入口的五个证据工具。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-evidence

[English](README.md) | 中文

## Summary
用这个包保存一场演练真正证明了什么。Host 服务拥有台账的证据行与未决问题，并在落库前对每个自由文本字段脱敏；会话入口向模型提供五个工具：受守卫的 `security_evidence_record` 与 `security_evidence_verify`，以及只写或只读本机台账的 `security_residual_record`、`security_residual_update` 与 `security_evidence_query`。
## Table of Contents
- [Use this package](#use-this-package)
- [Evidence](#evidence)
- [Residual unknowns](#residual-unknowns)
- [Redaction](#redaction)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 Host 服务与 `@cinlan/clh-cinlan-security-store`、`@cinlan/clh-cinlan-security-scope` 一起挂载，并且只在应当提供这些调用的上下文里挂载 `@cinlan/clh-cinlan-security-evidence/session` —— Agent 的 setup 上下文或某个预设行。该服务自身不注册工具，也不注册 `tools/pre-execute` 监听。
| 方法 | 返回 | 用途 |
|---|---|---|
| `recordEvidence({ engagementId, target, operation, parameters, result, confidence, source, …, grantId? })` | `EvidenceWriteResult` | 脱敏文本并记录一条证据，或返回台账已持有的那一行 |
| `verifyEvidence({ evidenceId, target, verdict, verifiedResult, grantId? })` | `EvidenceVerificationResult` | 把一条声称确认成 observed，或把一行标记为 contradicted，并写一行审计记录 |
| `recordResidualUnknown({ engagementId, question, domain, … })` | `ResidualUnknownWriteResult` | 记录一个未决问题，或返回台账已持有的那个问题 |
| `updateResidualUnknown({ unkId, status, recommendedProbe? })` | `ResidualUnknownRecord` | 把一个问题移到另一个状态 |
| `query({ engagementId, kind, status?, limit?, cursor? })` | `LedgerPage<EvidenceRecord> \| LedgerPage<ResidualUnknownRecord>` | 回答任一列表的一页有界结果 |

每个方法都在写入的那个操作里校验自己的参数：target 必须是裸主机，operation、parameters、result 不能为空，每个 supporting id 不能为空，问题与其 domain 不能为空。超过 `maxFieldBytes` 的字段或超过 `maxSupportingEvIds` 的 supporting 列表以 `SECURITY_EVIDENCE_TOO_LARGE` 拒绝。演练必须已经存在。
### Deployment knobs
`maxFieldBytes` 是单个文本字段的最大字节数，默认 65536。`maxSupportingEvIds` 是一条记录最多能列出的 supporting id 数量，默认 50。`redactPatterns` 是部署追加到内置规则之后的 `{ pattern, placeholder }` 规则列表；无法编译的正则或空占位符会让加载以 `SECURITY_EVIDENCE_REDACT_RULE_INVALID` 失败。

<a id="evidence"></a>
## Evidence
证据行是内容寻址的：它的 id 是 `ev_` 加上 operation、parameters、result、confidence、authority、limitations 与排序后的 supporting id 的规范化形式的 SHA-256 摘要，所以重复记录同一条证据会返回台账已持有的那一行而不新增任何东西。每次读取都会重算摘要；内容不再哈希到自身 id 的行不会被返回，而是报 `SECURITY_STORE_EVIDENCE_INTEGRITY`。id 不覆盖演练与 target；若要记录的内容已被另一个演练或另一个 target 以同一 id 持有，则以 `SECURITY_STORE_EVIDENCE_CONFLICT` 拒绝，因此 operation 或其 parameters 必须点名 target。

每次写入都成立两条不变量：`observed` 证据需要 verified result，来自 `subagent-report` 的证据永远不能是 `observed`。声称由 `security_evidence_verify` 以 verdict `confirm` 升级：声称行保留自己的内容与 id 并记下 verified result，verified result 哈希出的 observed 证据作为另一行加在它旁边并把声称行放进自己的 supporting id，同时写一行审计记录。verdict `contradict` 把该行标记为 `contradicted` 并写同样的审计记录。只有仍处于 active 的 `claimed` 或 `inferred` 行能被确认；`observed` 行、已被确认过的声称、以及已被推翻的行都会被拒绝。

<a id="residual-unknowns"></a>
## Residual unknowns
未决问题是演练还没有用证据回答的问题。它的 id 哈希空白归一化后的问题与其 domain，所以同一个问题无论空格怎么写都只有一行。六个状态是 `open`、`investigating`、`blocked`、`contradicted`、`resolved`、`withdrawn`；已经 `resolved` 或 `withdrawn` 的问题不能被重新打开，会以 `SECURITY_STORE_RESIDUAL_INVALID` 失败。

<a id="redaction"></a>
## Redaction
每个自由文本字段 —— operation、parameters、result、authority、limitations、verified result、question、domain、required authority 与 recommended probe —— 在落库前都经过同一个纯函数。地址变成 `{target_ip}`，域名 `{target_domain}`，端口 `{port}`，账号名 `{username}`，`user:password@host` 里的口令 `{password}`，bearer token `{token}`，API key `{api_key}`，口令哈希 `{hash}`。部署规则在内置规则之后运行。脱敏后仍像凭据的值 —— 私钥块、写成键值对的口令、token 规则没能替换的 bearer 或 basic 凭据、紧邻凭据词的长 hex 或 base64 串、JSON web token —— 会被整值扣下：该字段存为 `{redacted}`，Host 日志记下被扣下的是哪个字段。`target` 列保持明文，因为它是台账的主体。

台账文件 `$CLH_HOME/security/ledger.db` 禁止提交到仓库，也禁止放在同步盘上：它明文保存 target 名，而脱敏覆盖的是证据文本，不是文件的位置或它的备份。

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-evidence/session` 是函数插件，注入 `securityEvidence`、`securityScope` 与 `tools`。它先声明 `security_evidence_record` 与 `security_evidence_verify` 受守卫 —— target 参数 `target`，action 参数 `action` —— 再在挂载它的上下文里注册五个工具；缺少注入会让该入口保持未激活。受守卫的工具体在写入前自己调 `ctx.securityScope.evaluate()`，所以没有守卫监听的会话同样被闸门拦住，授权该次调用的 grant 随行落库。另外三个工具只写或只读本机台账、不触达目标，因此不受守卫。不挂载这个入口的会话完全没有证据工具。没有任何出厂 profile 或 bundle 挂载该入口；由预设挂载。
## Model Experience

### The evidence tools

#### What the model sees

会话入口的五个工具，以及它们的定义所声明的参数与结果字段。它们不在生成的[工具目录](../../../docs/tool-catalog.zh.md)里，因为没有出厂 profile 挂载该入口；由预设挂载。系统提示里不增加任何内容，不挂载该入口的会话看不到任何证据工具。

#### Token effect

模型调用工具之前是零 token。每次调用只把该次调用的结果加进会话历史：被记录证据的 id、target、confidence、source 与状态，或一次查询返回的那一页行。

#### KV Cache effect

只追加；入口挂载期间这些 schema 留在可复用的请求前缀里，每次结果都是它之后的新工具结果，因此不会让已有的 KV 缓存条目失效。

### Denied evidence recording

#### What the model sees

当会话调用 `security_evidence_record` 而没有 grant 授权该调用时，调用失败，其结果内容是守卫自己的理由，例如：

##### Denial reason for an unauthorized evidence recording

```markdown
Tool "security_evidence_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

每次被拒的调用产生一条失败的工具结果；会话里不增加别的东西。

#### KV Cache effect

只追加；拒绝是复用前缀之后的一条新工具结果，不会让已有的 KV 缓存条目失效。

### A withheld value

#### What the model sees

当一段被记录的文本在脱敏后仍像凭据时，台账在原位存 `{redacted}`，调用仍然成功；模型在读回该行时才知道那个值被扣下了。

#### Token effect

除该次调用自己的结果外没有别的。

#### KV Cache effect

只追加；结果之前的任何内容都不变。

## Known Limitations and Deferred Work
- 只有文本证据：截图与文件类证据不入库，这里也不做交付物的 `mat2` 或 `exiftool` 清洗。
- 脱敏器会替换每个作为词首出现的带点名字，所以不带路径写出的 `shell.jsp` 这类文件名会被存成 `{target_domain}`；路径段保留自己的扩展名。
- 只是提到凭据词的文本，例如 `password: unknown`，会被整值扣下；脱敏宁可丢掉一个值，也不存下凭据。
- 被确认的声称保持自己的 `claimed` 或 `inferred` 置信度：改写该行会改变它的内容哈希，所以 observed 证据是独立的一行，声称行带上 verified result。
- 浏览器面板还不读证据与未决问题；`securityRange` 命名空间已经列出它们，面板工作属于后面的里程碑。
