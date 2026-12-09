# 任务面板：orca 深度分析与 clh 实现路线

> 分析对象：stablyai/orca @ `7810f0eaa338e8d0e7c2062d70d59fa2e4085b25`（v1.4.214 前后）
> 证据：`src/renderer/src/components/task-page/` 全目录 + `src/shared/work-items/` + `src/shared/{linear,jira,gitlab}/` + 集成设置页截图 + 实测面板截图 + Gitee API v5 swagger 实测提取
> 编写日期：2026-12-05。本文是任务面板全量实现的总设计依据，分批实施时逐批对照。
>
> **范围定案（2026-12-05 用户拍板）**：只做 **GitHub + GitLab + Gitee** 三线，Linear/Jira 不做（用户不用）。Gitee 是 orca 没有、我们自研超出的线。

---

## 1. 概念模型：评审提供商 vs 任务提供商

orca 集成设置页把代码/任务生态切成两类，这是理解整个体系的钥匙：

| 类别 | 成员 | 本质 | 核心对象 |
|---|---|---|---|
| **评审提供商**（源代码主机） | GitHub、GitLab、Bitbucket、Azure DevOps、Gitea | 托管代码的平台 | PR/MR——带 checks、review、merge 状态机 |
| **任务提供商**（议题追踪器） | Linear、Jira | 纯项目管理系统 | ticket——带看板/冲刺/项目/工作流状态 |

**关键重叠**：GitHub/GitLab 是**双重身份**——既是评审提供商（PR 审查流），又是任务来源（issues）。证据在 `shared/work-items/task-providers.ts`：

```ts
export type TaskProvider = 'github' | 'gitlab' | 'linear' | 'jira'
```

任务面板的来源切换行就是这 4 个。而 Bitbucket/Azure DevOps/Gitea **只进评审流，不进任务面板**（此版本如此）——它们的 PR 审查能力被集成，但 issue 没有被当作任务来源。

**Gitea ≠ Gitee 纠正**：设置页里的是 `ORCA_GITEA_TOKEN` / `ORCA_GITEA_API_BASE_URL`——是 **Gitea**（自托管开源 git 平台），特征是"公开仓库根据 Git 远程地址自动检测、无法推导 API URL 时才需设置 BASE_URL"。不是中文平台 Gitee(gitee.com)。orca 对 Gitee 无任何集成。**我们是否要补 Gitee 任务源是自己的决策点**（用户部分仓在 gitee）。

## 2. 认证架构（逐 provider 实证）

全部从集成设置页截图 + 源码交叉证实：

| Provider | 认证方式 | 凭据存储 | 状态检测 |
|---|---|---|---|
| **GitHub** | **gh CLI**（截图原文"通过 gh CLI"，状态"已连接"） | 不落 orca，全在 gh CLI 自己 | `gh auth status` 类探测 |
| **GitLab** | **glab CLI**（截图"通过 glab CLI"，状态"未安装"，有"安装 GitLab CLI"+"重新检查"按钮） | 同上 | `gitlabInstalled` 布尔——检测 glab 二进制存在性 |
| **Linear** | **个人 API 密钥**（Linear 设置里生成，"完全访问密钥可看到密钥所有者能访问的所有团队"） | orca 本地，加密存储 | `linearConnected` |
| **Jira** | **Cloud: API Token；自托管: PAT 或用户名+密码**（"凭据存储在本地，本地运行时存储支持时会进行加密"） | 本地加密 | `jiraConnected` |
| **Bitbucket** | API token 或 `ORCA_BITBUCKET_*` 环境变量 | 本地/env | — |
| **Azure DevOps** | `ORCA_AZURE_DEVOPS_TOKEN` / `ORCA_AZURE_DEVOPS_ACCESS_TOKEN` + 可选 BASE_URL | env | — |
| **Gitea** | `ORCA_GITEA_TOKEN`（私有仓库才需要），公开仓库从 git remote 自动推导 | env | 自动检测 |

