# Git 侧栏与任务来源 — 设计方案

> 状态：已确认方向，待实施（用户已拍板：模型 C + 切片顺序 + worktree 不做地基）
> 日期：2026-12-04
> 本文档是后续实施的唯一事实源。会话中断后从这里续。

## 1. 背景与结论速览

**用户目标**：Git 侧栏（本地 git 操作 + AI commit）+ 任务来源（issue → 开会话 → 会话里直接干活）。

**已确认的架构决策**：

| 决策点 | 结论 |
|---|---|
| git 与任务来源分合 | **分开做、顺序执行**，但 UI 表面汇流，设计统一在本文档 |
| worktree 定位 | **不做地基**。混合模型：会话默认原地干活，worktree 是可选加强件（切片 5，可缓） |
| issue→会话模型 | **模型 C**：默认新会话 + issue 上持久化"关联会话"记录，点 issue 可续旧会话或开新会话 |
| 实施顺序 | 本地 git 能力先行（切片 1-2），issue 流程后置（切片 3-4） |

## 2. 现状盘点（2026-12-04 核实）

### 2.1 上游 v2 已有

| 资产 | 位置 | 状态 |
|---|---|---|
| `ui-deliverables`（变更审查卡片：逐文件 diff 对比、delivery cards） | `packages/client/ui-deliverables` | **已挂载 web-app**，只读审查视图，无 git 操作能力 |
| 实验性 forge/worktree 体系 | `packages/experimental/`：`forge`、`forge-bundle`、`forge-github`（37KB graphql）、`forge-gitlab`、`forge-session`（20KB）、`worktree`（32KB）、`tool-worktree`、`sandbox-policy-git`、`client-ui-forge` | **全部未挂载**，上游自己也没写完 |
| UI 槽位系统 `ui-slots` | `packages/client/ui-slots` | 核心扩展缝：声明合并 `SlotMap`，SlotKind（single/list/keyed/chain/hoc）× SlotScope（root/session-maybe/session） |
| 会话-cwd 绑定 | `packages/session/working-directory`：session header.cwd + `workspace-root/change` 事件可切换 | 已投入使用 |

**上游 worktree 模型**（重要）：不是 Orca 的"会话=worktree"，而是"会话原地开始，可创建/进入 worktree"——`forge-bundle` 描述原文 "change request panel and worktree **option** for Sessions"。我们采纳同一心智。

**`forge-session` 的真实语义**：观察会话内执行的 gh/glab 命令，把 PR **被动绑回**会话（BindingOrigin: created/referenced/discovered/tracked）。它是"会话→PR"反向绑定，**不是**"issue→开会话"的正向机制，但 `tracked` 绑定词汇可借为模型 C 的持久化概念。

### 2.2 Cinlan 自有资产

| 资产 | 位置 | 状态 |
|---|---|---|
| `cinlan-git` 服务缝 | `packages/cinlan/cinlan-git`（80 行类型，`GitRuntime` 抽象：resolveRepository/status/diff/log，结构化计数，有界请求） | 代码落地，**从未挂载** |
| `cinlan-git-local` 实现 | `packages/cinlan/cinlan-git-local`（15KB，subprocess 调 git，含 smoke 脚本） | 同上，**从未通电** |

### 2.3 v1 遗产（回迁参照，`apps/cinlan-harness-v1/packages/`）

| 包 | 干什么 | 规模 |
|---|---|---|
| `git/sidebar-git` | 会话级 git 操作服务（sidebar HTTP+Remote 双客户端） | 主文件 39KB |
| `git/git-ai-author` | AI commit 草稿生成（subagent 缝） | — |
| `git/git-settings` | git/source control 共享偏好 | — |
| `git/tool-git` | **模型可用**的只读 git 工具（status/diff/log） | — |
| `client/ui-sidebar-git`、`client/ui-git-settings` | 侧栏 UI + 设置页 | — |

### 2.4 死因记录（免疫清单，实施时逐条对照）

| 尸体 | 死因 | 免疫措施 |
|---|---|---|
| cinlan-git 回迁 | 没有消费者就没有价值闭环，纯体力活干一半失去动力 | 每切片必须端到端可用 |
| `git-source-control` 第三方插件死条目 | 非自研不可控 | 核心链路只用自有包 |
| 上游 forge 实验体系 | 上游自己未挂完，半成品当底座=流沙盖楼 | 只借鉴设计，自己掌控挂载节奏 |
| （通用） | 范围蔓延：git+任务来源+worktree 一起上必死 | 严格按切片，不跳步 |

