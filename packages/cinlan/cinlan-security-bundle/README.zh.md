---
description: "把安全研究的 Host 服务与浏览器面板挂进 Cordis profile 的组合包。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-bundle

[English](README.md) | 中文

## Summary
用这个包给 Cordis profile 加上 Security research 面板。组合包 patch 插入安全研究各服务的 Host 行——台账存储、台账、发现、演练台列表、授权范围、执行后端、出口策略与工具链——以及一行挂载 `@cinlan/clh-client-ui-security-range`，即注册侧栏入口与主面板的浏览器半侧。列出这个组合包的 profile 因此得到只读的台账面板。
## 环境模板
`presets/environments/` 放的是给刚挂上本组合包的机器直接复制的 patch 片段：一个本机执行主机、一个经 ssh 到达的主机、一条跳板链、一个代理池，每份都声明了工具链。它们是模板而不是默认值：`package.json` 的 `clh.bundle.patch` 一个都没有列，profile 只有在自己的 `cordis.patch.yml` 或 `--patch` overlay 里带上它们才会生效，并且要重启。`presets/environments/grants/` 放的是能通过授权存储校验的授权记录样例，`presets/environments/tool-catalog.md` 放的是常见工具的探测命令与版本命令。[从零开始指南](../../../docs/cookbook/security-research-first-run.zh.md) 逐步演示启用其中一份并跑完第一次演练。
## 开发备注
- 组合包自身不带代码：`cordis.patch.yml` 插入插件行，实现包与运行中的 clh 来自同一次安装。
## 模型体验

无，本组合包只插入插件行，不触碰任何提示词、消息、schema、流或工具结果。

#### KV Cache effect

无；本组合包从不组装或发送模型请求。
## 已知限制与延期工作
- 没有任何随包的 profile 模板列出本组合包；profile 只有在自己的组合包列表或 home 级 patch 里点名它，才会得到面板。
- 这些行是一个整体：浏览器行挂载的命名空间由演练台行应答，台账行注入存储，所以只挂其中一部分的 profile 会在加载时失败。
- 出厂 patch 插入的是十四行插件且配置为空，所以只挂本组合包、别的什么都没声明的 profile 没有执行主机、没有声明工具、也没有出口探针端点；`presets/environments/` 下的环境模板就是声明它们的可复制方式。
