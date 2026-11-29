---
title: Codex checkpoint - 2026-11-27T15-42-10Z - 日程改期与取消待小米验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-27-t15-42-10-z-日程改期与取消待小米验收
status: open
project: finevent
started: '2026-11-27T15:42:10Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-27T15-42-10Z - 日程改期与取消待小米验收

## Summary

日历列表和详情已能读到同一条日程的改期、取消与历史修订，局域网预览已恢复验收起点。

## Story

Varlet 重构先打通了报道阅读与关联日程，再迁移财经日历。维护者在小米确认了月历、议程和「今天」Chip，这次希望在日程内容变化时仍能继续阅读。列表和详情在前台每 30 秒检查一次，切回前台时立即检查。读者留在列表时保持当前选日与位置；从详情返回时，通过打开的事件 ID 找回同一行，必要时切到新日期或新月份。一级导航记住月份、选日、视图和类别。议程的今天分组没有新开始的事件时使用准确的空态文案。

## Working State

分支 `codex/varlet-reader-pilot` 的本地基点为 `1a6dc6a47e65589953dd2119e67298eedc566ee1`，未推送，无对应拉取请求。本次与先前日历、主题改动一起保存在未提交工作区。演示控制页、预览数据与正在运行的进程属于本机临时状态。控制程序通过日历服务的版本机制更新单个固定样本。重新启动的方法见 `docs/implementation-status.md`。

## Changed Files

- `apps/web/src/varlet-reader/use-calendar-refresh.ts`、`CalendarReader.vue`、`LinkedEventReader.vue` 和 `PilotApp.vue` 负责前台更新、返回与导航状态，组件均位于同一目录。
- `apps/server/testdata/varlet-preview/calendar_updates.go`、`apps/server/testdata/varlet-preview/main.go` 和 `apps/server/testdata/varlet-preview/demo-calendar.txt` 提供可复位的演示。
- `apps/web/e2e/reader.spec.ts` 覆盖底栏切换、跨日及跨月改期、取消和更新失败时保留内容。`DESIGN.md` 与 `docs/implementation-status.md` 记录阅读行为及验收入口。

## Verification

格式、Lint、构建、84 项单测和 58 项试点浏览器用例通过。Lint 保留一条已有的跳过测试警告。Go 日历测试通过。在实际 HTTPS 预览中操作两端后，手机尺寸的 Chrome 约 30 秒看到改期，桌面列表读到相同状态；取消后查看历史修订再返回，保留类别、日期、焦点和原行位置。演示已恢复为 2026-11-28 09:30 已确认，本次小米真机操作待维护者验收。

## References

仓库 `finevent`，分支 `codex/varlet-reader-pilot`。复核本次实现时对照本地 Git 基点与工作区差异，旧版参考 `apps/web/src/components/CalendarWorkspace.vue`。

## Observations

- [result] 控制页可将「日程更新演示：资料发布会」从 28 日 09:30 改到 29 日 14:00，随后取消或恢复。读者通过预览的正常日历接口查看变化。
- [decision] 列表自动更新保持读者当前选日，从详情返回则按事件标识跟随改期后的同一条日程。
- [next_step] 维护者用小米验证改期和取消后详情、列表及系统返回的阅读位置。

## Relations

- continues [[Codex checkpoint - 2026-11-26T17-08-36Z - Chrome 明暗主题小米预览待验收]]