## 3. UI 方案

### 3.1 扩展缝选型（已核实的真实机制，2026-12-04 二轮核实）

| 机制 | 证据 | 用途 |
|---|---|---|
| `sidebar.panellist` keyed 槽 | `ui-sidebar/src/client/contract/slots.ts`：shell 拥有列几何/品牌行/新建会话/全局面板行；面板以 keyed 注册进 panellist | 左侧栏新面板（Git、任务） |
| 面板固定与排序 | `ui-sidebar/src/client/panel-pins.ts`：**`plugins` 是 FIXED_PANEL_ID**（永远显示、不进自定义列表），其余面板可 pin/unpin | "任务"栏自然落在插件面板下方区域，用户可自定义 |
| `conversation.session.header.views.actions` 槽 | `ui-conversation` apply.ts 实证：`slots.entriesOfSlot('conversation.session.header.views.actions')` | **会话头部动作按钮**——diff 入口挂这里 |
| `conversation.header` / `conversation.header.leading` | `ui-conversation/client/contract/slots.ts` + `skeleton/ConversationHeader.tsx` | 会话头部布局槽 |
| `sidebarRight.openResource(address)` + `sidebarRightTabs.register` | `ui-deliverables/client/index.ts` 实证：`changes-review` tab type 注册后通过 openResource 打开 | 右侧栏开 diff 审查面板的现成通道 |
| `ui-settings-*` 家族 + `configForms` 服务 | deliverables 用 `ctx.configForms.developerTools.enabled` 实证 | Git 设置页 + 集成设置页 |

### 3.2 面板落位（用户 2026-12-04 终版指示）

```
┌──────────────────────────────────────────────────┐
│ 左侧栏                                            │
│  ├ 插件（固定面板，永远在最上）                      │
│  ├ 任务 ●  ← 新增：任务来源面板（切片3-4）           │
│  ├ Git ●   ← 新增：git 操作面板（切片2）            │
│  └ 文件/其余既有面板                                │
│                                                   │
│ 会话主区头部                                        │
│  ├ …… [变更/diff 按钮]●  ← 新增：当前项目有变更时显示  │
│  │                        （切片2，挂 views.actions）│
│                                                   │
│ 右侧栏                                              │
│  ├ changes-review（既有，deliverables）              │
│  └ diff 视图增强（参考 Orca 截图，切片2）             │
│                                                   │
│ 设置                                                │
│  ├ Git（新设置页：分支前缀/AI commit 模板/行为开关）   │
│  └ 集成（新设置页：GitHub/gh 认证状态，切片3）        │
└──────────────────────────────────────────────────┘
```

**落位决策（用户拍板，覆盖初版）**：
- **任务来源进左侧栏"任务"面板**——用户明确要求，推翻初版"只放会话创建动线"的设计。任务面板是常驻面板：issue 列表 + 状态 + "开工"按钮（从 issue 开会话）。"从 issue 开始"的会话创建入口保留为快捷路径，两者共存。
- **Git 面板同样是左侧栏新面板**，与任务并列。
- **会话头部 diff 入口**：会话中当前项目是 git 仓库且有变更时，头部动作区出现打开按钮，点击在右侧栏开 diff 审查。机制用 `conversation.session.header.views.actions` + `sidebarRight.openResource`——与 deliverables 打开 changes-review 完全同路，是顺流扩展不是新发明。
- diff 视图视觉**参考 Orca 截图**（见 3.3）。

### 3.3 Git 面板视图结构（切片 2 核心）

分区从上到下：

1. **分支头**：当前分支名、ahead/behind 计数、fetch/pull/push 快捷钮。detached HEAD 显示短 hash。
2. **变更列表**：三分组（已暂存/未暂存/未跟踪）+ conflicted 红标。每文件行：状态字母徽标（M/A/D/?）、路径、点击行内展开 diff（复用 deliverables 的 diff 渲染能力或上游 diff 组件，不自己造渲染器）。右键/悬浮操作：stage、unstage、discard（二次确认）、reveal in files。
3. **提交区**：多行输入框 + ✨ AI 生成按钮 + 提交按钮。AI 生成走 git-ai-author 的 subagent 缝模式（v1 参照），提示词模板变量：`{stagedFiles}` `{stagedPatch}` `{branch}`（`{linkedIssue}` 留给切片 4）。
4. **历史**：折叠区，最近 N 条（hash 短码+subject+author+相对时间），默认 20 条可配。

