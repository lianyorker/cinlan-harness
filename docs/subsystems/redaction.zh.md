# 出站请求脱敏

[English](redaction.md) | 中文

一个 Host 服务改写发往模型提供商的文本，并记录每次改写的请求。它不添加 prompt 分区、工具 schema 或工具。

## 服务与设置

[`clh-cinlan-redaction`](../../packages/cinlan/cinlan-redaction/README.zh.md) 拥有 `ctx.redaction`、`redaction` Remote 命名空间、规则引擎，以及 `$CLH_HOME/redaction` 下的文件。设置就是其 `Config` 的 volatile 字段：两个总开关、每个个人数据类别一个开关、关键字、自定义规则、放行列表，以及每个类别的动作。该服务在每次请求时读取当前生效的设置，所以修改对下一次请求生效。只有某个总开关打开，或者指明了关键字或自定义规则时，脱敏才起作用。

## 请求改写与回复还原

脱敏打开期间，该服务在 `llm/stream` 上注册一个监听器。对含有至少一个值的请求，监听器把请求记录写入会话日志，并把改写后的副本交给 `next(replacement)`：模型运行时在它为所收到的请求准备好的那次调用下发出这个副本，每个请求只解析一次精确模型。`llm/stream` 上的其他监听器和会话日志保持写入时的请求。所属类别的动作为 `block` 的值会拒绝该请求；动作 `warn` 按原样发出请求并记录该值。引擎无法使用的规则集、引擎运行失败，或记录无法写入会话日志，同样会拒绝该请求。

回复在流式输出时被还原：模型文本、推理或工具调用参数里的占位符重新变回原值。设置、试一试和请求记录通过 `redaction` Remote 命名空间读写。

设置与记录类型随服务方法一起记录在包 README 里。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
