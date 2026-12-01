# cinlan-account — 账号与模型网关接入层

**状态：配置层已就绪，等待真实网关凭据做端到端验收。**
本目录目前是"bundle 雏形"：只有组合补丁与说明，没有 `package.json`，因此不参与
pnpm 工作区与编译；用 `--patch` 直接挂载即可生效。补 `package.json` 即可升级为可
`clh plugin add` 的独立 bundle。

## 为什么是"零代码"

官方 `llm-pi-ai` 在 base bundle 里**常驻但零路由**挂载：

```yaml
- id: llm-pi-ai
  name: '@deepseek-ai/dsh-llm-pi-ai'
```

注释写明"zero routes (and no extra models in the picker) until a `llm-pi-ai:`
settings section supplies provider profiles"。也就是说：

- **哪些适配器存在**是 composition（官方负责，不用改）；
- **哪些 provider 在跑**是配置文档（我们负责）。

所以接 sub2api / 星澜中转**不需要新包、不需要改官方代码**，只需要一段 `providers` 配置。

## 怎么用

### 方式一：单次试验（不改任何持久化）

```sh
clh web --patch packages/cinlan/cinlan-account/cordis.patch.yml
```

### 方式二：全局生效（推荐）

把 `cordis.patch.yml` 里的 `- id: llm-pi-ai` 整块复制进 `$CLH_HOME/cordis.patch.yml`。
home 层叠在每个 profile 之上，等价于"这台机器的所有 profile 都走这个网关"。

**注意**：`$CLH_HOME/cordis.patch.yml` 同时是 Models 设置页的持久化目标。
运行中的 app 退出时会把内存里的行列表写回该文件，所以**手改必须在 app 完全退出后**。

### 方式三：设置页

Models 页直接编辑 provider，写入的就是同一份文档。两条路径不冲突，但不要同时改。

## 凭据

`apiKeyEnv` 是**凭据引用**，不是密钥本身：每次请求通过 harness 凭据 seam 解析。

```sh
export CINLAN_SUB2API_KEY=...
```

引用解析不到时请求以 `MISSING_CREDENTIAL` 失败，**不会**静默回落到别的 provider ——
这是"不伪造成进度"的一部分。

## 验收标准

| # | 检查 | 判据 | 现状 |
|---|---|---|---|
| 1 | 配置被消费 | 故意写非法 `api`，启动日志出现 `llm-pi-ai: ValidationError: invalid config: $.providers.<route>.api` | ✅ 已验证 |
| 2 | 合法配置不报错 | 恢复合法值后启动无 `ValidationError`，服务正常起 | ✅ 已验证 |
| 3 | 路由出现在模型选择器 | Models 页 / `session-controller` catalog 里能看到 `DeepSeek V4 (gateway)` | ⬜ 待验 |
| 4 | 真实对话 | 一轮对话拿到网关返回，`usage` 有值 | ⬜ 待验（缺真实网关与 key） |
| 5 | 工具读写 | 对话中触发 `pwd` + 写文件，结果回到第二轮请求 | ⬜ 待验 |
| 6 | 用量可见 | 状态栏/用量页出现该 route 的 token 计数 | ⬜ 待验 |

3–6 阻塞在同一个前提：**一个可用的网关地址与 key**。拿到后按顺序补收据，
每条都要有运行日志或截图，不接受"源码看着对"。

## 已知限制

- `providers` 按整值覆盖：override 会**替换**整个路由表，不是追加。多网关时在同一个
  `providers` 字典里写全。
- 手写路由的 id 必须是"小写连字符"标识符，否则无法走 OAuth/交互式登录
  （`UNSTORABLE_PROVIDER_ID`），只能用 `apiKeyEnv`。
- `models` 会**整体替换**该 route 的目录；只想改单个模型用 `modelOverrides`。
