# 安全研究出口策略

[English](security-egress.md) | 中文

一个 Host 服务阻止去往安全研究目标的流量从本机自己的网络连接离开。它不新增工具、schema、提示段或会话事件；被拒绝的调用只是一条普通的失败工具结果。

## Verification

[`clh-cinlan-security-egress`](../../packages/cinlan/cinlan-security-egress/README.zh.md) 拥有 `ctx.securityEgress`。后端就是本机时是 `host-direct`，从不探测。其他后端是 `backend-direct`：一次验证经子进程缝读取本机离开的地址，并在该后端上运行同一条探测命令读取它离开的地址，在持有时比较两者，只保留每个地址 SHA-256 摘要的前 12 位十六进制。两侧都必须回答每个已配置端点；任何一个端点不回答，整次读取就是 `unknown`。记录是 `verified`、`mismatch`、`unknown`、`need-config` 或 `not-applicable`，在 `verifyTtlMs` 内保持新鲜，此后在到期后或 `invalidate()` 之后重新验证。

点名某个后端口池条目的验证是 `backend-proxy`：它读取本机的地址、后端自身的地址与该条目的地址——最后一组经口池的包裹程序读取——只有当条目地址与前两组都不同时才是 `verified`。已验证的条目随后读取名字解析：配置的 DNS 探针经该条目与直出各跑一次，只有与直出答案不同、或直出读不到而经条目有答案，才算 `remote`。因此它解析的名字必须有区分度——只在代理侧可解析，或两侧答案必然不同——因为两侧结果相同的名字会被拒绝而不是被信任。记录与进行中的验证按后端与条目分别保存。

## Decisions

该服务在 `ctx.securityBackend` 上注册一个闸门，由 `security_exec` 工具体在真正执行前咨询。`host-direct` 后端只有在授权 scope 是 `lab`、`self-owned` 或 `loopback` 时放行；这条规则只在本包实现。`backend-direct` 后端必须是 `verified`：`mismatch`、`unknown` 与 `need-config` 对四个 action 类别一律拒绝，因为读不到的探测什么都没证明。点名 `proxyEntryId` 的调用经该口池条目离开，所以授权 scope 不管辖它：该条目必须是 `verified` 且 DNS 状态必须是 `remote`，其余状态一律拒绝——已验证但名字解析未被证明为远端的条目以 `SECURITY_EGRESS_DNS_NOT_REMOTE` 拒绝。点名 `tunnelBackendId` 的调用在本机运行、经隧道从那个后端离开，所以授权 scope 不管辖它：那个后端自己的记录必须是 `verified`，其余状态同样一律拒绝。带 `open: true` 的请求在本机上一律允许，不论覆盖它的授权 scope 是什么；该标记只放宽这一条规则，另一台主机上的后端、隧道后端与口池条目仍然必须通过校验。每次裁决是一行 Host 日志，记后端、action、target、grant、模式、状态与哈希——从不记地址。

验证、模式与状态类型随服务方法一起记录在包 README 里。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
