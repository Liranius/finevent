---
title: Codex checkpoint - 2026-11-26T12-39-26Z - 周日起始的事件月历与手机变体底栏
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-26-t12-39-26-z-周日起始的事件月历与手机变体底栏
status: open
project: finevent
started: '2026-11-26T12:39:26Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-26T12-39-26Z - 周日起始的事件月历与手机变体底栏

## Summary

财经日历预览已支持从周日开头的月格直接浏览事件。手机底栏已启用 Varlet 变体，日程条目采用报道详情的阅读层级。

## Story

重构优先采用 Varlet 的公开组件。给浏览月历套日期选择器，再提供有日程的日期索引，读者需要另外查找事件。维护者确认这里可以自定义，并指定按定稿原型组织月格、周日在前。日期格显示当天前两项和其余数量，点击后在同一页阅读当天完整议程。跨日事件出现在覆盖的每个日期。小屏给标题留空间，类别与取消状态可以在议程读全。手机一级底栏直接启用组件的 `variant`。

## Working State

分支 `codex/varlet-reader-pilot` 当前本地提交为 `1a6dc6a47e65589953dd2119e67298eedc566ee1`。GitHub 未找到该提交或此分支的拉取请求。新版日历与上一阶段的日历入口均在未提交的工作区。预览服务、演示数据库和验收脚本位于本地环境。恢复时先核对工作区和运行中的预览。

## Changed Files

- `DESIGN.md` 与 `docs/implementation-status.md` 记录月历呈现、组件边界和真机验收状态。原型为 `docs/design/prototype/public/ui.js`。
- `apps/web/src/varlet-reader/CalendarReader.vue`、`PilotApp.vue`、`reader.css` 和 `main.ts` 位于同一试点入口。共享的 `apps/web/src/calendar.ts` 接受周起点与周数选项，保留正式入口的默认值。
- `apps/web/e2e/reader.spec.ts` 与 `apps/web/src/components/__tests__/calendar.spec.ts` 覆盖选日、周数、跨月、事件筛选与返回恢复。预览事件和来源原文在 `apps/server/testdata/varlet-preview/`，可以用 `-calendar-only` 向已有预览增补日程。

## Verification

`pnpm ci:format`、`pnpm ci:lint` 和构建通过，Lint 仍报告一条已有的跳过测试警告。单测 82 项、试点浏览器测试 55 项、正式入口浏览器测试 68 项通过。Go 预览数据包可编译，日历后端测试在允许回环 HTTP 的环境中通过。局域网预览已核对资源清单及演示来源原文。手机尺寸和桌面浏览器均验证从原事件打开相关报道并返回原位置；320 像素深色视图已验证可选日、查看三项事件与底栏，无横向溢出。小米真机仍待维护者操作。

## Observations

- [decision] 月历日期格承担事件预览，周日为第一列。其余日期表单继续采用 Varlet DateInput。
- [result] 预览中的 2026-11-26 有基金申购窗口、宏观数据简报和已取消的政策说明会，可以验收单格溢出、跨日、取消三种情况。
- [next_step] 在小米预览打开财经日历，保留全部事件筛选，切到月历并选 2026-11-26，验收底栏、月格和当日三项事件的阅读效果。

## Relations

- continues [[Codex checkpoint - 2026-11-26T11-06-45Z - 日程详情已提交与日历浏览待真机验收]]
- implements [[财经日历月视图在日期格内展示事件]]
