---
title: Codex checkpoint - 2026-11-22T13-10-19Z - 引用弹层滑入修复待小米复验
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-22-t13-10-19-z-引用弹层滑入修复待小米复验
status: open
project: finevent
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 6bc0d401d9467ea889c978a64f81a25e0f557981
started: '2026-11-22T13:10:19Z'
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-22T13-10-19Z - 引用弹层滑入修复待小米复验

## Summary

点报道 AI 解读中的编号可平滑打开完整引用快照，小米预览已更新，等待真机复验。

## Story

报道试点使用 Varlet 默认组件以减少定制。提交 `19a548c` 已统一正文、外部引用和文末入口。维护者随后发现点编号时弹层滑入抖动，并要求给「不确定因素」的无标题提示加感叹号。窄屏逐帧对照发现，从文末打开时外层滚动量为零，从编号打开时 `scrollIntoView` 把外层也滚动了 437 像素，弹层第一帧已到终点。

`apps/web/src/varlet-reader/ReportPanel.vue` 现在只按正文内部的布局位置定位引文或来源标题，再聚焦目标。Varlet 继续控制整个弹层的进出动画。感叹号使用 Varlet 的 `alert-circle-outline`，沿用信息提示的色彩和间距。

## Working State

修复已存于本地分支 `codex/varlet-reader-pilot` 的提交 `6bc0d401d9467ea889c978a64f81a25e0f557981`。GitHub 上没有该分支打开的 PR。手机预览属于本机运行状态，重建命令见 `docs/implementation-status.md` 的报道试点说明。验收样例为 `/finevent/news/61`。

## Changed Files

弹层与图标见 `apps/web/src/varlet-reader/ReportPanel.vue`、`apps/web/src/varlet-reader/ReportAnalysis.vue` 和 `apps/web/src/varlet-reader/reader.css`。窄屏动效回归在 `apps/web/e2e/reader.spec.ts`。适用范围和预览状态分别见 `DESIGN.md` 与 `docs/implementation-status.md`。

## Verification

同一条触摸回归在旧构建测到弹层外层滚动 267 像素。新预览在浏览器竖屏、横屏和桌面逐帧检查了编号、来源标题及文末入口。各入口的外层滚动量均为零，引文或来源获得焦点，关闭后回到原入口的阅读位置。日间与夜间均已核对感叹号。

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`（79 项）、`pnpm test:e2e:pilot`（31 项）通过。正式版 `pnpm test:e2e` 首次有一项旧桌面报道修订用例超时，单独重跑全套 68 项通过。知识关联检查没有发现缺失来源或待补链接。

## Observations

- [result] 竖屏点击编号时弹层从屏幕底部起步，横屏打开长快照时仍能直接读到目标引文。
- [decision] 本次感叹号用于报道 AI 解读中的不确定因素提示。
- [next_step] 在小米上打开《降准观察》，核对无标题提示图标、两个编号的滑入动效及系统返回后的阅读位置。

## Relations

- continues [[Codex checkpoint - 2026-11-22T12-02-23Z - 报道 AI 解读折叠待小米验收]]
