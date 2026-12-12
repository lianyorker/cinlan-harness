---
description: "出站请求脱敏：把发给模型提供商的文本里的密钥与个人信息换成占位符，把模型回复里的占位符换回原值，并把每次改写的请求记录在会话日志里。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-redaction

[English](README.md) | 中文

## Summary
用这个包让密钥和个人数据不出现在模型提供商收到的文本里。只要至少一个查找器被打开，Host 服务就把模型请求的系统提示、会话消息和工具定义里每个命中的值换成占位符，并在模型的回复文本、推理和工具调用参数里把原值换回来。会话日志、界面和本地文件始终保持写入时的原值。在有人在设置里打开某个查找器之前，脱敏是关闭的。
## Table of Contents
- [使用本包](#use-this-package)
- [请求改写](#request-rewriting)
- [记录与文件](#records-and-files)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
通过 `@cinlan/cinlan-redaction-bundle` 挂载该服务，出厂 web profile 模板已列出这个功能包；也可以在 profile 里加一行，命名为 `@cinlan/clh-cinlan-redaction`。该服务注入模型运行时，不需要 provider。没有 Settings 服务的组合同样会改写请求；它的读写设置表单的 `redaction` 方法返回 `redaction/service-unavailable`。
| 方法 | 返回 | 用途 |
|---|---|---|
| `describe()` | `Promise<RedactionDescribe>` | 读取当前设置、其修订号与指纹，脱敏是否已打开，占位符密钥是否已落盘，以及近七天的汇总 |
| `update(changes, revision)` | `Promise<RedactionUpdateResult>` | 在乐观并发下写入一组带新值的设置字段路径，并返回写入后当前生效的设置 |
| `preview(text)` | `RedactionPreview` | 用当前设置改写一段文本，返回改写后的文本和每个值的一条明细，不记录请求 |
| `listRequests(sessionId, limit?)` | `Promise<readonly RedactionRequestSummary[]>` | 列出一个会话的请求记录，最新的在前，不含命中明细；最多 500 条，省略 `limit` 时为 50 条 |
| `getRequest(sessionId, requestId)` | `Promise<RedactionRequestRecord>` | 读取一个会话的一条请求记录，含命中明细 |
一个 `RedactionSettingChange` 是 `{ path, value }`：`path` 指明一个设置字段，例如 `["secrets"]`、`["kinds", "EMAIL"]` 或 `["words", "0"]`，值为 `null` 时删除一个数组元素。`update()` 拒绝未知字段、不可用的规则，或已被另一次写入越过的修订号，并且不改动设置。
### 设置
设置就是 `Config` 的 volatile 字段；设置页把它们写进该插件的 profile 条目，每次请求都读取当时生效的值，所以修改对下一次请求生效，不需要重启。
| 字段 | 默认值 | 含义 |
|---|---|---|
| `secrets` | `false` | 密钥总开关：私钥、各类 API key、令牌、密码与助记词 |
| `personal` | `false` | 个人信息总开关 |
| `kinds` | `EMAIL`、`PHONE`、`ID_CARD`、`BANK_CARD` 开，其余类别关 | `personal` 之下的类别细项 |
| `words` | `[]` | 要脱敏的关键字 |
| `wordsAnyCase` | `false` | 匹配关键字时忽略大小写 |
| `wordsWhole` | `false` | 只把关键字当作整词匹配 |
| `rules` | `[]` | 自定义规则，每条为 `{ kind, prefix? , regex? }`：字面前缀后跟一串值，或一条正则表达式 |
| `allow` | `[]` | 始终原样放行的值：一个字面值，或写成 `/…/`、可带尾缀 `i` 的模式 |
| `actions` | `{}` | 按类别设置动作；这里没有列出的类别执行脱敏 |
`personal` 之下的个人数据类别有 `EMAIL`、`PHONE`、`ID_CARD`、`BANK_CARD`、`ssn`、`passport`、`iban`、`birthday`、`mac`、`serial`、`home`、`userhost`、`ip` 和 `bucket`。身份证、银行卡和国际银行账号的值带校验位。域名、主机名、用户名和公网地址这几类默认关闭，因为渗透测试的请求本来就要写出主机和路径。
### 动作
一个类别的动作是 `redact`（默认）、`warn` 或 `block`。`redact` 把值换成占位符。`warn` 按原样发出请求，并记录该值。`block` 拒绝该请求，并记录该值。
### 部署参数
`cacheEntries` 是内存中保留改写结果的文本数量，默认为 2048。`restoreCapacity` 是还原表在丢弃最久未使用的一半之前记住的值数量，默认为 200000。`retentionDays` 是按天汇总文件的保留天数，默认为 14，且不得少于设置页覆盖的 7 天。`excerptTotalChars` 是一次请求记录的摘录总长度上限（Unicode 码点），默认为 4000。

<a id="request-rewriting"></a>
## 请求改写
脱敏打开期间，该服务在 `llm/stream` 上注册一个监听器。对含有至少一个值的请求，监听器把请求记录写入会话日志，并把请求的改写副本交给 `next(replacement)`；模型运行时在它为所收到的请求准备好的那次调用下发出这个副本，所以路由、精确模型和重试策略在每个请求里只解析一次。`llm/stream` 上的其他监听器和会话日志看到的仍是写入时的请求。不含任何值的请求原样进入 `next()`。
占位符形如 `{{KIND_xxxxxxxx}}`，其中八个字符由存放在 Harness home 下的一把密钥推导得到，所以同一个值在多次请求和重启之后保持同一个占位符。改写的副本会改动系统提示、会话消息里的文本块和推理块、历史中工具调用的参数，以及工具定义和工具历史的描述。工具结果、工具名、参数 schema、图片和文件引用按原样发出。
模型的回复在流式输出时被还原：文本、推理或工具调用参数里的占位符重新变回原值，占位符被切到多个分片时也一样。还原表已不再记得其值的占位符按原样保留。
### 失败
失败即拒绝该请求；脱敏打开期间，请求绝不会按原样发出。
| 码 | 触发条件 |
|---|---|
| `REDACTION_RULE_INVALID` | 当前规则集不可用：某条自定义规则或放行模式无法编译，或某条规则既没有前缀也没有正则表达式 |
| `REDACTION_BLOCKED` | 请求中的某个值属于动作为 `block` 的类别 |
| `REDACTION_RECORD_FAILED` | 请求记录无法写入会话日志 |
| `REDACTION_FAILED` | 引擎因其他原因运行失败 |
拒绝会让这次模型调用失败，于是本轮以上表中的码结束，会话日志保持写入时的请求。

<a id="records-and-files"></a>
## 记录与文件
每个含有值的请求都在会话日志里留下一条 `plugin:cinlan-redaction/request` 记录，无论该请求被改写、在 `warn` 下原样发出，还是在 `block` 下被拒绝。记录不保存任何值的文本。
| 字段 | 含义 |
|---|---|
| `v` | 记录布局版本；读取方拒绝其他版本 |
| `id` | 该记录在其会话内的随机标识 |
| `time` | 请求的 ISO 8601 时间 |
| `turn`、`step` | 请求所在的轮次与步骤；会话日志在此前没有记录时为 `null` |
| `provider`、`model` | 请求的路由 |
| `purpose` | 辅助请求声明的用途；普通会话请求没有该字段 |
| `fingerprint` | 当前生效的规则集指纹 |
| `values` | 不同值的个数 |
| `replaced`、`warned`、`blocked` | 被替换、在 `warn` 下原样发出、在 `block` 下被拒绝的出现次数 |
| `tookMs` | 扫描与改写该请求所用的毫秒数 |
| `hits` | 每个不同的值在每个请求字段上的一条明细 |
| `excerpts` | 被改写的请求字段的摘录；早于摘录功能的记录没有这一项 |
`hits` 的一条明细包含 `kind`、`by`（`rule`、`word` 或 `custom`）、`placeholder`、`action`、`head`（值的首字符加 `*`，最多三个字符）、`len`（Unicode 码点长度）和 `path`（请求字段，例如 `messages[3].content[0].text`）、`count` 和 `context`（改写后字段里占位符第一次出现处前后各至多 24 个字符；早于摘录功能的记录没有这一项）。

`excerpts` 的一条摘录包含 `path` 和 `text`。文本从改写后的字段里围绕占位符截取，最多 600 个 Unicode 码点；`warn` 动作留在字段里的值显示为它的占位符，重复了值的片段的文字显示为替换字符。与记录的其余部分一样，它不保存任何值，也不保存值的任何片段。
在 `$CLH_HOME/redaction` 下，该服务保存三类文件，其中都不保存任何值。
| 文件 | 内容 |
|---|---|
| `placeholder-key` | 推导占位符所用的密钥 |
| `daily/<YYYY-MM-DD>.json` | 本地某一天的请求数、替换次数、提醒次数与拦截次数，按类别和按小时统计 |
| `rules/<fingerprint>.json` | 某个指纹所依据的设置，只保存一次，使旧记录能对照产生它的规则来读 |

<a id="model-experience"></a>
## 模型体验

### 改写后的请求

#### 模型看到什么

脱敏打开期间，请求文本里的每个值都以所属类别的占位符出现。前后的文字、工具名、参数 schema 和工具结果保持写入时的原样。占位符不携带值的任何部分，所以针对值本身的任务无法完成；把这样的值加进 `allow`。

##### 含有密钥、邮箱和手机号的请求

```markdown
Use the key {{API_KEY_mzthirdq}} for {{EMAIL_bvqsa2db}} and record the note {{PHONE_a4rcgmrq}} with ping.
```


#### Token 影响

每个被替换的值变成一个由 13 个字符加类别名长度组成的占位符。比占位符长的值使请求变短；较短的值（例如手机号）使请求变长。

#### KV Cache 影响

规则一旦改变，会话历史里的占位符或被替换的值的集合就会变化，所以该会话之后每个请求的 provider KV cache 只有到第一条被改动的消息之前可以复用。还原后的回复带着原值进入会话日志，下一次请求再把它们改写成同样的占位符。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 工具结果、文件内容、图片、工具名和工具参数 schema 按原样发出；工具返回的密钥会到达 provider。
- 改写后的副本只有模型运行时和适配器能看到。`llm/stream` 上排在脱敏监听器后面的监听器收到的是写入时的请求，这是该事件的 `next(replacement)` 形式所定义的。
- 会话日志保持每个值的原样；本包限制的是 provider 收到的内容，不加密也不删除本地数据。
- 规则改动会让该会话之后请求的 provider KV cache 失效。
- 还原表写满后会丢弃最久未使用的一半值；被遗忘的占位符按原样留在输出里。
- 规则集可能误报；域名、主机名、用户名和公网地址这几类默认关闭，`allow` 会放行指明的值。
- 本包不附带设置、试一试和记录的界面；`@cinlan/clh-client-ui-redaction` 挂载本包生成的 `./remote` 贡献并渲染它们。
- 组合的设置页以表单形式编辑 volatile 的 `Config` 字段；规则在某个请求或某次试一试使用它时、以及 `update()` 存储它时被校验。
