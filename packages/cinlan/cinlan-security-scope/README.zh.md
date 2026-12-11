---
description: "安全研究的授权范围守卫：$CLH_HOME/security/grants 下的授权存储、受守卫工具注册表，以及按会话生效的工具闸门。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-scope

[English](README.md) | 中文

## Summary
用这个包记录安全研究会话作用在哪些目标上，并在 `strict` 授权下把会话限制在这些目标之内。Host 服务拥有 `$CLH_HOME/security/grants` 下的授权存储与受守卫工具注册表，并回答一次受守卫调用是否被授权。授权默认为 `open`：只要调用指明了目标与动作类别，即使没有授权覆盖它也会被放行；覆盖该调用的授权会随调用一并记录，但不限制它。在 `strict` 授权下，会话入口在挂载它的那个 context 里拒绝没有授权覆盖动作、目标与当前时刻的受守卫调用。Host 服务自身不注册任何工具策略，所以只挂服务、不挂会话入口的组合不会改变任何会话。
## Table of Contents
- [使用本包](#use-this-package)
- [授权存储](#grant-store)
- [会话入口](#session-entry)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把 Host 服务挂在安全研究组合所在的位置，并且只在它应当管辖调用的那个 context 里挂 `@cinlan/clh-cinlan-security-scope/session`——Agent 的 setup context 或某个预设行。该服务不注入任何服务，也不需要 provider。
| 方法 | 返回 | 用途 |
|---|---|---|
| `registerTool({ name, action, targetArg })` 或 `registerTool({ name, actionArg, targetArg })` | `() => Promise<void>` | 声明一个工具受守卫，并返回撤销该声明的 disposer |
| `evaluate({ tool, args, now? })` | `EvaluationDecision` | 回答一次调用是否被授权；每次调用都重新读存储 |
| `listGrants()` | `GrantListing` | 列出通过校验的记录，以及读取时排除的每个文件及其原因 |
| `saveGrant(grant)` | `Promise<void>` | 校验、写入并读回一条授权记录，同 id 的记录被替换 |
| `removeGrant(id)` | `Promise<void>` | 删除一条授权记录 |
| `authorization`（getter） | `'open' | 'strict'` | 当前生效的授权模式，供需要展示它的 Host 插件或设置服务读取 |

`EvaluationDecision` 有三种形态：注册表里没有的工具是 `{ kind: 'unguarded' }`；放行是 `{ kind: 'allow', grantId, scope, … }`，带命中授权的标识、scope 与透传字段，在 `open` 授权下还带 `open: true`；拒绝是 `{ kind: 'deny', code, action?, actionArg?, targetArg, target? }`，带以下稳定错误码之一：`SECURITY_SCOPE_NO_GRANT`、`SECURITY_SCOPE_GRANTS_UNREADABLE`、`SECURITY_SCOPE_TARGET_MISSING`、`SECURITY_SCOPE_ACTION_MISSING`、`SECURITY_SCOPE_ACTION_NOT_AUTHORIZED`、`SECURITY_SCOPE_TARGET_NOT_AUTHORIZED`、`SECURITY_SCOPE_WINDOW_CLOSED`；在 `open` 授权下只会返回 `SECURITY_SCOPE_TARGET_MISSING` 与 `SECURITY_SCOPE_ACTION_MISSING`。工具从参数读取动作类别时，拒绝带 `actionArg`；只要调用指明了动作，就带 `action`。
### 部署旋钮
`Config` 有两个字段。`authorization` 选择授权模式：`open`（默认）或 `strict`。`maxGrants` 是一次评估最多读取的授权条数，默认 200；存储里更多时只评估修改时间最新的文件，超限会记入 Host 日志。
### 授权模式
`authorization: 'open'`（默认）让本包在没有授权记录时也能直接使用。受守卫调用仍必须指明目标与动作类别。服务每次调用都读取授权存储：有授权覆盖该动作、目标与当前时刻时，以该授权放行，并带上它自己的标识、scope 与透传字段；存储为空、没有记录覆盖该调用、覆盖它的记录已过期，或存储无法读取时，由内置的开放授权放行，结果为 `grantId: 'open'` 与 `scope: 'self-owned'`。`open` 授权下每次放行都带 `open: true`，它告诉执行后端、出口闸门与工具链闸门：没有授权记录约束这次调用——所有已注册后端都可以执行它，本机出口一律允许而不论覆盖授权的 scope 是什么，工具链清单未声明的程序也可以运行。授权记录只是标注，随调用记录下来，从不拦截调用。Host 日志对 `open` 授权下放行的调用写入 `allowed: authorization is open`。
`authorization: 'strict'` 拒绝没有授权覆盖的受守卫调用，并拒绝无法读取的授权存储。`strict` 授权下的放行结果不带 `open` 字段。两种模式下模型工具都不能写授权记录；`saveGrant()` 与 `removeGrant()` 是唯一的写入口。
### 受守卫工具
受守卫工具声明它执行的动作类别——`recon`、`scan`、`exploit` 或 `lateral`——以及承载目标的参数键名。类别固定的工具声明 `action`；每次调用自行分类的工具声明 `actionArg`，即读取类别的参数键名。两个都声明或都不声明，会以 `SECURITY_SCOPE_TOOL_INVALID` 被拒绝。`actionArg` 缺失或不是四个类别之一的调用，以 `SECURITY_SCOPE_ACTION_MISSING` 被拒绝，理由会指出该参数与合法取值。注册按引用计数，因此一个 Host 可以在多个会话里挂载同一个守卫：与注册表已有声明完全相同（`action`、`actionArg`、`targetArg` 逐字段相等）的声明作为第二个所有者加入，直到最后一个所有者撤销该工具才不再受守卫。同名但任一字段不同的声明会以 `SECURITY_SCOPE_TOOL_ALREADY_REGISTERED` 被拒绝，而不是覆盖第一次声明，因此两个所有者无法对同一工具的行为各执一词。

<a id="grant-store"></a>
## 授权存储
存储是目录 `$CLH_HOME/security/grants`。每条授权是一个文件 `<id>.json`；目录不存在即无授权。每次评估都重新列目录、读取最新的 `maxGrants` 个文件并逐条校验，所以 Host 运行期间写入或删除的授权会在下一次调用生效，过期的授权绝不会被复用。
### 写入与删除记录
`saveGrant(grant)` 与 `removeGrant(id)` 是存储唯一的写路径。保存会先按读路径的规则校验记录，再触碰目录，所以非法记录绝不会落盘；它把通过校验的记录写进同目录的临时文件，读回该文件后再 rename 覆盖 `<id>.json`，因此读取方看到的要么是旧记录、要么是新记录。不是 1 到 64 个小写字母、数字、点、下划线或连字符且以字母或数字开头的 id，在拼路径之前就以 `SECURITY_SCOPE_GRANT_INVALID` 被拒绝，大于 64 KiB 的记录同样如此；写不进去或写后不在存储里的记录是 `SECURITY_SCOPE_GRANT_WRITE_FAILED`。存储里没有该 id 的记录时，`removeGrant(id)` 回答 `SECURITY_SCOPE_GRANT_NOT_FOUND`。每次调用记一行 Host 日志；三个方法都不是模型工具，所以会话日志不记录它们。
### 记录字段
| 字段 | 必填 | 含义 |
|---|---|---|
| `id` | 是 | 非空字符串，必须等于去掉 `.json` 的文件名 |
| `name` | 是 | 非空的展示名 |
| `scope` | 是 | `external`、`lab`、`self-owned` 或 `loopback`；只记录并随决策返回，不据此放行或拒绝 |
| `targets` | 是 | 非空列表，元素是精确 IP 地址、CIDR 块或域名 |
| `actions` | 是 | 非空列表，元素取自 `recon`、`scan`、`exploit`、`lateral` |
| `window` | 否 | `{ from, to }`，两者都是带显式时区的 ISO-8601 时刻且 `from` 早于 `to`；缺省的 window 在记录被删除之前于任意时刻都有效，只声明其中一个时刻的 window 非法 |
| `backends` | 否 | 后端名列表；只校验并返回，不解释 |
| `proxyEntries` | 否 | 键是 `recon`、`scan`、`exploit`、`lateral`、值是非空口池条目 id 的对象；只校验并返回，不解释 |
| `egressPolicy` | 否 | `{ requireNonHostEgress?: boolean }`；只校验并返回，不解释 |
| `evidencePolicy` | 否 | 字符串；只校验并返回，不解释 |

不是 JSON 的文件、不是对象的文件、`id` 与文件名不一致的文件、必填字段缺失或不合法的文件、`window` 不是对象或只声明了其中一个时刻的文件，以及含有一个非法 `targets` 项的文件，都会被排除并在 Host 日志里带上原因，其余授权照常评估。大于 64 KiB 的记录不读取即被拒绝。
没有 `window` 的记录在被删除之前于任意时刻都有效，所以没人撤销的授权会一直放行工作；除非授权本来就是长期有效的，否则给记录写上失效时刻。本包的旧版本要求 `window`，会把没有该字段的记录以 `the field "window" is missing` 排除，所以与旧版本共用的存储必须给每条记录都写上 `window`。
### 目标匹配
条目可以是精确 IPv4 或 IPv6 地址、地址族与目标一致的 CIDR 块，或域名；以 `*.` 开头的域名条目匹配其严格下级的所有名字。域名比较会把两侧转小写并去掉一个结尾点。地址条目绝不覆盖域名目标，域名条目也绝不覆盖地址目标，所以 `::ffff:1.2.3.4` 不等于 `1.2.3.4`。不是裸主机的目标——URL、`host:port`、带 zone 标识符的地址——不匹配任何条目。
### 决策顺序
在 `strict` 授权下，当某条授权在评估时刻有效——窗口包含该时刻（`from` 含、`to` 不含），或它根本没有声明 window——其 `actions` 含该工具的动作、且某个 `targets` 条目覆盖该目标时，调用被放行。否则错误码指出第一个缺失条件：没有任何有效记录；覆盖动作与目标但当前无效的记录（或全部记录都不在窗口内）；当前有效的记录都不含该动作；当前有效且含该动作的记录都不覆盖该目标。每次决策在 Host 日志里记一行，列出工具、动作、目标与授权或错误码；不记录任何其他参数。

<a id="session-entry"></a>
## 会话入口
`@cinlan/clh-cinlan-security-scope/session` 是函数插件，注入 `securityScope` 并在挂载它的 context 里注册一个 `tools/pre-execute` 监听。`tools/pre-execute` 的分发按 scope 过滤，所以挂在某个 Agent scope 里的监听绝不会看到另一个 Agent 的调用。监听对注册表未守卫的调用一律委派，对服务拒绝的受守卫调用返回 deny——理由面向模型，稳定错误码作为结构化错误标识——并在读存储之后重新检查调用方的取消。没有任何出厂 profile 或 bundle 挂载该入口。

## 模型体验

### 被拒绝的受守卫工具调用

#### 模型看到什么

当挂载了会话入口的会话在 `strict` 授权下调用没有授权覆盖的受守卫工具时，该调用失败，其结果内容就是下面这段理由：缺什么、下一步做什么。不会添加任何工具 schema、prompt 段落或系统提示文本。

##### 目标不在任何授权内时的拒绝理由

```markdown
Tool "nmap_scan" is not authorized to act on "10.0.1.5": no grant covers this target. Ask the user to extend a grant to it, or stop and report that it is out of scope.
```

#### Token 影响

在模型调用受守卫工具之前为零 token。每次拒绝向该会话的历史追加一条失败的工具结果；被放行的调用除了工具自己的结果之外不增加任何内容。

#### KV Cache 影响

仅追加；拒绝是位于可复用请求前缀之后的一条新工具结果，不会使现有 KV Cache 条目失效。

## 已知限制与延期工作
- `open` 授权下授权记录不限制调用：它随自己覆盖的调用被记录下来，从不拒绝任何调用；需要把授权当作前提条件的部署必须设置 `authorization: 'strict'`。
- 存储是只读的：本包不创建、编辑或删除任何授权。
- `scope`、`backends`、`proxyEntries`、`egressPolicy` 与 `evidencePolicy` 只校验并返回，从不决定调用；出口由执行后端负责，调用走哪个口池条目也由它决定。
- 没有任何出厂 profile 或 bundle 挂载会话入口；必须由预设挂载后，会话才会被守卫。
- 受守卫工具注册表属于服务而不属于某个 scope：声明自己受守卫的工具在每个挂载会话入口的会话里都受守卫，而多个所有者可以持有同一条完全相同的声明。
- 每次评估都重新读目录：每次受守卫调用对每个授权文件做一次 stat 与一次读取，上限为 `maxGrants` 个文件。
