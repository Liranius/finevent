---
title: Codex checkpoint - 2026-11-26T11-06-45Z - 日程详情已提交与日历浏览待真机验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-26-t11-06-45-z-日程详情已提交与日历浏览待真机验收
status: open
project: finevent
started: '2026-11-26T11:06:45Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-26T11-06-45Z - 日程详情已提交与日历浏览待真机验收

## Summary

日程详情已按维护者反馈收尾并提交，财经日历的月历、议程和跨报道返回已在试点预览中可用，等待小米真机验收。

## Story

项目转向 Varlet 是为了优先使用现成控件。维护者已验收日程详情排版、相关报道与修订弹层，最后要求移除只为对齐样式而加在标题上方的标签。日程状态保留在时间行，已验收工作独立提交。

下一步选择财经日历浏览，以完成此前依赖日历入口的跨页验收。手机默认显示议程，桌面默认显示月历及所选日的事件。日期与分组复用 `apps/web/src/calendar.ts`。选中事件时将月份、日期、类别、视图和事件行位置保存在当前浏览器历史条目，返回原页时恢复焦点与位置。

## Working State

本地分支 `codex/varlet-reader-pilot` 的 HEAD 为 `1a6dc6a47e65589953dd2119e67298eedc566ee1`，提交内容是已验收的日程详情。日历浏览仍在工作区，新增的 `apps/web/src/varlet-reader/CalendarReader.vue` 尚未跟踪。当前分支无拉取请求。HTTPS 预览进程、演示数据库和构建目录均为本地状态。验收样例来自 `apps/server/testdata/varlet-preview/reading.go`。

## Changed Files

- `apps/web/src/varlet-reader/LinkedEventReader.vue`、`apps/web/src/varlet-reader/ReportPanel.vue` 及关联组件属于已提交的详情工作。
- 当前工作区通过 `apps/web/src/varlet-reader/PilotApp.vue`、`apps/web/src/varlet-reader/main.ts`、`apps/web/src/varlet-reader/CalendarReader.vue`、`apps/web/src/varlet-reader/reader.css` 接入日历浏览及一级导航。
- `apps/web/vite.pilot.config.ts` 和 `deploy/finevent.nginx.conf` 识别日历的 History 地址。`apps/web/e2e/reader.spec.ts` 覆盖跨月筛选、两级返回和刷新。

## Verification

格式、构建和知识检查通过。Lint 有一项已有的跳过测试警告。单元测试 79 项、试点浏览器测试 55 项、正式入口 Chromium 测试 68 项通过。桌面和触摸浏览器在真实预览中读完关联报道后回到原事件行，纵向位置偏差均为零。另已验证直接打开日历、刷新、修订弹层动画与深色窄屏。新日历的真机验收仍待维护者操作。

## References

- 仓库 `finevent`，本地提交 `1a6dc6a`，前序提交 `6936cc1`。
- 设计依据见 `DESIGN.md` 的财经日历与返回约定。迁移和验收范围见 `docs/implementation-status.md`，入口见 `README.md`。

## Observations

- [result] 日程标题移除了装饰标签，预定、取消和改期等状态随时间显示。
- [result] 在 11 月的「其他事件」中，演示日程「信贷资料核对」关联到报道「降准观察」，可复验完整往返。
- [next_step] 在小米真机从筛选后的日程进入关联报道，再逐级返回，检查日期、筛选和原事件行是否恢复。

## Relations

- continues [[Codex checkpoint - 2026-11-26T08-58-59Z - 手机报道详情顶栏与搜索返回]]