**空态/异常态**（ui-work-items 24 项测试清单精神）：
- 非 git 仓库：显示"此目录不是 git 仓库"+ [初始化] 按钮（或仅提示，初始化可缓）
- git 未安装：检测失败态 + 安装指引文案
- 大仓库：status/diff 全走有界请求（缝已设计 maxBytes），超时/截断有明确 UI 标记
- loading/错误重试：每分区独立

### 3.3b diff 视图要素（Orca 截图提炼，右侧栏 diff 审查的视觉基准）

从用户提供的 Orca 截图逐项提炼，作为切片 2 diff 视图的对标：

1. **头部**：文件路径 + [文件]/[web] 打开按钮组；分支选择器下拉（master / origin/master，显示 +22-0 增删计数）
2. **变更过滤**：按状态筛选（未提交/未暂存/已暂存/已提交/全部）的下拉
3. **逐文件 diff**：语法高亮、行号、增删红绿底；hunk 折叠
4. **文件项右键菜单**：查看日志 / 放弃更改 / 应用更改 / 在编辑器中打开 / 检查
5. **底部提交区**：commit message 输入框 + 分支指示 + "Commit X 个文件"按钮
6. **审查操作**：逐文件或逐 hunk 的应用/放弃

实现约束：**diff 渲染复用上游既有组件**（`ui-deliverables/client/FileDiff.tsx` 12KB 已在仓），不重复造轮子；缺的交互（右键菜单/过滤下拉）在上游组件外层补。

### 3.4 交互流（切片 4 闭环）

```
集成设置页配好 gh 认证（检测 gh CLI 已登录即可，复用本机认证）
    ↓
新建会话菜单 → "从 issue 开始" → issue 选取器（仓库下拉 + issue 列表/搜索）
    ↓
选中 issue → 创建新会话：
  · cwd = 该仓库本地 clone 路径（仓库↔本地路径映射存设置）
  · 首条 user message 自动注入：issue 标题+正文+链接（作为任务上下文）
  · issue↔session 关联落盘（模型 C 的 tracked 绑定）
    ↓
会话里 AI 干活 → 用户审查（deliverables）→ git 面板 stage → AI commit → push
    ↓
issue 选取器里该 issue 显示"已关联会话"，点击可续（模型 C 闭环）
```

### 3.5 设置页（用户明确要求，不可省）

**设置 → Git**（切片 2 交付）：
- 分支命名前缀（worktree/任务分支用，切片 5 生效但设置先入）
- AI commit：开关、模型选择（跟随会话/指定）、提示词模板编辑（变量 `{stagedFiles}` `{stagedPatch}` `{branch}`，切片 4 加 `{linkedIssue}`）
- 行为开关：commit 后是否提示 push、diff 默认展开粒度
- 注册机制：`ui-settings-*` 家族模式，`configForms` 服务承载读写

**设置 → 集成**（切片 3 交付）：
- GitHub：gh CLI 检测（是否安装/是否登录/当前账号）、Scopes 展示
- 仓库↔本地路径映射表（issue 开会话的 cwd 解析依据）
- 预留 GitLab/Linear/Jira 的禁用态占位（明确"未支持"而非缺席）

## 4. 切片区（严格顺序，每片独立验收）

| 切片 | 内容 | 验收标准 | 量级 |
|---|---|---|---|
| **1** | cinlan-git 通电：挂载进 bundle + 一个最小消费者（哪怕是个调试命令 dump status）证明端到端活着 | profile 里能调到 `ctx.git.status()` 并返回真实结构化数据 | 半天 |
| **2** | Git 侧栏 UI + AI commit：面板 + 操作（stage/unstage/discard/commit）+ AI 生成 commit message | 桌面端真实仓库里完成一次 AI 辅助提交全流程 | 主菜，数天 |
| **3** | issue 只读浏览：gh CLI 认证检测 + 仓库 issue 列表读取 + 集成设置页 | 设置页能看到 GitHub 认证状态和 issue 列表 | 小步 |
| **4** | issue→会话：选取器 + 新会话注入 + 关联持久化 + 续会话入口 | 从 issue 开出会话、AI 拿到 issue 上下文干活、二次进入可续旧会话 | 闭环 |
| **5**（可缓） | worktree 按需隔离：借上游 `worktree`/`tool-worktree` 骨架评估接力 | 会话可创建并进入隔离 worktree | 加强件 |

## 5. 不做清单（防范围蔓延）