**账户范围按 runtime host 隔离**（截图"账户范围: 本地 Windows"+"打开远程服务器"）：凭据活在CLI/服务运行的那台主机上，远程 Orca 服务器各自有自己的认证状态。这与我们 harness 的 Remote namespace 天然契合——Host 侧跑 gh/glab/API 调用，浏览器只拿结果。**我们的 cinlan-tasks 选 gh CLI 路线与 orca 完全一致，已被验证是对的。**

## 3. 任务面板功能全集（按 provider 拆）

### 3.1 骨架（provider 无关）

```
┌ SourceBar   [X关闭] │ [G图标][GL图标][L图标][J图标]  GitHub · 本地 Windows · 16 个项目
│             （图标按钮切换 provider，disabled 带可用性提示，选择持久化 defaultTaskSource）
│             Linear 模式时右侧：workspace 选择器 + team 多选 + 外链
│             Jira 模式时右侧：多站点下拉（all sites 支持）
├ ModeControls（GitHub） [议题] [PR] [项目]  [仓库多选组合框▾ 全选] [外链↗]
├ ProviderFilters      各 provider 自己的过滤区（见下）
├ Content              列表/看板/详情 三态切换
└ PaginationBar        < 上一页 1 2 3 … 6 下一步 >（钉底、省略号、目标页 spinner）
```

通用机制：
- **滚动位置记忆**：按查询上下文 key 保存/恢复 scrollTop
- **错误分级横幅**：硬错误(tasksError) / GitHub API 中断(githubUnavailable) / 部分仓失败(failedCount 计数) / 单仓错误行+重试 / 来源未解析行+重试——五级互不重复
- **骨架屏**：12 行 shimmer 防高度跳变
- **空态智能抑制**：有错误横幅时不显示"无匹配"避免误导
- **provider 可见性**：`visibleTaskProviders` 设置数组 + 不可用时回退 github；Jira 永可见（作首次设置入口）

### 3.2 GitHub 线

**模式**：议题 / PR / 项目（GitHub Projects 看板）
**议题模式过滤**：
- 预设 chips：`开放`(`is:issue is:open`)、`分配给我`——点击写查询+立即应用，**右键存为默认视图**
- PRFilterDropdowns 弹出式分面过滤：**状态/作者/标签/负责人**（PR 加**审查者**，双模 requested/reviewed-by）
  - 已激活过滤以 pill 形式排按钮旁，单独可删；按钮带计数徽章
  - 标签/负责人候选**按需加载**：popover 打开时才对 primary repo 拉 labels+assignable users
  - `@me` 特殊选项（GitHub 服务端解析）
- 搜索框：完整 GitHub query 语法，回车提交，X 清空
- `+` 新建 issue（草稿保留，误关可恢复）
- fork 仓出现 origin/upstream 来源切换 chip（IssueSourceSelector）

**查询语法**（`shared/work-items/task-query.ts`，可直接移植）：
- 解析器：`is:issue|is:pr|is:open|is:closed|is:merged|is:draft`、`author:` `assignee:` `review-requested:` `reviewed-by:` `label:` `state:`、自由文本兜底、引号短语
- 序列化往返 + `withQualifier` 单项改写 + `stripRepoQualifiers` 跨仓 fanout 前剥 repo:

**表格**：吸顶表头 `ID │ 标题/上下文 │ 负责人 │ 状态 │ 已更新 │`，ID/标题列左吸顶；PR 模式换 `Reviewers │ Checks │ Merge` 列；行点击进**应用内详情**（GitHubItemDialog / PullRequestPage，非跳浏览器）

### 3.3 GitLab 线

- 视图三切：**Issues / MRs / My Todos**（todos 是 GitLab 特色待办流）
- issue 过滤 chips：opened / assigned-to-me
- MR 过滤 chips：opened/merged/closed/all + 归属组 everyone/authored(reviewing)——与 GitHub PR 布局同构
- 同一仓库多选组合框（与 GitHub 共用）

