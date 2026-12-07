# Git 与任务来源

[English](git.md) | 中文

两个 Host 服务支撑 Cinlan 的工作区变更页与任务来源页。两者都对模型不可见：只通过各自的 Remote 命名空间响应浏览器调用，不注册任何 prompt、工具或会话事件。

## 工作区 Git

[`clh-api-workspace-git`](../../packages/api/workspace-git/README.zh.md) 拥有 `ctx.workspaceGit`，即 `workspaceGit` Remote 命名空间的 Host 侧。每次调用都对已注册工作区的目录执行有界的 git 命令，调用之间不保留任何状态。读取包括未提交快照、单个文件相对 HEAD 或指定基线的统一 diff、分支的最近提交、仓库的分支，以及活跃会话最近完成一轮所改动的文件。写入包括暂存、取消暂存、放弃、按块暂存或还原、提交，以及获取、拉取、推送；任何操作都不强制，失败由 git 自己的输出说明。Web 客户端的变更页由 [`clh-client-ui-tasks`](../../packages/cinlan/client-ui-tasks/README.md) 渲染。

线上类型随 Remote 调用一起记录在包 README 里：快照及其条目、单文件 diff 及其块、每种写入的请求与结果、日志与分支列表。

## 任务来源

[`clh-cinlan-tasks`](../../packages/cinlan/cinlan-tasks/README.md) 拥有 `ctx.cinlanTasks`，即 `cinlanTasks` Remote 命名空间的 Host 侧。它通过 `gh` CLI 读取 GitHub，通过 REST API 读取 GitLab 与 Gitee：每个已注册工作区探测到的仓库、限定仓库查询下的有界议题分页、分配给当前登录账号的开放议题、GitLab 合并请求、单个议题的详情与时间线，以及仓库可选的指派人与标签。编辑、评论、创建议题和字段赋值走各平台自己的通道。哪个会话在继续某个议题是 Host 的持久状态，存放在该服务自己的存储域里；任务面板读取这些关联，续开已关联的会话，或新开一个并建立关联。

线上类型随 Remote 调用一起记录在包 README 里：任务来源及其状态、议题、议题分页、合并请求、详情与动态，以及议题与会话的关联。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
