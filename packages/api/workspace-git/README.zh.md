---
description: "通过 workspaceGit Remote 命名空间提供一个工作区目录的实时未提交 git 状态与逐文件 unified diff；配置、仓库要求与覆盖规则。"
kind: "package-reference"
---
# @cinlan/clh-api-workspace-git
[English](README.md) | 中文
## Summary
本插件回答"这个目录现在有哪些未提交变更"：即 Codex 与 orca 的工作树视图。每次调用都对已注册工作区的目录现场执行 `git status` 与 `git diff`，不缓存、不记录，Host 重启不丢任何东西，答案始终描述工作树的当前状态。Web 界面的"工作区变更"右侧栏 tab 渲染它。
## Table of Contents
- [何时使用](#何时使用)
- [实现要点](#实现要点)
- [Model Experience](#model-experience)
- [已知限制与延后事项](#已知限制与延后事项)
-----
<a id="何时使用"></a>
## 何时使用
Web 出厂 bundle 已挂载本插件。在任何具备 `subprocess` 能力且 Host 上有 git 可执行文件的组合中挂载：
```yaml
- name: '@cinlan/clh-api-workspace-git'
  config:
    maxEntries: 500
```
配置字段与默认值见英文版表格；AI 起草相关的 `commitDraft*` 字段同在其中，`commitDraftEnabled` 与 `commitDraftPrompt` 为 volatile 字段，提示词模板留空即关闭起草；`commitDraftModel` 写成 provider/model 指定起草模型，留空跟随当前会话。`gitExecutable`、`maxEntries`、`maxUntrackedBytes`、`timeoutMs` 为 volatile 字段：设置页「Git」分区可在服务运行期间修改，服务通过引用读取新值而不重启。`maxCommitMessageBytes` 限制提交信息字节数。跟踪上游的分支带 `upstream { name, ahead, behind }`。获取、拉取、推送在同一工作区同时只跑一个（否则报 `workspace-git/busy`），受 `networkTimeoutMs` 限制，并关闭 git 的交互式登录提示。对比 HEAD 时每个条目带 `staged`（暂存区相对 HEAD 的变更）与 `unstaged`（工作区相对暂存区的变更）；无提交的仓库与空树对比。空或超限的提交信息以 `workspace-git/invalid-commit-message` 失败，暂存区无变化时提交以 `workspace-git/nothing-staged` 失败。本插件需要 `subprocess` 与 `workspaceRegistry` 服务；命令以部署方清洗过的环境在仓库目录执行，不触碰仓库的 refs、index 与 objects。
| Remote 调用 | 返回 | 含义 |
|---|---|---|
| `status({ workspaceId })` | `WorkspaceGitSnapshot` | 按序返回每个未提交条目的状态、行数与重命名来源；无提交的仓库 `head` 为空 |
| `diff({ workspaceId, path })` | `WorkspaceGitFileDiff` |
| `log({ workspaceId })` | `WorkspaceGitLog` | 当前分支最近的提交，条数由 `historyLimit` 控制 |
| `turnPaths({ workspaceId, sessionId })` | `WorkspaceGitTurnPaths` | 活跃会话最近一轮在工作区内改动的路径；该轮不是本次运行期间完成的，返回空路径 |
| `stage({ workspaceId, paths })` | `WorkspaceGitSnapshot` | 把列出的路径的工作区变更移入暂存区（`git add -A`），路径按字面处理，未列出的路径以 `workspace-git/unknown-file` 失败 |
| `unstage({ workspaceId, paths })` | `WorkspaceGitSnapshot` | 把列出的路径的暂存区变更移回工作区且不改动工作区文件；暂存区无变化的路径以 `workspace-git/not-staged` 失败 |
| `discard({ workspaceId, paths })` | `WorkspaceGitSnapshot` | 把列出的已跟踪文件恢复为暂存区内容（已暂存的更改保留），并删除列出的未跟踪文件；只改动工作区 |
| `fetch({ workspaceId })` | `WorkspaceGitSyncOutcome` | `git fetch --prune`，不动工作区和暂存区 |
| `pull({ workspaceId })` | `WorkspaceGitSyncOutcome` | `git pull --ff-only`，分叉时报错而不合并 |
| `push({ workspaceId })` | `WorkspaceGitSyncOutcome` | `git push` 到上游，不强制 |
| `commit({ workspaceId, message })` | `WorkspaceGitCommit` | 用 `git commit --file=-` 提交已暂存的更改；钩子按配置执行，拒绝的钩子以 git 自身输出失败；不推送 | 单个条目对 HEAD 的 unified hunks；未跟踪文件整体作为新增提供；二进制与超限文件返回类型标记 |
| `stageHunks({ workspaceId, path, hunks })` | `WorkspaceGitSnapshot` | 用 `git apply --cached` 只暂存该已跟踪文件相对 HEAD 的改动中列出的块（从 0 开始的位置），可以逐块暂存；未跟踪或冲突的路径、或超出 diff 范围的位置报 `workspace-git/hunk-conflict` |
| `discardHunks({ workspaceId, path, hunks })` | `WorkspaceGitSnapshot` | 用 `git apply --reverse` 只在工作区还原列出的块；索引和该文件的其余块保持不变 |
| `draftCommit({ workspaceId, sessionId })` | `WorkspaceGitCommitDraft { message, childSessionId }` | 用该会话树下一个无工具的全新子 Agent 为已暂存改动起草提交信息；暂存补丁截到 `commitDraftMaxPatchBytes`，超过 `commitDraftTimeoutMs` 即停止。不提交任何内容。功能关闭或 `commitDraftPrompt` 为空时报 `workspace-git/commit-draft-unavailable`；子 Agent 中断或没有返回内容报 `workspace-git/commit-draft-failed` |
<a id="实现要点"></a>
## 实现要点
`src/parse.ts` 解析 `git status --porcelain=v1 -z` 与 `git diff --numstat -z`；重命名以一个 `old -> new` 字段到达并拆为 `path` 与 `oldPath`。未跟踪文件不进入 numstat，行数由在字节上限内读取文件本身得出。`diff` 先复核请求路径当前在列，再提供 `git diff HEAD --unified=3` 的 hunks；无文本 hunk 的已跟踪条目判为二进制。
<a id="model-experience"></a>
## Model Experience
无：本包只通过 `workspaceGit` Remote 命名空间响应浏览器调用，不涉及任何 prompt、消息、schema、流或工具结果。

#### KV Cache effect

无；本包从不组装或发送模型请求。
<a id="已知限制与延后事项"></a>
## 已知限制与延后事项
- 不监听工作树变化：tab 按需刷新，不响应 git 事件。
- 子模块以目录条目出现，无内部明细。
- 每次调用一个并发读；超大工作树的状态洪峰仅受条目上限与命令超时约束。