**Issue/MR 统一列表**（`gitlab/ItemList.tsx`）：
- 列：`ID(80px) │ Title(3fr) │ Type/State(120px) │ Updated(110px) │ 操作(50px)`
- ID 格式遵循 gitlab.com 惯例：**MR 用 `!N`、issue 用 `#N`**
- 行点击 → **应用内详情页**（openGitLabDetailPage，非跳浏览器）
- 行操作两枚：`→` Start workspace（从 issue/MR 直接拉起关联工作区）+ `↗` 浏览器打开
- 实现细节：div role="button" 规避 button 嵌套；12 行骨架屏；空态有标题+描述双行

**My Todos 列表**（`gitlab/TodoList.tsx`）——**跨项目的个人待办流**：
- 列：`Action(110px) │ Title │ Project │ Updated │ ↗`
- actionName 是 snake_case 服务端值（review_requested/assigned/mentioned…），UI 空格化显示
- Project 列 mono 字体——因为 todo 是**用户级跨仓**数据，不是单仓视图
- 点击直接开浏览器（无应用内详情）
- 空态关键文案："Select a project so we can authenticate to GitLab"——**glab 认证是按项目远程主机派生的**，多 host（gitlab.com/自托管）各自认证

### 3.6 Gitee 线（orca 没有，我们自研——swagger 实测提取）

**认证**：无官方 CLI。Personal Access Token（gitee.com 设置→私人令牌），`access_token` query 参数或 `Authorization: Bearer` 头。未认证公开读 60/min。我们的路线：**token 存 Host 侧 + REST 直连**（与 Linear/Jira 在 orca 里的模式同构）。

**仓检测**：git remote host = `gitee.com` → Gitee 来源（已验证用户 gitee 有仓）。

**能力面（swagger 177 端点中实测提取）**：

