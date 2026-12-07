# Git

English | [中文](git.zh.md)

> 状态（2026-12-07）：`clh-git` 与 `clh-git-local` 已删除——从未挂载，工作区 Git 由 `packages/api/workspace-git` 实现；当前文档见 [docs/subsystems/git.md](../../subsystems/git.md)。下文保留为历史记录。

The `clh-git` package was the read-only Git capability seam. It is a Service Definition: an abstract `GitRuntime` that provides `ctx.git` and owns no implementation. Providers supply repository resolution and the read paths a coding surface needs; consumers such as a sidebar or an AI commit flow read through the same contract instead of shelling out.

## Contract

Four read paths cover the seam. `resolveRepository` maps a working directory to the repository that contains it. `status` returns structured counts rather than porcelain text, so no consumer re-implements a parser. `diff` carries a caller-supplied byte ceiling and reports whether the result was truncated. `log` carries an entry ceiling.

The seam is deliberately narrow. Write operations, publishing, and worktree isolation are separate consumers and providers; they do not widen this contract. Exposing `git status --porcelain` as an API is rejected on purpose: every consumer would then own its own parser and its own bugs.

## Providers

`clh-git-local` is the local-checkout provider. A provider is replaceable: a remote or virtual filesystem that exposes the same read paths serves the same consumers without their knowledge.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
