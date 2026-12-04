# cinlan-account 产品化方案：真实网关 + 推理等级 + cinlan-official

> 状态：**已实施**（2026-12-04；按 LY 定稿修正为单一中转 `cinlan-api`，桌面端 UI 验收待做）
> 日期：2026-12-04 ｜ 需求来源：LY 指示「换成真实网关 api.cinlan.online，默认模型留空，
> 推理等级要有，Cinlan API cinlan-official 也要有；用量可见先不做」

## 1. 现状盘点

### 1.1 仓内 `packages/cinlan/cinlan-account`

目前**不是 bundle 包**——只有 `cordis.patch.yml` + `README.md`，无 `package.json`，
无 `clh.bundle.patch` 声明。内容是占位补丁：provider `cinlan-sub2api`、
`baseURL: https://sub2api.example.invalid/v1`、模型 `cinlan-v4`/`cinlan-v4-fast`，
推理档位只写了 `off`/`high` 两档。应用方式注释为「copy 进 `$CLH_HOME/cordis.patch.yml`」。

### 1.2 现役真实配置（桌面端，产品化的事实来源）

`$CLH_HOME/profiles/desktop/cordis.patch.yml` 里手工维护着 4 个 pi-ai provider
（桌面端对话已验证可用）：

| provider | baseURL | api | apiKeyEnv | 模型数 |
|---|---|---|---|---|
| `cinlan-buddy` | `https://api.cinlan.online/v1` | openai-responses | `CINLAN_BUDDY_API_KEY` | 7（deepseek-v4.1-flash、glm-5.3、hy3、hy4-preview、kimi-k3、minimax-m3.1-flash 等） |
| `cinlan-wb` | `https://wb.cinlan.online/v1` | openai-responses | `CINLAN_WB_API_KEY` | 4（带 contextWindow 1000000 / maxTokens 64k–131k） |
| `cinlan-uncensored` | `https://api.cinlan.online/v1` | openai-responses | `CINLAN_UNCENSORED_API_KEY` | 1（qwen-3.8） |
| `cinlan-openai` | `https://api.cinlan.online/v1` | openai-responses | `CINLAN_OPENAI_API_KEY` | 4（gpt-6-astra、gpt-6.1/6.2-sol 等） |

每个模型的统一形状：

```yaml
input: [text, image]
reasoningEfforts:
  off:            # null = 关闭思考（wire 不带推理参数）
  low: low
  medium: medium
  high: high
```

`agent-default-model` 当前指向 `cinlan-buddy/glm-5.3-flash`（用户层配置，不进 bundle）。

### 1.3 cinlan-official 是上游现货，不是待建能力

截图中的「Cinlan API / cinlan-official」来自上游 `llm-cinlan` 家族，
**已在 `clh-base` bundle 依赖里**（`clh-llm-cinlan-api-key` + `clh-llm-cinlan-account`），
每个 profile 天生在线：

- 行 id：`llm-cinlan-api-key`；provider 常量 `cinlan-official`；displayName `Cinlan API`
- 默认 baseURL：`https://api.cinlan.com/anthropic`（上游官方端点，Messages 协议）
- 默认模型：`cinlan-flash`（图文）+ `cinlan-v4-pro`（纯文本），1,048,576 上下文
- 推理档位语义与 pi-ai **不同**：全局默认 `reasoningEffort: off|low|high|max`
  （**没有 medium**，多一个 max），不是按模型的 dict 映射
- 截图证实：用户在设置页输入 key 后绿灯在线，无需任何产品化工作即存在

## 2. 产品化目标形状

```
packages/cinlan/cinlan-account/
  package.json          # 新增：@cinlan/cinlan-account，clh.bundle.patch 声明
  cordis.patch.yml      # 重写：真实 provider 配置
  README.md             # 更新：挂载与凭据说明
```

`cordis.patch.yml` 目标内容（草案，开放问题见 §4）：

```yaml
# pi-ai 网关路由——从现役桌面配置提炼
- id: llm-pi-ai
  config:
    providers:
      cinlan-buddy:
        displayName: Cinlan Buddy
        apiKeyEnv: CINLAN_BUDDY_API_KEY
        api: openai-responses
        baseURL: https://api.cinlan.online/v1
        models:
          - id: glm-5.3-flash
            name: GLM-5.3 Flash
            input: [text, image]
            reasoningEfforts: { off:, low: low, medium: medium, high: high }
          # … 其余模型按 §4.2 决策结果填充

# cinlan-official——补 apiKeyEnv 引用与推理默认档，不动 baseURL（见 §4.1）
- id: llm-cinlan-api-key
  config:
    apiKeyEnv: CINLAN_OFFICIAL_KEY   # 见 §4.3
    reasoningEffort: high            # off|low|high|max，无 medium

# 明确不写：agent-default-model（默认模型留空，由用户层自己选）
```

## 3. 关键设计决策

### 3.1 挂载通道

推进计划 §8.2 定了三通道。本条目的特殊性：**desktop profile 被 Electron 独占管理**，
CLI 拒绝 `dump-config`/直接操作。可选：

