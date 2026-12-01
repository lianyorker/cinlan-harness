# Orca 迁移参考区

本目录对比**已固定的 stablyai/orca 上游源码**与当前 Cinlan Harness 工作树，为 Orca 概念迁移提供可复现的参考材料。本目录只产出分析与提示词文档，不修改任何一方产品代码。

## 当前基线

| 项 | 值 |
|---|---|
| 上游 | `stablyai/orca` main @ `7810f0eaa338e8d0e7c2062d70d59fa2e4085b25`（package.json `1.4.214`，commit 2026-11-20T04:47:15-08:00） |
| 采集日 | 2026-11-20 |
| Harness | 当前 dirty 工作树（以 [baseline.json](exports/baseline.json) 内文件 hash 为准） |
| 功能档案 | 49 个，见 [docs/](docs/README.md) |

> 注意：上游 main 曾强推改写历史，旧基线 `b4d5b7de`（2026-10-09）已非 HEAD 祖先。本基线是重钉后重新采集的完整切片；上游设置页从扁平 `settings/*.tsx` 重组为按域分子目录，relay 移入 `cloud/`，mobile 路由改为 `mobile/app/h/[hostId]/` 结构，90 个 pin 路径已重映射。

## 目录结构

- [docs/](docs/README.md) — 49 个功能档案（差异分析 / UI 检查表 / 迁移提示词）、[项目进度与差异总览](docs/项目进度与差异总览.md)、[提示词使用规则](docs/提示词使用规则.md)、[验证记录](docs/验证记录.md)
- [scripts/](scripts/) — `features.mjs`（人工审阅的唯一输入源）、`build-docs.mjs`（生成档案与基线）、`fetch-reference.mjs`（按清单重拉上游样本）、`verify-docs.ts`（一致性校验）、`apply-remap.mjs`（上游路径漂移重映射）
- [exports/](exports/) — `baseline.json`（基线与全部 hash）、`upstream-paths.txt`（可复现样本清单）、`additional-paths.txt`（追加采样路径）、`pinned-new.txt`（本次 pinned 清单）
- `samples/.cache/` — 被 git 忽略的上游源码样本与 `orca` partial clone，非交付物

## 迁移铁律

1. **底座优先**：不改 Harness `engine/` / `core/`；Orca 概念翻译成 Cordis service/provider/event/settings slot 语义。
2. **契约复用**：提取接口与协议，用 Harness 机制重写；不复制 TypeScript 实现。
3. **CLH 隔离**：遵守 [CLH 隔离规则](docs/提示词使用规则.md#clh-isolation)（命令/环境变量/用户目录/安装标识），保留上游源码与依赖真实名称。
4. **证据分级**：`一致/部分实现/仅有底层能力/缺失/设计不同/待运行验收` 是源码级判断，不等于运行或视觉验收通过。
5. **单目录可执行**：每个功能档案独立成任务，实施前必须给出 UI owner、落盘输入、资源 owner、测试与视觉证据。

## 刷新流程

```powershell
# 1) 确认上游新 HEAD（需要代理可达 github.com）
git -C samples/.cache/orca fetch origin main --depth 200
git -C samples/.cache/orca rev-parse origin/main

# 2) 用新 commit 重拉 pinned 样本（ORCA_UPSTREAM_COMMIT 或第三参数）
node scripts/fetch-reference.mjs exports/pinned-new.txt <sha>

# 3) 上游路径漂移时：git ls-tree 对比后跑 scripts/apply-remap.mjs 重映射 features.mjs

# 4) 重建档案与基线（commit 经环境变量传入）
$env:ORCA_UPSTREAM_COMMIT='<sha>'; node scripts/build-docs.mjs

# 5) 校验
pnpm exec tsx scripts/verify-docs.ts
```

细节与本轮命令收据见 [验证记录](docs/验证记录.md)。
