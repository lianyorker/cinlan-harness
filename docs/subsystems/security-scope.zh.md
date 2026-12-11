# 安全研究授权范围

[English](security-scope.md) | 中文

一个 Host 服务回答安全研究工具调用是否被授权，一个会话入口在挂载它的 context 里执行这个答案。两者都不添加 prompt、工具 schema 或会话事件；被拒绝的调用就是一条普通的失败工具结果。

## 授权存储与决策

[`clh-cinlan-security-scope`](../../packages/cinlan/cinlan-security-scope/README.zh.md) 拥有 `ctx.securityScope`、`$CLH_HOME/security/grants` 下的授权存储，以及受守卫工具注册表。一条授权是一个文件 `<id>.json`，声明它的 `scope`、`targets` 与 `actions`，并可选地声明 `window` 以及透传给执行后端的 `backends`、`proxyEntries`、`egressPolicy` 与 `evidencePolicy`；`evaluate()` 每次调用都列目录、读取最新的 `maxGrants` 个文件并逐条校验，所以授权绝不会陈旧。在 `strict` 授权下，只有当某条授权在评估时刻有效——窗口包含该时刻，或根本没有声明窗口——其 actions 含该工具的动作、且某个 targets 条目覆盖该工具调用指明的目标时，调用才被放行。其余结果都带一个指出缺失条件的稳定错误码，每次决策在 Host 日志里记一行。`listGrants()`、`saveGrant(grant)` 与 `removeGrant(id)` 管理存储本身：保存按评估器自己的规则校验记录、原子写入并把目录读回，每次调用记一行 Host 日志；三个方法都不是模型工具。该服务自身不注册任何 `tools/pre-execute` 监听。

## 授权模式

`Config.authorization` 默认为 `open`，也可以设为 `strict`。在 `open` 下，只要受守卫调用指明了目标与动作类别，即使没有授权覆盖它也会被放行——存储为空、没有记录覆盖该调用、覆盖它的记录已过期，或存储无法读取——由内置的开放授权放行，结果为 `grantId: 'open'` 与 `scope: 'self-owned'`。覆盖该调用的授权仍以它自己的字段放行。每次放行都带 `open: true`，它告诉[执行后端](security-backend.zh.md)、它的[出口](security-egress.zh.md)与[工具链](security-toolkit.zh.md)闸门以及记账工具：没有授权记录约束这次调用。授权记录只是标注，随调用记录下来，不限制调用。在 `strict` 下，没有授权覆盖的调用被拒绝。`authorization` getter 把当前模式报告给 Host 插件或设置服务。两种模式下模型工具都不能写授权记录。

## 会话入口

[`clh-cinlan-security-scope/session`](../../packages/cinlan/cinlan-security-scope/README.zh.md#session-entry) 是函数插件，注入 `securityScope` 并在挂载它的 context 里注册一个 `tools/pre-execute` 监听。`tools/pre-execute` 的分发按 scope 过滤，所以挂在某个 Agent scope 里的监听只会收到该 Agent 的调用：没有挂载该入口的会话，所有工具照常运行。监听对未受守卫的调用委派，对服务拒绝的受守卫调用返回带面向模型理由的 deny，并在读存储之后重新检查调用方取消。没有任何出厂 profile 或 bundle 挂载它；由预设挂载。

决策、授权与注册表类型随服务方法一起记录在包 README 里。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
