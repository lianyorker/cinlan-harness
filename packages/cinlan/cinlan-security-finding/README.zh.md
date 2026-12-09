---
description: "安全战果：本地台账里的战果记录，以及其会话入口的受守卫 security_finding_record 工具。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-finding

[English](README.md) | 中文

## Summary
用这个包记录一次安全研究演练发现了什么。Host 服务拥有台账里的战果记录；会话入口向模型提供 `security_finding_record`，一个受守卫的工具，把一条战果连同放行它的授权一起落库。战果通过台账查询读回，因此本包不提供自己的列表。
## Table of Contents
- [使用本包](#use-this-package)
- [战果工具](#finding-tool)
- [会话入口](#session-entry)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## 使用本包
把 Host 服务与 `@cinlan/clh-cinlan-security-store`、`@cinlan/clh-cinlan-security-scope` 并列挂载，并且只在它应当提供调用的那个 context 里挂 `@cinlan/clh-cinlan-security-finding/session`——Agent 的 setup context 或某个预设行。该服务自身不注册任何工具，也不注册任何 `tools/pre-execute` 监听。
| 方法 | 返回 | 用途 |
|---|---|---|
| `recordFinding({ engagementId, target, title, severity, action, status?, evidenceRefs?, notes?, grantId? })` | `FindingRecord` | 向台账新增一条战果 |

`recordFinding` 在执行写入的那个操作里校验自己的参数：目标必须是裸主机，标题不能为空，严重度必须是 `info`、`low`、`medium`、`high` 或 `critical`，每个证据 id 都不能为空。演练必须已经存在。

<a id="finding-tool"></a>
## 战果工具
`security_finding_record` 受守卫：目标参数 `target`，动作参数 `action`。它的工具体在写入之前自己询问 `ctx.securityScope.evaluate()`，因此没有挂守卫监听的会话同样被闸门拦下，放行这次调用的授权会随战果一起落库。`evidenceRefs` 持有不透明的证据 id；台账原样存储、不解释它们。每次调用都新增一条战果：不与早先的记录合并，去重属于后续里程碑。每次写入在 Host 日志里记一行，列出工具、演练、目标、动作类别、严重度与授权。

<a id="session-entry"></a>
## 会话入口
`@cinlan/clh-cinlan-security-finding/session` 是函数插件，注入 `securityFinding`、`securityScope` 与 `tools`。它先声明 `security_finding_record` 受守卫，再在挂载它的 context 里注册该工具；缺少注入会让该入口保持未激活。没有挂载该入口的会话没有任何战果工具。没有任何出厂 profile 或 bundle 挂载该入口；由预设挂载。
<a id="model-experience"></a>
## 模型体验

### 战果工具

#### 模型看到什么

会话入口的 `security_finding_record` 工具，以及它的定义所声明的参数与结果字段。它不在生成的[工具目录](../../../docs/tool-catalog.zh.md)里，因为没有任何出厂 profile 挂载该入口；由预设挂载。不向系统提示添加任何内容，没有挂载该入口的会话看不到任何战果工具。

#### Token 影响

在模型调用该工具之前为零 token。每次调用向该会话的历史追加它自己的结果：记录下的战果的 id、目标、标题、严重度与证据 id。

#### KV Cache 影响

仅追加；只要入口保持挂载，schema 就留在可复用的请求前缀里，每个结果都是其后的一条新工具结果，因此不会使现有 KV Cache 条目失效。

### 被拒绝的战果记录

#### 模型看到什么

当会话调用 `security_finding_record` 而没有授权放行时，该调用失败，其结果内容就是守卫自己的理由，例如：

##### 未获授权的战果记录的拒绝理由

```markdown
Tool "security_finding_record" is not authorized to act on "10.0.0.5": no authorization grant is available. Ask the user to add a grant that covers this target, or stop and report that the target is not authorized.
```

#### Token 影响

每次被拒绝的调用产生一条失败的工具结果；不向会话添加其他内容。

#### KV Cache 影响

仅追加；拒绝是位于可复用前缀之后的一条新工具结果，不会使现有 KV Cache 条目失效。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作
- 战果从不去重或合并：同一问题的两次记录保持两行，直到去重里程碑拥有这个决定。
- `evidenceRefs` 持有不透明的 id；本包不解析、不校验、也不存储它们指向的证据。
- 战果通过台账包的 `security_ledger_query` 读取，因此没有挂载那个会话入口的组合可以记录战果，但无法从模型侧列出它们。
