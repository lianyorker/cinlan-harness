---
description: "安全 POC 知识库：绑定指纹的可复用 POC 记录、覆盖账本、playbook 语料与 nuclei 模板的三层只读检索，以及带证据闸门的回填。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-poc-kb

[English](README.md) | 中文

## Summary
用这个包复用已经奏效的东西。Host 服务拥有某个 engagement 存下的 POC 记录，把它们与部署的 playbook 文件、本机的 nuclei 模板一起检索，并记录每条记录实际表现如何。三层都是只读的，且永远不会执行任何模板；会话入口给模型提供受守卫的 `security_poc_record` 与 `security_poc_backfill`，以及只读本机的 `security_poc_search`。
## Table of Contents
- [Use this package](#use-this-package)
- [The three layers](#the-three-layers)
- [The fingerprint binding](#the-fingerprint-binding)
- [Redaction before the write](#redaction-before-the-write)
- [The backfill](#the-backfill)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 Host 服务与 `@cinlan/clh-cinlan-security-store`、`@cinlan/clh-cinlan-security-scope` 一起挂载，并且只在应当提供这些调用的上下文里挂载 `@cinlan/clh-cinlan-security-poc-kb/session`——Agent 的 setup 上下文或某个 preset 行。该服务自己不注册任何工具，也不注册 `tools/pre-execute` 监听。
| Method | Returns | Purpose |
|---|---|---|
| `recordPoc({ target, engagementId?, title, body, kind, fingerprint, tags?, source?, grantId? })` | `PocRecord` | 存下一条记录并为全文检索建立索引 |
| `search({ fingerprint?, query?, kind?, limit? })` | `PocSearchResult` | 三层检索：命中、读不到的层、被上限截断的层 |
| `backfill({ pocId, engagementId, target, outcome, evIds, notes?, grantId? })` | `PocUseResult` | 追加一行使用记录并移动该记录的计数 |
| `invalidateCorpus()` | `void` | 丢弃缓存的语料索引，使下一次检索重新读文件 |

每个方法都在写入的那个操作里校验自己的参数：`target` 必须是裸主机，`title`、`body` 与 `fingerprint` 不能为空，kind 必须是账本存的那几种，检索的 `limit` 不能超过 `maxResults`。随后账本会拒绝超过它自己 `maxBodyBytes` 的正文、写了它没有的 engagement 的记录，以及所引证据里没有同一 engagement 的 `observed` 且 active 行的使用。
### Deployment knobs
`playbookPaths` 列出要索引的 playbook 文件或目录，`nucleiTemplatesPath` 是 nuclei 模板目录或文件；每个路径都必须是绝对路径，语料为空或未配置只会让该层报告自己被跳过，而不是报错。`maxPlaybookFiles` 是一次扫描最多读的文件数、也是最多进入的目录数，默认 2000；`maxCorpusFileBytes` 是从单个文件最多读的字节数，默认 1048576；扫描撞到任一上限都会在 `truncated` 里说明。`maxResults` 是一次检索最多返回的命中数、也是每层最多贡献的命中数，默认 50；`corpusTtlMs` 是语料索引被复用的毫秒数，默认 600000。`fts5` 默认是 `probe`；设为 `unavailable` 会以 `SECURITY_POC_FTS_UNAVAILABLE` 让加载失败，这正是用来在驱动确实带 FTS5 的运行时上证明拒绝路径的方式。

<a id="the-three-layers"></a>
## The three layers
一次检索按固定顺序读各层，并按该顺序列出命中：知识库的指纹命中、知识库的全文命中、然后是 playbook 语料、最后是 nuclei 索引。一条记录只列一次，按它最强的那种命中方式列出。完全没有索引的层会在 `skipped` 里写明原因；读到了但被上限截断、或并非所有文件都读得到的层，会在 `truncated` 里写明。两者都不会阻断其它层。
### The library
知识库就是账本的 `poc` 表及其 FTS5 索引。带指纹的调用精确列出绑定它的记录；带查询的调用把查询送进覆盖 title、body 与 tags 的 FTS5，每个词按前缀匹配；两者都不带的调用列出最近更新的记录。每条知识库命中都带 `reliability`：这条记录成功过多少次、失败过多少次、最近一次使用是什么时候——账本怎么计数就怎么给。
### The playbook corpus
playbook 语料索引 `playbookPaths` 下的 `.md`、`.yml` 与 `.yaml` 文件：文件的标题（第一个 Markdown 标题、第一个顶层 `name`，或文件自己的名字）与正文。命中会给出文件路径、标题，以及第一处匹配周围的片段。扫描只以只读方式打开文件，不跟随任何符号链接，证明它进入的每个目录都解析在被指向的根目录之内，并在自己的上限处停下，因此它既不能写语料，也不能离开语料。
### The nuclei index
nuclei 索引读 `nucleiTemplatesPath` 下的 `.yaml` 文件，并保留四个头部字段：`id`、`info.name`、`info.severity` 与 `info.tags`。命中会给出模板的 id、名称、严重级、标签与路径。头部既没有 id 也没有名称的文件会被排除在索引之外，因为没有 id 的模板无法被报告。这个读取器只解析文本；这里不求值任何模板，也从不执行任何模板。

<a id="the-fingerprint-binding"></a>
## The fingerprint binding
指纹是一条记录所绑定的键：这条记录针对的产品、版本或 banner。它是非空且长度有界的文本，按精确匹配，它正是让知识库命中可信的东西——绑定到眼前目标指纹的记录，是针对那个目标写下的记录，而不是仅仅与它共有一个词的记录。语料层没有绑定，因此指纹在那里按文本匹配。

<a id="redaction-before-the-write"></a>
## Redaction before the write
记录的每个自由文本字段都在写入的那个操作里被脱敏，走的是证据账本公开的脱敏器（`@cinlan/clh-cinlan-security-evidence/redact`）：标题、正文、每个标签，以及 source。主机、端口、账号名、令牌与哈希会变成作战纪律固定的占位符——`{target_ip}`、`{target_domain}`、`{port}`、`{username}`、`{password}`、`{token}`、`{api_key}` 与 `{hash}`——脱敏后仍然像凭据的值会整值存成 `{redacted}` 并记日志。`redactPatterns` 追加部署自己的规则；内置规则永远运行，且不能被关掉。

指纹是唯一按原样存储的字段，因为检索按它精确匹配。脱敏后仍然像凭据的指纹会被拒绝，而不是被存下。

因此存下的记录带的是占位符，不是真实值。使用记录时，把 `{target_ip}`、`{target_domain}`、`{port}`、`{username}`、`{password}` 与 `{token}` 换回目标的真实值，并且不要指望存下的文本还带着它们。

<a id="the-backfill"></a>
## The backfill
一次回填记录某条记录在某个 engagement 里的一次使用：一行只追加的 `poc_use`，以及该记录的计数。证据规则就是评分账本自己的规则：每个 `evIds` 条目都必须是该使用所属 engagement 的证据行，其中至少一条必须是 `observed` 且仍然 active，因此没有证据的使用永远不会被存下。`worked` 的使用让成功计数加一，`failed` 的使用让失败计数加一，`partial` 的使用两者都不动；每次使用都会移动最近使用时间。计数如实暴露，任何记录都不会被自动禁用或降权：失败三次的记录仍然会带着它的计数被返回，由模型自己权衡。

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-poc-kb/session` 是一个函数插件，注入 `securityPocKb`、`securityScope` 与 `tools`。它声明 `security_poc_record` 与 `security_poc_backfill` 受守卫——目标参数 `target`，动作参数 `action`——然后在挂载它的上下文里注册这三个工具；缺少注入会让这个入口保持不激活。受守卫的工具体在写入前自己再调 `ctx.securityScope.evaluate()`，因此没有守卫监听的会话同样被闸门挡住，授权该次回填的 grant 会随使用记录一起存下。`security_poc_search` 只读本机、不触达目标，因此不受守卫。没有挂载这个入口的会话完全没有 POC 工具。没有任何出厂 profile 或 bundle 挂载这个入口；preset 才会挂。
## Model Experience

### The POC tools

#### What the model sees

会话入口的三个工具，以及它们的定义所声明的参数与结果字段。它们不在生成的[工具目录](../../../docs/tool-catalog.zh.md)里，因为没有任何出厂 profile 挂载这个入口；preset 才会挂。系统提示里不增加任何内容，没有挂载该入口的会话看不到任何 POC 工具。

#### Token effect

在模型调用工具之前是零 token。每次调用都会把结果加进该会话的历史：存下的记录的 id、kind、标题与指纹；检索的命中及其层、出处与可靠性；或者记录下的使用及其移动的计数。

#### KV Cache effect

只追加；只要入口保持挂载，schema 就留在可复用的请求前缀里，每个结果都是其后的新工具结果，因此不会让已有的 KV 缓存条目失效。

### Denied POC recording

#### What the model sees

当某个会话调用 `security_poc_record` 或 `security_poc_backfill` 而没有 grant 授权该调用时，调用失败，其结果内容就是守卫自己的理由，例如：

##### Denial reason for an unauthorized POC recording

```markdown
Tool "security_poc_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

每次被拒绝的调用产生一个失败的工具结果；会话里不会加别的内容。

#### KV Cache effect

只追加；拒绝是可复用前缀之后的新工具结果，不会让已有的 KV 缓存条目失效。

### A refusal the evidence gate makes

#### What the model sees

当一次回填引用的证据未经验证、已被推翻，或属于另一个 engagement 时，调用会失败，并给出写明该改什么的消息，例如：

##### Refusal of a use without observed evidence

```markdown
A POC use needs at least one "observed" evidence that is still active; the evidence you cited is unverified or was contradicted. Check the result yourself, verify the claim with security_evidence_verify, and cite the observed evidence the verification added.
```

#### Token effect

每次被拒绝的调用产生一个失败的工具结果。

#### KV Cache effect

只追加；结果之前的内容都不变。

## Known Limitations and Deferred Work
- 三层都是只读的。本包不 spawn 任何进程，也不执行任何模板、脚本或命令；`security_exec` 仍是唯一的执行入口，检索报告的 nuclei 模板只是本包读到的文本，从不是它发出的请求。
- 语料目录只读且不会被离开：扫描不跟随任何符号链接，证明它进入的每个目录都解析在被指向的根目录之内，并限制它读的文件数、目录数与字节数。需要用到配置目录之外文件的语料，必须把那个目录本身配置进来。
- 知识库检索依赖 FTS5。SQLite 无法创建 FTS5 表的运行时会以 `SECURITY_POC_FTS_UNAVAILABLE` 让加载失败；没有更慢的退化方案，因为子串检索回答的是与索引不同的问题。
- 回填只移动计数，别的什么都不做：没有任何记录会因为失败次数被禁用、降权或隐藏，因此一直失败的记录仍会带着计数被返回。
- 语料层把查询与指纹当作文本词来匹配；它们没有指纹绑定，也没有超出扫描文件顺序的相关性排序。
- nuclei 读取器只保留四个头部字段，不是通用 YAML 解析器；头部读不出来的模板会被排除在索引之外，而不是被猜出来，因此头部写法不在读取器识别范围内的模板会被漏收。漏收损失的是召回，不是安全，因为这里从不执行任何模板。
- 脱敏器会改写但没有判定为 withheld 的指纹会按原样存下，因此指纹里不能带主机、账号或凭据；只有脱敏后仍然像凭据的指纹才会被拒绝。
- 记录没有 grant 列，也没有 target 列：授权该次存储调用的 grant 会被记进日志，而记录所针对的主机只用于授权该调用，不被存储。
- 浏览器面板还不读 POC 知识库；`securityRange` 命名空间会列出这些记录，面板工作属于后续里程碑。
