# cinlan-account — 账号与模型网关接入层

**状态：已产品化。** 本包是 patch-only 的 profile bundle（`@cinlan/cinlan-account`），
挂载后出厂自带一条中转路由与 Cinlan 官方路由默认配置，不含任何代码。

## 内容

`cordis.patch.yml` 两层配置：

1. **`cinlan-api` 中转路由**——`https://api.cinlan.online/v1`（OpenAI Responses 协议）。
   以 `@cinlan/clh-llm-pi-ai/provider` 条目插入，**合并**进 pi-ai 路由表，
   不会替换用户层的 `providers` 字典。模型清单是 GPT 家族起步配置
   （与 desktop 现役手写配置逐字一致）；**模型不固定**——key 后面切 Claude 或其他上游时，
   在 Models 设置页采纳端点发现结果即可（发现走 `GET {baseURL}/models` 实时询问，
   本清单是兜底事实源）。
2. **`llm-cinlan`（cinlan-official）`reasoningEffort: high`**——官方直连路由的默认推理档。

## 凭据

`apiKeyEnv` 是**凭据引用**，不是密钥本身：

- `cinlan-api` 引用 `CINLAN_API_KEY`——在设置页输入一次或写进环境变量即可。
- `cinlan-official` 引用 `DEEPSEEK_API_KEY`（上游沿用名，默认即可）。

引用解析不到时请求以 `MISSING_CREDENTIAL` 失败，不会静默回落。

## 挂载

profile 的 `package.json` 里 `clh.profile.bundles` 追加 `@cinlan/cinlan-account`
（在 `@cinlan/clh-base`、`@cinlan/clh-web-app` 之后）。解析来源是 CLI/桌面端安装
携带的包集——`apps/cli` 以 `workspace:*` 依赖本包。

## 设计取舍

- **零代码**：适配器存在性是 composition（官方 base bundle 负责），哪些 provider
  在跑是配置文档（本层负责）。接中转不需要新包、不需要改官方代码。
- **模型不带 contextWindow/maxTokens**：尺寸未经实测，未验证的数字不如路由级回退值；
  实测后再补。
- **默认模型故意留空**：用户在 UI 里自己选，bundle 不替用户做决定。
- **推理等级**：pi-ai 侧每个模型 `off/low/medium/high` 四档（off 映射 null 即线上省略
  推理字段）；cinlan-official 侧 `off/low/high/max` 四档，默认 high。

## 验收标准

| # | 检查 | 判据 | 现状 |
|---|---|---|---|
| 1 | 组合树干净 | `--dump-config` 无 not found / name mismatch | ✅ 2026-12-04 web profile 实测 exit 0、双零 |
| 2 | 路由可见 | Models 页出现 Cinlan Gateway（cinlan-api）与 Cinlan API（cinlan-official） | ⬜ 待桌面端 UI 验收 |
| 3 | 真实对话 | 一轮对话走通，`usage` 有值 | ⬜ 待桌面端验收（网关侧已证：`GET /v1/models` HTTP 200，该 key 在服 11 个模型，声明的 4 个 GPT-6 全部在列） |
| 4 | 推理档可选 | 模型详情里四档可选 | ⬜ 待桌面端 UI 验收 |
| 5 | 可拆卸 | bundles 摘掉本包后 app 正常启动、cinlan-api 消失、cinlan-official 仍在（官方自带） | ⬜ 待验 |
## Model Experience

None, as the bundle changes provider composition only and contributes nothing to a model request.

#### KV Cache effect

No effect beyond the provider route the deployment selects; the bundle itself changes no request prefix.
