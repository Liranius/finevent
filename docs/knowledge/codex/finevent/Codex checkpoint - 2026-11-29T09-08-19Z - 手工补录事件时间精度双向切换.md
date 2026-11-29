---
title: Codex checkpoint - 2026-11-29T09-08-19Z - 手工补录事件时间精度双向切换
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-29-t09-08-19-z-手工补录事件时间精度双向切换
status: open
project: finevent
started: '2026-11-29T09:08:19Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: bb2ebc77427aead9a8909aa1484afe08cab0d89a
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-29T09-08-19Z - 手工补录事件时间精度双向切换

## Summary

手工补录事件已经可以在「仅日期」和「明确时刻」之间反复切换，切回日期时保留有效的开始日和结束日。

## Story

表单曾把时间精度拼入两个日期控件的 Vue key。切换时 Vue 重建了控件，Varlet 内部时间菜单在卸载时访问空的定位实例，开发版随即停止更新。修正后，开始和结束控件各自保持稳定，Varlet 通过已有属性更新类型、格式和输入框标签。

## Working State

仓库 `finevent`，分支 `codex/varlet-reader-pilot`，本地基点 `bb2ebc77427aead9a8909aa1484afe08cab0d89a`。修正和回归用例仍在工作区。事件表单和日历页同时含维护者正在调整的样式和菜单文案。

## Changed Files

- `apps/web/src/varlet-reader/CalendarEventForm.vue` 保留起止控件实例，并在精度变化时更新输入框的无障碍名称。
- `apps/web/e2e/reader.spec.ts` 覆盖桌面键盘与移动端触摸反复切换、跨日输入和浏览器运行时异常。

## Verification

本地开发版在修正前复现了控件卡住，修正后两端均可往返。独立生产预览中的两个新增用例和已有时区用例通过。84 项单测、类型检查、构建和 Lint 通过。本次修正涉及的两个文件通过格式检查。全仓格式检查仍指出 `apps/web/src/varlet-reader/CalendarReader.vue`。完整试点浏览器检查 69 项通过，4 项等待旧菜单名称超时。隔离副本仅把菜单定位改为「补录事件」与「基金公告」后，这四项均通过。

## Observations

- [result] 填写跨日的开始、结束时刻，切回「仅日期」后各自保留所在日期。
- [next_step] 在正在使用的本地日历页面复核手工补录的双向切换。
