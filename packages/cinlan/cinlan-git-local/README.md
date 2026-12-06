# cinlan-git-local — 本地 Git 提供者

`@cinlan/clh-cinlan-git` 的本地实现：通过 `ctx.subprocess` 跑 `git`，产出结构化
`status` / `diff` / `log`。从 v1 `packages/git/git-local` 回迁，375 行单文件。

## 设计要点（沿用 v1，均为已踩过的坑）

- **一条命令一次观测**：`run()` 收集 stdout/stderr，超限即 `OUTPUT_TOO_LARGE`，
  不把截断的 diff 当完整结果返回。
- **环境墓碑**：`GIT_ALTERNATE_OBJECT_DIRECTORIES`、`GIT_CEILING_DIRECTORIES`、
  `GIT_CONFIG*`、`GIT_DIR`、`GIT_WORK_TREE` 等一律剔除——否则调用方环境里的 Git 变量
  能把仓库解析重定向到别处。
- **配置覆盖白名单**：需要改 Git 配置时只走显式 `-c key=value`，不读全局配置。
- **有界退出**：`graceMs` 后强制终止，避免 `git log` 在巨型仓库上挂住会话。

## 配置

四个字段全部 required（`static Config` 校验，缺失即 `invalid-config`，该行停在 FAILED
但不拖垮应用）：

| 字段 | 含义 |
|---|---|
| `executable` | `git` 名字或绝对路径，由当前 subprocess provider 解析 |
| `maxOutputBytes` | 单次观测的 stdout/stderr 字节上限 |
| `maxLogEntries` | 单次 `log` 接受的提交数上限 |
| `graceMs` | 优雅终止等待毫秒数 |

## 状态

- 源码已落地，`tsconfig.host.json` 已加 reference，别名已生成。
- 依赖的 `@cinlan/clh-subprocess` 在 v2 存在，无需改动。
- **未接入任何 bundle**；尚无真实 `git status` 调用收据。接入后第一个验收动作见
  `docs/dev/里程碑.md` 的 Stage 3。
## Model Experience

None, as the git service implementation answers Host calls and registers no prompt, tool, or session event.

#### KV Cache effect

None; the implementation never assembles or sends provider requests.
