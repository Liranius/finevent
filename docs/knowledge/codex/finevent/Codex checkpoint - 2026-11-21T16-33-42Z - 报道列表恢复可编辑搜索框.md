---
title: Codex checkpoint - 2026-11-21T16-33-42Z - 报道列表恢复可编辑搜索框
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-21-t16-33-42-z-报道列表恢复可编辑搜索框
status: open
project: finevent
started: '2026-11-21T16:33:42Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 780a4ecd2221892635c24661cf30ce7172a4103e
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-21T16-33-42Z - 报道列表恢复可编辑搜索框

## Summary

报道列表首屏可直接输入关键词，手机深读时由吸顶栏目的放大镜接替。新版已在局域网预览验证，等小米真机复验。

## Story

维护者用 Varlet 重做报道阅读，希望减少组件二次开发。栏目、搜索和详情换篇已经过分项验收。上一版曾把列表搜索简化为常驻图标，本次按维护者要求恢复顶部宽框与滚动交互，接入现有的 `ReportSearchField.vue`。该组件基于 Varlet Input，支持输入、清空以及中文选词后回车提交。这次试用只涉及报道列表。

首屏输入关键词后直接打开全库搜索结果，空框提交打开独立搜索页。手机滚动到第二页，栏目右侧的放大镜可将未提交的词带入独立搜索页。返回时恢复原栏目、阅读位置和可见搜索入口的焦点。桌面保留顶部可编辑框。

## Working State

`codex/varlet-reader-pilot` 的功能提交为本地 `780a4ec`，提交后工作区干净，分支没有拉取请求。`.validation/varlet-reader/` 中的预览构建、截图及运行中的服务属于本机临时状态。

## References

- `14fe0d5` 保存先前的滚动布局和手机演示数据，`4583d51` 是仅保留常驻图标的对照提交。
- `apps/web/src/varlet-reader/ReportSearchField.vue` 负责输入与提交，`apps/web/src/varlet-reader/PilotReader.vue` 和 `apps/web/src/varlet-reader/reader.css` 管理栏目、滚动与返回。
- `apps/web/src/components/__tests__/report-search-field.spec.ts` 覆盖中文选词，`apps/web/e2e/reader.spec.ts` 覆盖从栏目直接搜索及深读返回。验收边界见 `DESIGN.md` 和 `docs/implementation-status.md`。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`（79 项）、`pnpm test:e2e:pilot`（25 项）、`pnpm test:e2e`（68 项）及 Git 差异检查通过。Lint 有一条已有的条件跳过提示。实际 HTTPS 预览在桌面和 Android 触摸模拟下验证了「降准」搜索、清空、第二页返回位置和正式 CSP，页面使用构建 `f4b2a8434c27fdd7`。

## Observations

- [result] 输入框可直接编辑并提交，中文选词回车与搜索提交由组件区分。
- [next_step] 在小米真机上输入「降准」并用软键盘提交，再从第二页放大镜进入搜索后系统返回，确认输入体验和续读位置。

## Relations

- continues [[Codex checkpoint - 2026-11-21T13-56-44Z - 报道栏目切换已改用 Varlet Tabs]]
