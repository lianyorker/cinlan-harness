# Git

[English](git.md) | 中文

> 状态（2026-12-07）：`clh-git` 与 `clh-git-local` 已删除——从未挂载，工作区 Git 由 `packages/api/workspace-git` 实现；当前文档见 [docs/subsystems/git.zh.md](../../subsystems/git.md)。下文保留为历史记录。

`clh-git` 包曾是只读 Git 能力缝。它是**服务定义**：抽象类 `GitRuntime` 提供 `ctx.git`，自身不含实现。Provider 提供仓库定位与编码界面所需的读路径；侧栏、AI Commit 之类的 Consumer 都通过同一契约读取，而不是各自 shell 出去。

## 契约

四条读路径覆盖整条缝。`resolveRepository` 把一个工作目录映射到包含它的仓库。`status` 返回结构化计数而非 porcelain 文本，因此没有 Consumer 需要重写解析器。`diff` 带调用方给的字节上限并回报是否截断。`log` 带条数上限。

这条缝刻意做窄。写操作、发布、worktree 隔离是另外的 Consumer 与 Provider，不会拓宽本契约。把 `git status --porcelain` 当 API 暴露是被明确否决的方案：那样每个 Consumer 都要自备解析器和自备 bug。

## Provider

`clh-git-local` 是本地检出 Provider。Provider 可替换：暴露同样读路径的远端或虚拟文件系统，无需 Consumer 知情即可接管。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