- ❌ 不做 Orca 式 worktree-per-session 强制隔离
- ❌ 不做 Linear/Jira/Bitbucket/Azure——GitHub 单点打通后再议（glab 同理）
- ❌ 不做 PR 创建/管理的完整面板（forge 面板是上游半成品，切片 4 后评估）
- ❌ 不自研 diff 渲染器——复用上游已有组件
- ❌ 不动 `ui-deliverables` 的既有行为
- ❌ 不碰在途文件 `docs/dev/orca-migration/docs/README.i18n.yaml`

## 6. 技术锚点（实施时直接查）

| 事项 | 位置 |
|---|---|
| git 服务缝契约 | `packages/cinlan/cinlan-git/src/types.ts` + `src/index.ts` |
| git 本地实现 | `packages/cinlan/cinlan-git-local/src/index.ts` |
| 挂载写法样例 | `packages/cinlan/cinlan-git/README.md`（yaml 片段） |
| 槽位注册机制 | `packages/client/ui-slots/src/client/index.ts` |
| 侧栏面板样本 | `packages/client/ui-sidebar-files/src/`（FileNavigator.tsx 21KB） |
| 设置页样本 | `packages/client/ui-settings-shell` 等 ui-settings-* 家族 |
| AI commit 参照 | v1 `packages/git/git-ai-author` |
| 模型可用 git 工具参照 | v1 `packages/git/tool-git` |
| issue↔session 绑定词汇 | `packages/experimental/forge-session/src/types.ts`（BindingOrigin.tracked） |
| worktree 骨架（切片5） | `packages/experimental/worktree/src/index.ts`（32KB） |
| Orca 参照 | `docs/dev/orca-migration/docs/git-and-task-sources/`（GitPane/TasksPane/IntegrationsPane 链接） |

## 7. 悬而未决（实施到对应切片时回答）

1. 切片 2：commit 后是否自动 push？（默认否，按钮分开）
2. 切片 3：仓库↔本地路径映射存哪——settings 还是 workspace registry？（倾向 settings，实施时定）
3. 切片 4：issue 注入会话的形式——首条 user message 还是 system context 注入？（影响模型注意力，切片 4 实验定）
4. `新建工作树`菜单在当前桌面版可见但全仓无挂载来源——疑似上游构建残留或打包版本差异，切片 5 时复查


<a id="实施状态"></a>
## 8. 实施状态（2026-12-07）

**已落地**：
- 变更页（`packages/api/workspace-git` + `@cinlan/clh-client-ui-tasks` 的 `WorkspaceGitTab`）：逐文件 diff（单文件 / 堆叠）、范围菜单（未提交 / 未暂存 / 已暂存 / 上一轮 / 提交历史）、暂存、取消暂存、放弃（带确认）、按块暂存与还原（`stageHunks` / `discardHunks`）、提交、获取 / 拉取 / 推送、上游领先落后数。
- 设置页 Git、集成、任务三个分区。
- 任务页（`packages/cinlan/cinlan-tasks` + `TasksPage`）：GitHub、GitLab、Gitee 议题，GitLab 合并请求，分配给我，从 issue 开会话。模型 C 已实现：issue 与会话的关联记录在 Host 的存储域（`cinlan_tasks.issue_links`）里，已有关联会话时行内提供「继续会话」和「新开会话」，关联的会话不存在时先清除再新开，新开的会话成为新的关联。
- 组合：`@cinlan/cinlan-tasks-bundle` 由 profile 显式叠加；`workspace-git` 的 Host 行由 web bundle 挂载。

**补做**（2026-12-07）：AI 生成提交信息已落地——变更页提交框旁的「✨ AI 起草」让 Host 在当前会话的 Agent 树下起一个无工具的子 Agent 起草，提示词模板在设置 → Git 里编辑，变量 `{stagedFiles}`、`{stagedPatch}`、`{branch}`。

**与设计的差异**：新建会话菜单里的「从 issue 开始」入口未做，由任务面板的开工按钮承担；GitLab 与 Gitee 比设计（只写 GitHub）多接入了两家；切片 5（worktree）未做。

**清理**（2026-12-07）：`packages/cinlan/cinlan-git` 与 `packages/cinlan/cinlan-git-local` 已删除——从未挂载，§2.2 列的「死因」成立，工作区 Git 由 `packages/api/workspace-git` 承担；`docs/subsystems/git.md` 改为记录 `workspaceGit` 与 `cinlanTasks` 两个服务。

**仍未解决**：「上一轮」只能看到本次运行期间完成的轮次。`workspace/changes` 会话事件只记录轮次号，改动文件列表留在 Host 内存里；要支持本次运行之前的轮次，需要给会话事件增加字段，走持久化变更流程。
