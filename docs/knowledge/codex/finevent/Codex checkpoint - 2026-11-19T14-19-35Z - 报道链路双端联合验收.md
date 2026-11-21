---
title: Codex checkpoint - 2026-11-19T14-19-35Z - 报道链路双端联合验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-19-t14-19-35-z-报道链路双端联合验收
status: open
project: finevent
started: '2026-11-19T14:19:35Z'
capture: deliberate
agent: codex
trigger: post-compaction
repository: finevent
branch: main
git_sha: ab571df2529bed8021aa7d42e3aa50603892dfda
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-19T14-19-35Z - 报道链路双端联合验收

## Summary

报道链路的共用接口、全部与重要栏目、独立搜索和详情换篇已经可以在同一构建联合验收。

## Story

维护者已确认第 2 步中途的真机里程碑通过，随后要求按接口、列表、搜索、阅读的顺序完成后半段，再对照定稿。列表以来源文本生成展示标题与摘录，命中总数和分页共用筛选及最大报道 ID。两个栏目保留各自的阅读位置，搜索从全量留存中查询，结果条件写进地址。连续换篇复用详情历史记录，返回后定位到最初打开的报道。WebKit 触摸返回曾选中视口上方另一条报道，已修复离开列表时的重复保存并复验。

## Working State

工作树基线为 `main@ab571df2529bed8021aa7d42e3aa50603892dfda`，比 `origin/main@6003e91` 领先一个本地提交，当前分支没有关联 PR。报道改动尚在工作树中，与先前共用布局、控件小样和迁移文档的未提交改动并存。隔离数据、预览进程和两端对照图位于本机验收环境，`.validation/ui-step2/` 中的文件受忽略规则管理。预缓存版本为 `7802038b4437a28f`。

## Changed Files

- `apps/server/internal/probe/news_store.go`、`apps/server/internal/probe/news_http.go`、`apps/server/internal/probe/news_test.go` 定义查询与兼容性覆盖。
- `apps/web/src/components/NewsWorkspace.vue`、新文件 `apps/web/src/components/ReportSearch.vue` 和 `apps/web/src/news-search.ts` 负责列表、搜索、分页与阅读定位。
- `apps/web/src/components/AnalysisResult.vue` 和新文件 `apps/web/src/components/QuotedText.vue` 处理正文与冻结证据定位。搜索路由见 `apps/web/src/router.ts`，浏览器回归见 `e2e/news.spec.ts`、`e2e/ai.spec.ts`。

## Verification

`pnpm test:go`、`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`（76 项）和 `pnpm test:e2e`（66 项 Chromium，包含类型检查、生产构建）通过。同一批 60 篇真实快讯在桌面 Chromium、Android 触摸模拟及 iPhone WebKit 模拟中分页、换篇、返回后偏移均为零，两种手机模拟均核对了 0/34px 底部安全区及末行点按。另用真实跨日和上游仅标题记录核对行高。当前构建的物理设备验收由维护者进行。

## References

`DESIGN.md`、`docs/design/prototype/`、`docs/news-api.md`、`docs/implementation-status.md`。本地改动基点为 `ab571df`。

## Observations

- [decision] 两个栏目默认覆盖全部留存。重复标题和正文的快讯以首句做列表标题、余文做摘要，详情保留完整来源文本。
- [result] 正式配图待确认；本次桌面与手机保留文本版式。
- [next_step] 维护者对照设计稿逐页核对当前预览，重点在 Android 主屏 PWA 复测手势、末行点按和系统返回，在 iPhone 核对安全区与阅读返回。

## Relations

- continues [[Codex checkpoint - 2026-11-19T12-37-20Z - 报道链路实施方案与 Android 真机验收条件]]
- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