| 通道 | 做法 | 评价 |
|---|---|---|
| ① profile bundles 列表 | 停 app 后手改 `profiles/{web,desktop}/package.json` 的 bundles 数组，追加 `@cinlan/cinlan-account` | 最贴近"产品化"语义；workspace 内包能被 pnpm link 解析；但手改用户态文件，升级时要再来一次 |
| ② home 级 patch | 把 patch 内容铺进 `$CLH_HOME/cordis.patch.yml` | 零结构改动，但**不是产品**——和现状手工配置没有本质区别 |
| ①+② 混合 | bundle 进仓库进 profile 列表（长期），home patch 留作单机试验 | 推荐 |

注意层级优先级：`--patch` > home > profile > bundle。设置页在 UI 上的每次保存
会写 home 或 profile 层——bundle 层永远垫底，用户手改永远能覆盖，这正是想要的语义。

### 3.2 与设置页持久化的冲突规避

设置页保存模型配置时，把**整份 providers dict** 序列化进用户层 patch
（pi-ai 的 `providers` 是整体值合并——覆盖而非追加）。后果：

- 用户只要在设置页按过一次保存，bundle 层后续的模型清单更新就被用户层快照**遮蔽**
- 这是上游机制，不是缺陷；README 必须写明：「设置页保存即冻结，想回到 bundle
  新版清单需删掉用户层 patch 的 llm-pi-ai 块」（`Restore defaults` 按钮同理）

### 3.3 推理等级两套语义并存（文档必须讲清）

| 适配器 | 配置位 | 形状 | 档位 |
|---|---|---|---|
| pi-ai（cinlan-buddy 等网关） | 每个模型的 `reasoningEfforts` | dict：档位→wire 值 | off(空值=关闭思考)/low/medium/high，可自定义增删 |
| llm-cinlan（cinlan-official） | 行的 `reasoningEffort` + 模型目录 | 全局默认档 | off/low/high/**max**（无 medium） |

截图里的「推理等级 off/low/medium/high + API 参数值」编辑器是 pi-ai 的 dict 形状，
原样进 bundle 即可，UI 会自动渲染成那个表格。

## 4. 开放问题（实施前必须回答）

| # | 问题 | 怎么验证 |
|---|---|---|
| 4.1 | `api.cinlan.online` 是否讲 Anthropic Messages 协议？若讲，`cinlan-official` 的 baseURL 要不要指过去；若不讲，cinlan-official 保持默认 `api.cinlan.com/anthropic`——但那样截图里的 sk-fb81e… key 是上游官方 key 还是 cinlan.online key？ | `curl -X POST https://api.cinlan.online/anthropic/v1/messages`（带 key）看 404 还是 401/200；或直接问 LY |
| 4.2 | bundle 收几个 provider？全 4 个（buddy/wb/uncensored/openai）还是只收 buddy？模型清单原样照抄还是精简？ | LY 拍板；建议全收——它们是现役事实配置，精简等于丢能力 |
| 4.3 | `cinlan-official` 的 `apiKeyEnv` 用什么名字？现役 key 存在 `.credentials.yaml` 的哪个 ref 名下（需读 refs 键名确认）？默认 `DEEPSEEK_API_KEY` 还是新起 `CINLAN_OFFICIAL_KEY`？ | 读 `$CLH_HOME/.credentials.yaml` refs 键名（不看值） |
| 4.4 | `wb.cinlan.online` 与 `api.cinlan.online` 的关系（wb 是独立网关还是同站分流）？影响 displayName 命名与文档措辞 | 问 LY |
| 4.5 | 挂载操作本身：停 app 手改 `profiles/desktop/package.json` 是否被 Electron 启动时覆盖/校验？ | 实施时先备份再改，启动后 `clh web --dump-config`（web profile 同改）验证 cinlan-buddy 行在线 |

## 5. 实施步骤（拍板后执行，预计 1 个切片）

1. 回答 §4 开放问题（4.1/4.3 可实测，4.2/4.4 等 LY）
2. `cinlan-account` 补 `package.json`（`clh.bundle.patch: ./cordis.patch.yml`、
   exports 含 yml、version 对齐仓内 `0.2.3-alpha.3`）
3. 按 §2 草案重写 `cordis.patch.yml`（真实配置，LF 换行）
4. `pnpm-workspace.yaml` 确认覆盖 `packages/cinlan/*`（当前只 link 了个别包，需核）
5. 挂载验证链（收据）：
   - 停 desktop app → 备份并改 `profiles/{web,desktop}/package.json` bundles 追加
   - `node apps/cli/lib/bin.js web --dump-config`（Node 22 跑）：`llm-pi-ai` 行下
     cinlan-buddy 等 provider 出现、无 not found/mismatch
   - `curl` 网关模型列表或发一条真对话，验证 key 链路（凭据走 `.credentials.yaml` ref）
   - 启动 desktop app，设置页看到 4 个 provider + cinlan-official，推理等级表格渲染正确
   - 拆卸验证：从 bundles 数组摘掉 `@cinlan/cinlan-account`，app 正常启动、
     cinlan-official 仍在（它在 base 里）、pi-ai 网关路由消失
6. 更新 `里程碑.md` Stage 2 状态 + 本文状态改「已实施」

## 6. 明确不做

- **用量可见**：token-meter 是无头计量库、官方无 UI——另起切片，本次不做
- **agent-default-model**：默认模型留空，用户层自己选（现役 `cinlan-buddy/glm-5.3-flash`
  是用户层配置，不受影响）
- **不改任何官方包**：全程只有 `packages/cinlan/cinlan-account/` 内文件 + 用户态 profile 文件