| 能力 | 端点 | 关键参数 |
|---|---|---|
| 单仓 issue 列表 | `GET /v5/repos/{owner}/{repo}/issues` | state/labels/sort/since/milestone/**assignee/creator**/program(项目)/schedule/deadline 时间区间/q 关键字/security_hole |
| **全局 issue 搜索** | `GET /v5/search/issues` | q 必填 + repo/language/label/state/**author/assignee** + sort(created_at/updated_at/**notes_count 评论数**) |
| **个人跨仓 issue 流** | `GET /v5/user/issues`（= `/v5/issues`） | filter=assigned\|created\|all + state/labels |
| PR 列表 | `GET /v5/repos/{owner}/{repo}/pulls` | state/open\|closed\|merged + head/base 分支 + author/**assignee=评审者/tester=测试者** + sort(created/updated/**popularity/long-running**) |
| issue/PR CRUD+评论+标签 | 全量存在 | 创建 issue 是 `POST /v5/repos/{owner}/issues` |
| PR 评审流 | `POST …/pulls/{n}/review` `POST …/test` | Gitee 独有**审查/测试双角色** |

**Gitee 与 GitHub 的架构性差异（影响 UI 设计）**：

1. **状态机四值**：`open / progressing / closed / rejected`——比 GitHub 两值丰富，且有中文语义（进行中/已拒绝）。过滤 chips 要四档。
2. **参数式过滤，非查询语法**：GitHub 是 `is:issue author:x` 文本语法；Gitee 是结构化参数（state=/assignee=/labels=…），`q` 只是裸关键字。**Gitee 线不该做语法搜索框，该做分面过滤器 UI**——恰好与 PRFilterDropdowns 的 popover 模式天然匹配。
3. **服务端过滤比 GitHub 更富**：里程碑/项目/计划时间区间/创建者——GitHub issues list 都没有这些参数（要靠搜索语法补）。
4. **`/user/issues` 个人流内置**——"分配给我"跨仓预设是**一个端点**而不是每仓 fanout，比 GitHub 路线简单得多。
5. PR 无 checks/status 端点体系（Gitee 有流水线但 API 在企业版深度）——**PR checks 列在 Gitee 线放弃或简化**。
6. 评论数排序（notes_count）是 Gitee 独有的参与度排序。

### 3.4 Linear 线（**不做**，仅留档参考）

- 模式四切：**Issues / Projects / Views / Has Workspace**（in-orca：只看链了工作区的票）
- 顶栏 scope：workspace 选择器 + team 多选（"添加团队访问"入口）
- 属性过滤下拉（`LinearIssueAttributeFilterDropdowns`）：状态/负责人/优先级/标签/团队
- 视图模式：**列表/看板**双模式
- 分组：无/状态/负责人/优先级/团队；排序：优先级/更新时间/标识符
- 显示属性开关：状态/优先级/负责人/团队/标签/更新时间
- 优先级五档：No priority/Urgent/High/Medium/Low
- 创建：issue 和 project 都能建，草稿保留
- 搜索：回车提交（中文输入法合成态保护）

### 3.5 Jira 线（**不做**，仅留档参考）

- 预设：Assigned / Reported / All Open / Done
- **JQL 搜索框**：完整 JQL 输入，服务端拒绝时降级文本搜索并出提示（JqlRejection fallback notice）
- **保存的过滤器**：Jira 服务端过滤器 CRUD（应用/新建/更新/删除）
- **收藏过滤器**（favourite）
- 状态过滤器行 + 项目选择器（JiraProjectPicker）+ Has Workspace 模式
- **看板视图**：列=状态，支持**冲刺过滤**（current sprint）、列排序持久化 scope key
- 列表列自定义（JiraListColumnsMenu）+ 排序控件
- 多站点：站点下拉，all-sites 模式行内显示站点上下文
- 详情：JiraIssueWorkspace 应用内工作区
- 新建 issue：项目+类型选择，草稿保留
- 未连接引导态：Connect Jira / Hide Jira（可隐藏 provider）

## 4. 仓库选择器（TaskProjectSourceCombobox）

- **多选组合框**（非 chips 平铺），max-width 220px，分组显示（taskPickerGroups）
- "全选"动作；选择持久化 `settings.defaultRepoSelection`（null=全选）
- 仓标签带 host 归属（getTaskPickerRepoHostLabel）——多 host 环境消歧
- GitHub/GitLab 共用同一组件

## 5. 我们现状 vs 差距全景（2026-12-05 实测后）

已有（本轮刚验证）：18 仓嵌套扫描、议题流出数据、PR 过滤、芯片单选、简单分页、错误态、外链、零 console 报错。

| 层 | orca 能力 | 差距 |
|---|---|---|
| 来源 | 4 provider 图标切换+可见性管理+默认持久化 | 只有 github 单线 |
| 仓库选择 | 多选组合框+持久化+全选 | chips 单选无持久化 |
| 查询 | GitHub 语法搜索+解析器+预设 chips+右键存默认 | 无 |
| 分面过滤 | 状态/作者/标签/负责人 popover+pills+元数据懒加载 | 无 |
| 表格 | 多列吸顶+左吸顶+PR 三列 | 卡片行 |
| 详情 | 应用内 issue/PR 详情页 | 只能跳浏览器 |
| 新建 | issue 创建+草稿 | 无 |
| 错误 | 五级分级横幅+单仓重试 | 单条 |
| 骨架/滚动 | shimmer+滚动记忆 | loading 文案 |
| 设置 | 集成页（连接管理/安装引导/重新检查/隐藏 provider） | 无 |
| Linear/Jira | 全功能（看板/冲刺/JQL/保存过滤器） | 无 |
| GitLab | glab CLI 三视图 | 无 |

## 6. 映射到 clh 架构的实现路线

### 6.1 Host 侧（Remote namespace 演进）

`cinlanTasks` namespace 保持单入口，内部按 provider 分派：

```
cinlanTasks.authStatus()           → 扩展为逐 provider 状态数组
cinlanTasks.listSources()          → 保持（git 仓扫描已验证）
cinlanTasks.listIssues(req)        → req 增加 query 字段（GitHub 语法透传 gh api 或 search API）
cinlanTasks.searchIssues(req)      → 新增：gh api search/issues?q=...（支持自由语法）
cinlanTasks.listRepoMetadata(req)  → 新增：labels+assignable users 懒加载（popover 用）
cinlanTasks.listPullRequests(req)  → 新增：PR 线
cinlanTasks.listGitlab*(req)       → glab CLI 系列（glab api）
cinlanTasks.listLinear*(req)       → Linear GraphQL API（token 存 Host 侧加密）
cinlanTasks.listJira*(req)         → Jira REST API（token 存 Host 侧加密）
cinlanTasks.connectProvider(req)   → Linear/Jira token 写入与验证
```

**认证路线与 orca 对齐**：GitHub=gh CLI（已通）、GitLab=glab CLI（检测+引导安装）、Linear/Jira=token 存 Host 加密存储（harness 有官方 sqlite 持久化可依附）。

### 6.2 查询语法

`shared/work-items/task-query.ts` 的解析器**几乎可原样移植**——纯函数无依赖：parse/serialize/withQualifier/stripRepoQualifiers。放 client 包，搜索框与 chips 共用。

### 6.3 设置/集成页

答用户问：orca 的设置页**有**"集成"条目——这正是之前"设置里面没东西"对标的东西。我们需要的条目：
- 评审/任务提供商分组卡片（GitHub/GitLab/Linear/Jira，Gitee 待定）
- 每张卡：连接状态徽章、认证方式说明、连接/断开、重新检查
- glab 未安装时给安装引导
- 对应设置注册走 harness 官方 settings slot（ui-git-settings 已有先例）

### 6.4 分批实施建议

**批次 A——GitHub 查询/过滤核心**（纯增强现有线，无新依赖）
1. 搜索框+查询语法解析器移植
2. 预设 chips（开放/分配给我）+ 状态过滤
3. 数字页码分页
4. 相对时间

**批次 B——分面过滤与表格化**
5. PRFilterDropdowns 等价物（popover+分面+pills+元数据懒加载）
6. 多列表格+吸顶表头+左吸顶
7. 负责人头像
8. 错误分级+单仓重试+骨架屏

**批次 C——多仓库选择**
9. 多选组合框+选择持久化+全选

**批次 D——GitLab 线**
10. glab 检测+认证状态+issues/MRs/todos 三视图

**批次 E——Gitee 线（自研超出 orca）**
11. token 连接流程+settings 集成卡（私人令牌存 Host 侧加密）
12. 仓检测（remote host=gitee.com）并入 listSources
13. 单仓 issue 列表（四态 chips：开启/进行中/已关闭/已拒绝）+ 分面过滤（负责人/创建者/标签/里程碑）
14. **个人跨仓流** `/user/issues`——"分配给我/我创建的"全局预设（比 GitHub fanout 简单，单端点）
15. PR 列表（状态+评审者/测试者过滤——Gitee 独有双角色）
16. 全局搜索 `/search/issues`（q+repo+author/assignee，评论数排序）

**批次 F——深度交互（三线共用）**
17. 应用内 issue 详情（正文+评论；三线各一个 adapter）
18. 新建 issue（GitHub/Gitee 都能建；草稿保留）
19. GitHub PR tab（checks/merge 列；Gitee PR 简化无 checks）
20. 设置/集成页完整化（三张卡：GitHub gh CLI 状态 / GitLab glab 安装检测+引导 / Gitee token 连接）

**明确不做**：GitHub Projects 看板、Linear/Jira 全线（用户不用）、Bitbucket/Azure/Gitea 评审线、PR checks 的 Gitee 版（API 在企业版深度）、多 host 路由（等 automation 模式再议）、Gitee 流水线集成。

## 7. 证据锚点

- orca 源码快照已落 `tmp/orca-taskpage/`（分析用，勿提交）：TaskPage/Content/ListChrome/ModeControls/Filters/List/PaginationBar/SourceBar/Frame + gl/ln/jr 三 provider 件 + shared 层 5 件 + PRFilterDropdowns + localized-options
- 迁移文档：`docs/dev/orca-migration/docs/git-and-task-sources/`（官方迁移轨道已有 ui-work-items 24 测试菜单+ui-git-settings 23 测试菜单的基线，二开时先读）
- 官方已有资产：`packages/client/ui-work-items`（WorkItemsSection 会话层）+ `packages/client/ui-git-settings`——深度实现时评估复用而非重写
