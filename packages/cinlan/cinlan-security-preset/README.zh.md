---
description: "安全研究预设的工具子集守卫：把工具移出目录的 deny 列表，以及拒绝白名单之外每次调用的 fail-closed 守卫，作用于由预设组合出的每个 Agent。"
kind: "package-reference"
---
# @cinlan/clh-cinlan-security-preset

[English](README.md) | 中文

## Summary
用这个包把安全研究 Agent 限制在它那个角色可以调用的工具之内。作为 Agent Preset 的一行挂载时，它在预设的 scope 里装两层：一层 deny 列表，把点名的工具移出工具目录与系统提示；一层守卫，在执行点拒绝白名单之外的每次调用。守卫在所有 `tools/pre-execute` 监听器之后求值，后面的监听器翻不了案；在 Agent 自己 scope 里注册的工具同样会被拒。
## Table of Contents
- [Use this package](#use-this-package)
- [The two layers](#the-two-layers)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
-----

<a id="use-this-package"></a>
## Use this package
把 `@cinlan/clh-cinlan-security-preset` 挂在它应当治理的那些 Agent 所属的预设里，且只挂在那里。它是注入 `tools` 的函数插件；每次注册都随预设行一起释放。

```yaml
- id: security-preset-guard
  name: '@cinlan/clh-cinlan-security-preset'
  config:
    allowedTools:
      - security_exec
      - read
    denyTools:
      - bash
      - write
```

| Field | Default | Meaning |
|---|---|---|
| `denyTools` | 安全研究角色不得调用的全部随附工具名 | 从该预设每个 Agent 的目录里移除的名字 |
| `allowedTools` | 安全工具、只读研究工具与编排工具 | 守卫唯一放行的名字；空数组等于全拒 |
| `allowPresent` | `false` | `present` 是否进入白名单 |

两个列表在行加载时校验：空名字、重复名字，以及任一列表里的保留 PTC 程序入口，都会让挂载失败。两个列表都命中的名字以 deny 为准；`allowPresent` 关闭而 `allowedTools` 写了 `present`，挂载失败。导出的 `DEFAULT_DENY_TOOLS` 与 `DEFAULT_ALLOWED_TOOLS` 是解析后的默认值，测试可以拿预设文件与它们对照。

<a id="the-two-layers"></a>
## The two layers
deny 列表喂给 `ctx.tools.restrict({ deny })`。限制遮蔽的是继承来的工具，而预设自己的行对由它组合出的 Agent 来说同样是继承来的，所以被 deny 的名字会离开它们每一个的工具目录与系统提示——无论这个名字来自 Host 平面还是来自预设自己。

白名单喂给 `ctx.tools.guard()`。守卫在所有 `tools/pre-execute` 监听器之后、工具体之前求值，而且它没有"放行"这个结果，所以监听器无法把拒绝变回许可。它同时覆盖限制遮蔽不到的注册：Agent 自己的 setup context 用被 deny 或未列出的名字注册的工具，仍然留在目录里，并在调用时失败。

两层都活在它们注册的那个 scope 里。父 Agent 的注册到不了子 Agent，所以每个角色预设都自带这一行；不挂预设的会话不受影响。

## Model Experience

### Denied tool call

#### What the model sees

角色不得进行的调用在工具体运行前失败，结果内容就是下面这段理由。被 deny 的名字其 schema 不在目录里，未列出的名字其 schema 在目录里，所以模型会看到未列出的名字，并从这条结果里得知它不可用。

##### Denial reason for a tool outside the role's allowlist

```markdown
Tool "bash" is not available to this security-research role. This role may call only: read, security_exec. Run a command against an authorized target with security_exec; for anything else, report the limitation instead of retrying.
```

#### Token effect

在模型调用被守卫拒绝的工具之前是零 token。每次拒绝给该会话历史加一条失败的工具结果；被 deny 的工具移出目录，也让它们每个请求里的 schema 消失。

#### KV Cache effect

预设的行不变时前缀稳定：由预设组合出的 Agent 的目录与系统提示跨请求保持一致。拒绝追加在可复用前缀之后，不使任何已缓存条目失效。

## Known Limitations and Deferred Work
- **预设不是安全沙箱** —— 组合预设的 registry 自己就这么写明，这一行也不例外：它收窄的是模型能调用什么，不是进程里的代码能触达什么。安全研究会话的执行边界仍然是 `security_exec` 及其授权、出口与工具链闸门。
- **`run_code` 无法被 restrict** —— `ctx.tools.restrict()` 拒绝保留的 PTC 程序入口，所以 deny 列表不写它，由守卫通过白名单拒绝它。预设不得挂 PTC root，否则程序入口会带着 root 绑定的每个工具到达模型。
- **`present` 默认拒绝** —— 它能把任意已存在文件声明为交付物，会把本机私密文件写进会话日志。`allowPresent: true` 才放行；报告路径仍是面板渲染的工具结果。
- **父级的限制传不到子级** —— 子 Agent 挂的是自己的预设，所以每个角色预设都自带七个 `/session` 入口和这一行。
- **并发闸门不在这里** —— subagent registry 是 Host 服务，三个活跃子 agent 的上限落在 `@cinlan/cinlan-security-bundle` 对 `subagent` 行的覆盖里；叠了这个 bundle 的 profile，其每棵 subagent 树都跑在这个上限下。
- **第三方工具名仍留在目录里** —— deny 列表装的是随附组合注册的名字。可选 bundle 或部署插件用别的名字注册的工具保留 schema，在守卫处失败，而不是离开目录。
- **没有 Agent 的调用不受守卫** —— 守卫沿 Agent 的 scope 链读取，所以 Agent 之外独立的 `ctx.tools.execute()` 不受影响。每次模型调用都跑在 Agent 里。
