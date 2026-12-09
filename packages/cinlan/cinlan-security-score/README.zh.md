---
description: "安全机评得分：作为数据的 25 个得分点、去重与封顶引擎、凭 observed 证据记录的得分命中、得分面板，以及操作者的人评分。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-score

[English](README.md) | 中文

## Summary
用这个包给一场演练真正拿到了什么计分。Host 服务拥有得分点、凭 observed 证据记录得分命中、算出决定哪些命中计分的面板，并把操作者的人评分与它分开保存；会话入口向模型提供两个工具：受守卫的 `security_score_record`，以及只读本机台账的 `security_score_board`。
## Table of Contents
- [Use this package](#use-this-package)
- [Score points](#score-points)
- [The engine](#the-engine)
- [Evidence and the acceptance wording](#evidence-and-the-acceptance-wording)
- [The board](#the-board)
- [The human score](#the-human-score)
- [Session entry](#session-entry)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 Host 服务与 `@cinlan/clh-cinlan-security-store`、`@cinlan/clh-cinlan-security-scope` 一起挂载，并且只在应当提供这些调用的上下文里挂载 `@cinlan/clh-cinlan-security-score/session` —— Agent 的 setup 上下文或某个预设行。该服务自身不注册工具，也不注册 `tools/pre-execute` 监听。
| 方法 | 返回 | 用途 |
|---|---|---|
| `listScorePoints()` | `readonly ScoreRule[]` | 本部署实际生效的得分点：台账的行叠加 `scorePoints` |
| `saveScorePoint({ ruleCode, name?, tiers?, cap?, dedupScope?, confirm?, enabled? })` | `ScoreRule` | 保存一条定义；省略的字段保留已存的值 |
| `recordScoreHit({ engagementId, ruleCode, points, quantity?, target, evIds, notes?, proof?, replay?, script?, …, grantId? })` | `ScoreHitRecord` | 在规则、档位、验收口径与证据检查之后记录一条命中 |
| `board(engagementId)` | `ScoreBoard` | 机评得分：每条命中及其判定、各类汇总、上限用量、去重桶，以及留给人的项 |
| `recordHumanScore(engagementId, { r, s, e, p, o, opsecDeductions, notes? })` | `HumanScoreView` | 记录操作者的评分及其等级 |
| `getHumanScore(engagementId)` | `HumanScoreView \| undefined` | 读取操作者的评分 |

每个方法都在写入的那个操作里校验自己的参数。得分点必须存在且启用，points 必须是它的档位之一，`quantity` 必须是正整数，`target` 必须是裸主机，命中必须回答该得分点要求的验收口径。随后台账会拒绝那些引用证据里没有同演练的 `observed` 且 active 行的命中。演练必须已经存在。
### Deployment knobs
`maxBoardHits` 是一块面板最多能覆盖的命中数，默认 5000；`maxBoardBytes` 是一块面板 JSON 的最大字节数，默认 4194304；更大的演练以 `SECURITY_SCORE_BOARD_TOO_LARGE` 失败，而不是被截断。`scorePoints` 是一组覆盖、停用或新增出厂得分点的条目；命名了没有任何得分点持有的 code 的条目必须声明 `name`、`tiers`、`cap` 与 `dedupScope`。`humanWeights` 列出五个阶段及各自最多能拿到的分，`opsecDeductions` 列出人评分要扣的违规项。被规则拒绝的配置会让加载以 `SECURITY_SCORE_CONFIG_INVALID` 失败。

<a id="score-points"></a>
## Score points
25 个出厂得分点是数据：18 条获取权限、4 条突破网络边界，以及 3 条与所依附权限分开计分的加成。每行带着它的 rule code、名称、界面分组、命中可记录的档位分值、上限、去重口径与验收口径。这些得分点在某个服务实例第一次被调用时播种进台账的 `score_point` 表；台账已持有的行永远不会被覆盖，所以部署改过的定义能在之后的每次播种里保留下来。`scorePoints` 里的条目在每次读取时再叠加一次，因此它优先于已存的行。

命中记录它实际达到的档位。规则表给一个得分点列出多个档位时，全部接受。`ai-agent` 在规则表里是 100–500 的区间，默认 100，没有档位列表，所以它的档位列表持有该区间里的每个整数。

得分点只能通过 `Config` 与 `saveScorePoint()` 编辑。没有模型工具：能改自己评分规则的模型就能给自己加分。
### A rule code no point carries
命中只能记在台账持有且部署启用的得分点上；否则以 `SECURITY_SCORE_RULE_UNKNOWN` 或 `SECURITY_SCORE_RULE_DISABLED` 失败。台账里已经存在、但 rule code 没有任何得分点持有的行 —— 旧台账的行，或部署删掉的得分点 —— 仍由面板按 legacy 规则判定：没有上限，去重口径取参考台账给该 code 的那一个，即 `web-account-user`、`web-account-admin`、`db-access` 为 `service`，其余 code 为 `none`。这样的命中同时按 G8 列给人。

<a id="the-engine"></a>
## The engine
引擎是一个纯模块，面板工具、报告与 Remote 命名空间都从它读总分。它分两个阶段判定一条命中。

1. **去重。** 永远不计分的命中先被搁置：被撤销的命中、自建命中、停用得分点的命中都不进任何桶，也不占任何上限。其余命中按（得分点, 口径键）各进一个桶竞争。桶里胜出的是有效分值最高的命中，同分取 id 小的；其余标 `capped-dedup` 并点名胜出者。
2. **封顶。** 仍然开放的命中按得分点分组，按分值从高到低累计，同分 id 小的在前。会让该组超过上限的命中标 `capped-cap`；上限为零或更小的得分点不设上限。

口径键取决于得分点的去重口径。`service` 用服务键：声明了 `serviceKey` 就用它，否则用 target，写成 `t<host[:port]>`；带协议而没写端口的取该协议的默认端口，所以 `http://h/x` 与 `http://h:80/y` 是同一个服务，而裸主机不补端口，因为编造 80 或 443 会把两个不同的服务并成一个；既没有 target 也没有服务的命中退回它的资产，写成 `a<asset>:<port>`，连资产也没有就没有键。`system` 把系统名（没有就用资产自己的名字）与服务键组合起来，所以同一服务上的同一系统只留最高权限。`target` 让整场演练在每个得分点上只留一条命中。`none` 累加每一条命中。

防御性的取舍沿用参考实现自己的：无法与另一条命中区分开的命中不参与去重。没有服务键的 `service` 命中，以及三个标识都拿不到的 `system` 命中，各自单独计分，因为把两条无法证明是同一成果的命中并在一起会静默吃掉真实成果。

命中的有效分值是它的档位分值按单位计一次（G4），再乘倍率。G5 让 `dataScale` 为 `large` 的命中翻倍 —— 重要数据超过 1 亿条或 10TB，或它是知识库。G6 让经 IPv6 取得的命中乘三，无论命中自己声明还是它的主机是 IPv6 字面量。上限仍然约束乘完的结果，所以倍率永远不会抬高上限。
### G2 and G8
G2 —— 数据成果按重要程度另行计分 —— 与 G8 —— 没有任何得分点覆盖的成果的兜底条款 —— 没有自动计分。G2 既没有命中能携带的字段，表里也没有对应得分点，所以报告只声明它并留给人。G8 按 rule code 没有得分点的命中逐条上报，同时机评保留 legacy 总分。

<a id="evidence-and-the-acceptance-wording"></a>
## Evidence and the acceptance wording
「没有证据=0」是写入时的检查，而不是约定：每个 `evIds` 条目必须是命中自己演练的证据行，其中至少一条必须是 `observed` 且仍 active。引用的证据被推翻的命中会在下次计算面板时被撤销，并保持撤销。

每个得分点还带着它的验收口径：`need` 是怎样才算拿到，`proof` 是证明它的材料，`replay` 是复现它的入口，`script` 是验收人可以直接照做的动作。命中在 `notes` 里回答 `need`，在 `proof` 里回答 `proof`，在 `replay` 里回答 `replay`，在 `script` 里回答 `script`；得分点留空的字段不会被要求。没回答的字段以 `SECURITY_SCORE_CONFIRM_MISSING` 失败，并点名该字段以及它随哪个参数传入。

<a id="the-board"></a>
## The board
`board(engagementId)` 返回总分、每条命中及其判定 —— `counted`、`capped-dedup`、`capped-cap`、`revoked`、`self-created` 或 `rule-disabled` —— 按得分点与按界面分组的汇总、每个有上限的分组的用量、多条命中竞争过的桶、仍处于 `claimed` 或 `inferred` 的 active 证据行数，以及人还要决定的事项。面板永远不含人评分。

<a id="the-human-score"></a>
## The human score
人评分是操作者对一次任务质量的判断：五个阶段分 —— 侦察 20、扫描 25、利用 30、后渗透与交付 15、运营完备 10 —— 减去 OPSEC 扣分，不设下限，所以总分可以为负。总分低于 60 不合格，60 到 79 可用，80 及以上达标。它存在自己的表里，只能通过 `recordHumanScore()` 写入，且永远不与机评分相加：两条轨回答的是不同的问题，两者冲突时以机评的去重与封顶结果为准。

<a id="session-entry"></a>
## Session entry
`@cinlan/clh-cinlan-security-score/session` 是一个函数插件，注入 `securityScore`、`securityScope` 与 `tools`。它先把 `security_score_record` 声明为受守卫 —— target 参数 `target`，action 参数 `action` —— 然后在挂载它的上下文里注册这两个工具；缺少注入会让该入口保持不激活。受守卫的工具体在写入前自己再问一次 `ctx.securityScope.evaluate()`，所以没有守卫监听的会话同样被门控，授权该次调用的 grant 会随命中一起落库。`security_score_board` 只读本机台账、不接触任何 target，因此不受守卫。不挂载这个入口的会话根本没有任何得分工具。没有任何出厂 profile 或 bundle 挂载该入口；预设会挂载。
## Model Experience

### The score tools

#### What the model sees

会话入口的两个工具，以及它们的定义声明的参数与结果字段。`security_score_record` 在描述里列出 25 个 rule code 及其档位、上限与去重口径，所以模型不必另有一个列表工具就能选规则。它们不在生成的 [工具目录](../../../docs/tool-catalog.zh.md) 里，因为没有出厂 profile 挂载该入口；预设会挂载。系统提示里不增加任何内容，不挂载该入口的会话看不到任何得分工具。

#### Token effect

模型调用工具之前是零 token。每次调用只把这次的结果加进该会话的历史：记录下来的命中的 id、规则、档位、数量与 target，或带着每条命中及其判定的面板。

#### KV Cache effect

只追加；入口保持挂载期间 schema 一直留在可复用的请求前缀里，之后每个结果都是新的工具结果，所以不会让已有的 KV 缓存条目失效。

### Denied score recording

#### What the model sees

当会话调用 `security_score_record` 而没有任何 grant 授权这次调用时，调用失败，结果内容是守卫自己的理由，例如：

##### Denial reason for an unauthorized score recording

```markdown
Tool "security_score_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token effect

每次被拒的调用产生一条失败的工具结果；会话里不增加别的东西。

#### KV Cache effect

只追加；拒绝是复用前缀之后的一条新工具结果，不会让已有的 KV 缓存条目失效。

### A refusal the scoring rules make

#### What the model sees

当命中点了台账没有的规则、给了不是该得分点档位的分值、漏了验收口径的某个字段，或证据里没有 observed 行时，调用失败，消息点名要改什么，例如：

##### Refusal of a tier that is not in the point

```markdown
Tool "security_score_record" cannot record the hit: "25" is not a tier of score point "server-host"; its tiers are 10, 50. Call it again with the tier this result actually reached.
```

#### Token effect

每次被拒的调用产生一条失败的工具结果。

#### KV Cache effect

只追加；结果之前的内容不变。

## Known Limitations and Deferred Work
- G2 数据成果与 G8 兜底条款不自动计分；面板按 rule code 没有得分点的命中逐条列出 G8 项，G2 只在报告里声明。
- 人评分没有模型入口：只有 `recordHumanScore()` 能写，也没有任何工具能读。
- 得分点没有模型入口：部署通过 `scorePoints` 或 `saveScorePoint()` 编辑它们。
- 验收口径的 `need` 答案随 `notes` 传入，因为命中记录没有为它准备自己的列；所以一条命中总是要写 `notes`。
- `ai-agent` 在规则表里是 100–500 的区间；它的档位列表持有该区间里的每个整数，所以命中记录研判得出的那个分值。
- 桶内同分取 id 小的，而台账的命中 id 是随机 UUID，所以同一毫秒记录的两条同分命中由 id 而不是记录先后决定。
- 记录工具不会告诉模型某个得分点已达上限；面板会。
- 浏览器面板还不读得分；`securityRange` 命名空间列出命中与面板，面板工作属于之后的里程碑。
