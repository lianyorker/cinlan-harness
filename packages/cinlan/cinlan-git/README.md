# cinlan-git — 只读 Git 能力缝

`ctx.git` 的**服务定义**（abstract `GitRuntime`），不含实现。从 v1
`packages/git/git` 回迁，逐字保留契约，仅改包名。

## 为什么先回迁这一个

v2 底座**完全没有本地 Git 能力**（全仓无 `dsh-git`，`tool-catalog` 里只有 4 处顺带提及）。
而 coding 入口的第一块拼图就是 Git 侧栏与 AI Commit。这个包只有 130 行、零实现、
只依赖 `@cinlan/clh-brand` 的品牌类型，是"回迁流水线"最合适的第一个样本。

## 契约

```ts
abstract class GitRuntime extends Service {
  resolveRepository(request): Promise<GitRepository>
  status(repository, signal?): Promise<GitStatus>
  diff(request: GitDiffRequest): Promise<GitDiff>
  log(request: GitLogRequest): Promise<readonly GitLogEntry[]>
}
```

设计取舍（沿用 v1，不重议）：

- **只读**。写操作、发布、worktree 隔离是另外的 Consumer/Provider，不在这条缝里。
- **不暴露 porcelain 文本**。`status` 返回结构化计数（`ahead`/`behind`/`staged`/…），
  不把 `git status --porcelain` 的字符串当 API——否则每个消费者都要重写解析器。
- **有界**。`diff` 带调用方给的字节上限并回报截断状态；`log` 有条数上限。

## 挂载

本包只定义服务，单独挂载没有意义，需配 `@cinlan/clh-cinlan-git-local`：

```yaml
- id: git
  name: '@cinlan/clh-cinlan-git'
- id: git-local
  name: '@cinlan/clh-cinlan-git-local'
  config:
    executable: git
    maxOutputBytes: 1048576
    maxLogEntries: 200
    graceMs: 2000
```

## 状态

- 源码已落地并进入 `tsconfig.host.json` 的 references，别名由
  `pnpm run gen-tsconfig-paths` 生成。
- **尚未**接入任何 bundle/profile；`status` 的真实调用收据待补。
## Model Experience

None, as the git service seam answers Host calls and registers no prompt, tool, or session event.

#### KV Cache effect

None; the seam never assembles or sends provider requests.
