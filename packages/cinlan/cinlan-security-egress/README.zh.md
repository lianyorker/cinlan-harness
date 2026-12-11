---
description: "安全研究的出口策略：ctx.securityEgress 背后的宿主直出与后端直出规则、按后端缓存的验证结果，以及 security_exec 工具在执行前咨询的闸门。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-egress

[English](README.md) | 中文

## Summary
用这个包阻止安全研究的流量从本机自己的网络连接离开。Host 服务持有一条不变式：只有当授权范围显式允许时，目标流量才可以从本机离开；只有当另一台主机上的后端自身的网络身份已被验证与本机不同，才可以使用该后端。在本机运行、流量却经动态转发隧道离开的命令，对隧道所到达的那台主机适用同一条规则；经某个后端口池条目离开的命令则在该条目上验证：它的地址必须既不同于本机、也不同于后端自身的直出地址，并且它解析的名字必须被证明是经该条目解析的。它自己不注册工具、不注册监听；它只在 `ctx.securityBackend` 上注册一个闸门，由 `security_exec` 工具体在真正执行前咨询。

## Table of Contents
- [Use this package](#use-this-package)
- [Verification](#verification)
- [Decisions](#decisions)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 Host 服务挂在安全研究组合所在的位置。它注入 `subprocess` 与 `securityBackend`；没有后端注册表的组合会加载失败。
| Method | Returns | Purpose |
|---|---|---|
| `verify(backendId, { force?, signal?, proxyEntryId? })` | `EgressVerification` | 读取本机与某个后端（或它的某个口池条目）各自离开的地址、比较它们，并缓存哈希后的结果 |
| `describe(backendId)` | `EgressVerification` | 回答缓存的记录；从未验证过的后端得到一条 `unknown` 记录 |
| `invalidate(backendId)` | `void` | 丢弃某个后端的记录以及它全部口池条目的记录，下一次裁决重新探测 |
| `authorize(request)` | `SecurityExecGateDecision` | `security_exec` 咨询的闸门：`allow`，或带 `SecurityEgressError` 的 `deny` |

每次拒绝都是一个 `SecurityEgressError`，带以下稳定码之一：`SECURITY_EGRESS_INVALID_CONFIG`、`SECURITY_EGRESS_HOST_DIRECT_DENIED`、`SECURITY_EGRESS_NEED_CONFIG`、`SECURITY_EGRESS_UNVERIFIED`、`SECURITY_EGRESS_MISMATCH`、`SECURITY_EGRESS_DNS_NOT_REMOTE`。
### Deployment knobs
| Field | Default | Meaning |
|---|---|---|
| `egressProbeUrls` | `[]` | 以「询问方离开的地址」作答的端点；为空表示没有后端可以被验证 |
| `probeCommand` | `{ program: 'node', args: ['-e', <fetch script>] }` | 读取一台机器出口地址的命令；端点作为最后一个参数追加 |
| `verifyTtlMs` | `300000` | 一次验证保持新鲜的时间 |
| `verifyTimeoutMs` | `15000` | 一次探测可用的时间 |
| `graceMs` | `2000` | 子进程提供方终止一次探测可用的时间 |
| `egressDnsProbe` | 无 | 解析一个名字的 `{ name, argv }`；`argv` 中的字面量 `{name}` 被替换为 `name`。没有它，任何口池条目都无法证明远端解析 |

<a id="verification"></a>
## Verification
后端就是本机时是 `host-direct`，从不探测：由授权范围管辖。其他后端是 `backend-direct`，一次验证读取两组地址——本机离开的地址（经子进程缝）与该后端离开的地址（经 `ctx.securityBackend.run()` 在它上面运行同一条探测命令）。两侧都必须对每个已配置端点恰好回答一个 IP 地址；任何一个端点不回答，整次读取就算读不到。地址只在持有时比较，从不保留：记录、日志行与拒绝文案里只有每个地址 SHA-256 摘要的前 12 位十六进制。
### Statuses
| Status | Meaning |
|---|---|
| `verified` | 后端的每个地址都不同于本机使用的任何地址 |
| `mismatch` | 后端至少有一个地址等于本机的某个地址 |
| `unknown` | 探测读不到，因此什么都没证明 |
| `need-config` | 没有配置端点，因此无法证明 |
| `not-applicable` | 后端就是本机 |

记录在 `verifyTtlMs` 内保持新鲜；此后的裁决重新验证，`invalidate()` 让下一次裁决重新验证。同一后端的并发裁决共用一次验证。
### Pool entries
点名 `proxyEntryId` 的验证描述的是该后端已声明口池中的那个条目，模式是 `backend-proxy`。它读取三组地址：本机的、后端自身的，以及该条目的——最后一组是在后端上带 `proxyEntryId` 运行同一条探测命令，由 `run()` 用口池的包裹程序裹起来。只有当条目的地址既不是本机使用的地址、也不是后端自身离开的地址时，条目才是 `verified`；与其中任一侧同地址是 `mismatch`，条目读不到是 `unknown`，没有配置端点是 `need-config`。

已验证的条目随后读取名字解析。`egressDnsProbe` 在后端上跑两次——经该条目一次、直出一次——并比较答案：经条目得到的答案与直出答案不同，或直出读不到而经条目有答案，是 `remote`；两侧答案相同是 `local`，因为那什么都没证明；经条目的读取读不到是 `unknown`；没有配置 `egressDnsProbe` 的部署报 `not-configured`。记录与进行中的验证按后端与条目分别保存，`invalidate(backendId)` 丢弃该后端的每个条目及其自身记录。

<a id="decisions"></a>
## Decisions
闸门在真正执行的那个操作里、`ctx.securityBackend.run()` 之前被询问。`host-direct` 后端只有在授权的 `scope` 是 `lab`、`self-owned` 或 `loopback` 时放行；其他范围一律以 `SECURITY_EGRESS_HOST_DIRECT_DENIED` 拒绝。`backend-direct` 后端必须是 `verified`：`mismatch`、`unknown`、`need-config` 对四个 action 类别一律拒绝，因为读不到的探测什么都没证明。宿主直出规则只在本包实现；`security_exec` 工具体里没有第二份。每次裁决写一行 Host 日志，记后端、action、target、grant、模式、状态与哈希。

带 `open: true` 的请求——在 `open` 授权下放行、没有授权记录约束的调用——在本机上一律允许，不论覆盖它的授权 scope 是什么。该标记只放宽本机直出这一条规则：另一台主机上的后端、隧道后端与口池条目仍然必须通过校验。

点名 `proxyEntryId` 的调用经该口池条目离开，而不是从本机自己的连接离开，所以授权范围不管辖它。该条目的记录必须是 `verified`，且 DNS 状态必须是 `remote`；`mismatch`、`unknown`、`need-config` 以上述稳定码拒绝，而已验证但 DNS 状态为 `local`、`unknown` 或 `not-configured` 的条目以 `SECURITY_EGRESS_DNS_NOT_REMOTE` 拒绝。

点名 `tunnelBackendId` 的调用在本机运行、却经隧道从那个后端离开，所以授权范围不管辖它：决定的是那个后端自身的验证。它的记录必须是 `verified`；`mismatch`、`unknown`、`need-config`，以及后端就是本机时的 `not-applicable` 记录，分别以 `SECURITY_EGRESS_MISMATCH`、`SECURITY_EGRESS_UNVERIFIED` 与 `SECURITY_EGRESS_NEED_CONFIG` 被拒。该裁决的模式是 `host-tunnel`；没有任何缓存记录带这个模式，因为一条记录描述的是一个后端。

## Model Experience

### A refused security_exec call

#### What the model sees

本包不新增工具、schema 或提示段。模型只在 `security_exec` 拒绝一次调用时看到它：拒绝文案就是那条失败工具结果的正文，说明缺什么、下一步做什么。

##### Refusal of a backend that leaves from an address this machine also uses

```markdown
Tool "security_exec" cannot run on backend "ops-vm" against "10.0.0.5": the backend leaves from an address this machine also uses, so the traffic may leave from the network connection of this machine. Do not retry; ask the user to check the network route of that backend.
```

##### Refusal of a tunnel whose backend leaves from an address this machine also uses

```markdown
Tool "security_exec" cannot tunnel through backend "ops-vm": the backend leaves from an address this machine also uses, so the traffic may leave from the network connection of this machine. Do not retry; ask the user to check the network route of that backend.
```

##### Refusal of a pool entry whose name resolution is not proved to be remote

```markdown
Tool "security_exec" cannot run on backend "ops-vm" through pool entry "resi-1" against "10.0.0.5": the name of the DNS probe resolved the same way with and without that entry, so nothing proves the target name is resolved through it. Do not retry; ask the user to configure the egress DNS probe and to check that the entry resolves names remotely.
```

##### Refusal of a local run whose grant scope does not permit this machine's egress

```markdown
Tool "security_exec" cannot run on backend "lab-local" against "10.0.0.5": that backend is this machine, so the traffic would leave from the network connection of this machine, which is allowed only when the authorization scope is lab, self-owned, or loopback, and grant "engagement-1" has scope "external". Specify a backend that runs on another host whose network identity has been verified, or ask the user for a grant whose scope permits it.
```

#### Token effect

模型调用 `security_exec` 之前零 token。每次拒绝给该会话的历史增加一条失败的工具结果。

#### KV Cache effect

只追加；拒绝是复用前缀之后的一条新工具结果，不使任何已有 KV-cache 条目失效。

## Known Limitations and Deferred Work
- 一次验证只证明后端探测的答案与本机不同，并不观察之后的命令实际走哪条路由；两次验证之间改路由的后端，要等 `verifyTtlMs` 到期或显式 `invalidate()` 才会被看到。
- 探测在每台机器上对每个端点各跑一条命令；后端上没有 Node 的部署必须把 `probeCommand` 配成那台主机上有的客户端。
- 口池条目靠它探测回答的地址与一次 DNS 读取来验证；没有任何东西观察之后的命令实际走哪条路由，因此忽略包裹程序的工具仍会从后端自身到达目标。
- DNS 读取只证明一个名字经该条目解析出的结果不同，因此 `egressDnsProbe` 解析的名字必须是有区分度的：只在代理侧可解析的名字，或两侧答案必然不同的名字。两侧解析结果相同的名字什么都证明不了，会以 `SECURITY_EGRESS_DNS_NOT_REMOTE` 被拒。这是有意的保守：读不到就 fail-closed，而不是接受一个分不清远端解析与本机解析的名字。
- `egressDnsProbe` 与口池的包裹程序必须在[工具箱](../cinlan-security-toolkit/README.zh.md)配置里声明；本包不自带任何工具名。
- env 代理不是口池条目：后端声明的包裹程序不得设置 env 代理，本包只验证包裹程序自身命令行所到达的东西。
- grant 与后端的阶段→条目映射在加载期检查复用；「本次演练已用过哪些条目」由后续里程碑记录，因此这里不会因为跨阶段复用条目而拒绝调用。
- 隧道裁决校验的是隧道到达的那台主机，而不是命令自身流量实际走的路由：没有任何东西观察工具是否把流量发进了隧道，这正是隧道路径只限侦察的原因。
- 比较的是地址而不是地理位置：与本机同地址的后端即使运维本意如此也会被拒。
- 拒绝不落盘；记录出口裁决属于后续里程碑。
