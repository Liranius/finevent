---
title: Codex checkpoint - 2026-11-28T14-00-11Z - 手机事件日历交互待真机验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-28-t14-00-11-z-手机事件日历交互待真机验收
status: open
project: finevent
started: '2026-11-28T14:00:11Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-28T14-00-11Z - 手机事件日历交互待真机验收

## Summary

手工补录和编辑获维护者验收后，手机财经日历已按反馈更新，最终预览资源版本为 `0303a42ed95ab389`。

## Story

Varlet 迁移以默认控件降低维护成本。手机现在通过等宽的「事件」「月历」Tab 横滑，事件列表按北京时间倒序，只对有事件的日期分组。快照提示用于告知覆盖情况，按当前浏览器持久保存关闭状态，来源或有效快照变化时重新提示。手工和基金事件可通过列表菜单或详情右侧的编辑按钮进入小尺寸 VarForm。产品界面统一使用「事件」，三条内置样例的新标题通过预览 API 保存为修订。

浏览器回归发现，Varlet 横滑面板首次测宽和滚动容器的横向滚动都会影响定位。面板初始化时提供稳定宽度，限制横滑轨道的额外滚动，以恢复返回前的条目位置，并在滑动中点「今天」后完整显示一周七列。

## Working State

分支为 `codex/varlet-reader-pilot`，本地基点为 `1a6dc6a47e65589953dd2119e67298eedc566ee1`。当前有跨阶段未提交及未跟踪的实现与决策笔记，基点提交不包含这些工作。预览进程和 `.validation/varlet-reader/` 下的构建及演示数据属于机器本地状态。当前分支没有关联的拉取请求。

## Changed Files

- `DESIGN.md` 记录手机事件列表、月历及项目用语。月格方案见 `docs/knowledge/codex/decisions/财经日历月视图在日期格内展示事件.md`。
- `apps/web/src/varlet-reader/CalendarReader.vue`、`CalendarEditPanel.vue`、`LinkedEventReader.vue` 与同目录的 `reader.css` 实现视图、表单、详情与交互。顶栏入口在 `apps/web/src/varlet-reader/PilotApp.vue`。
- `apps/web/e2e/reader.spec.ts` 覆盖触摸、编辑、快照提示和阅读位置。`apps/server/internal/probe/reminders.go` 和同目录的 `reminders_test.go` 保留已有提醒的投递标识。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`（84 项）、`pnpm test:e2e`（68 项，含正式构建）、`pnpm test:e2e:pilot`（64 项，含试点构建）、`pnpm test:go` 与 `git diff --check` 已通过。Lint 保有一项既有测试标注警告。已用窄屏触控与桌面浏览器访问更新后的 HTTPS 预览，核对资源版本，实际操作横滑、关闭提示、菜单编辑、系统返回、表单校验及只读详情。维护者对本轮改动的小米验收待完成。

## Observations

- [decision] 日期相同的事件先列有明确时刻的条目，按时刻从晚到早排列，仅有日期的条目随后。
- [decision] 事件删除按维护者要求留给后续；提醒通知改为新用语，既有投递标识继续用于去重。
- [next_step] 在小米真机验证横滑后点「今天」、快照提示关闭后刷新，以及从三点菜单编辑再返回原行。

## Relations

- continues [[Codex checkpoint - 2026-11-28T10-32-42Z - 日程来源与历史 ICS 待小米验收]]
- relates_to [[财经日历月视图在日期格内展示事件]]
