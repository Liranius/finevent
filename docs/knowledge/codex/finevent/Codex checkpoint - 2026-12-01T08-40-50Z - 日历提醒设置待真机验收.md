---
title: Codex checkpoint - 2026-12-01T08-40-50Z - 日历提醒设置待真机验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-12-01-t08-40-50-z-日历提醒设置待真机验收
status: open
project: finevent
started: '2026-12-01T08:40:50Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 7e22b89ff26991240ab2054ea4f7f56e28da3230
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-12-01T08-40-50Z - 日历提醒设置待真机验收

## Summary

日历提醒设置已接入 Varlet 试点。预览中选择「演示平板」即可对照同一事件的两条计划，页面与实际手机送达待维护者验收。

## Story

报道和日历通过阶段验收后，设置按模块迁移。维护者已验收报道推送设备管理及连接设备时的名称查重，授权继续下一项。按设置目录和旧页的顺序，本次接入全局日历提醒。日期事件按北京时间 09:00 提醒，有具体时刻的事件使用小时和分钟两档提前量。选择设备、调整关注范围和提前量沿用报道推送的 500 毫秒合并保存。关闭自动提醒仍可查看事件提醒记录。

待发送计划和单独设置的事件可打开详情。桌面键盘和窄屏触摸测试发现，返回折叠区时控件尚未显现会丢失焦点。现在待条目显现后再恢复焦点。从事件详情打开设置也能回到该事件。

## Working State

仓库 `finevent`，分支 `codex/varlet-reader-pilot`，本地提交 `7e22b89ff26991240ab2054ea4f7f56e28da3230`。远端核查未找到对应提交或此分支的 PR。新页面和相关更改与前几批验收结果均在未提交工作区，恢复前核对工作区差异。

预览入口为 `/finevent/calendar/reminders`。忽略目录 `.validation/varlet-reader/` 的本地预览库包含演示平板和已单独关注的「演示 · 日历提醒时间核对」。样例、预览进程与截图只在当前工作副本。实测完成后已恢复原来的暂停状态和接收设备选择。真机系统通知送达仍待复验。

## Changed Files

- `apps/web/src/varlet-reader/CalendarReminderPreferences.vue` 实现提醒表单、计划、刷新和详情往返。
- `apps/web/src/varlet-reader/SettingsDevices.vue` 与 `apps/web/src/varlet-reader/use-settings-write-queue.ts` 供报道推送和日历提醒共用。
- `apps/web/src/varlet-reader/ReaderSettings.vue`、`apps/web/src/varlet-reader/EventFollow.vue`、`apps/web/src/workspace-navigation.ts` 连接目录、原事件及历史记录。
- `apps/web/e2e/reader.spec.ts` 覆盖暂停、校验、保存重试、计划与历史往返。`apps/web/vite.pilot.config.ts` 和 `deploy/finevent.nginx.conf` 提供独立页面地址。

## Verification

`pnpm ci:format`、`pnpm ci:lint` 与 `git diff --check` 通过，Lint 有一条既有跳过测试警告。`pnpm test:unit` 通过 84 项。`pnpm test:e2e` 含正式构建，通过 69 项。`pnpm test:e2e:pilot` 含类型检查和试点构建，通过 99 项。最后的模板及文案调整重建后，两种通知设置的键盘和触摸流程再通过 4 项定向检查。Linux 下运行 `deploy/test_web_release.py` 三项均通过，包括实际 Nginx 路由。知识关联检查基线为 `7e22b89`。

本地 HTTPS 预览中使用桌面亮色和窄屏暗色各实际保存一次提前量，读取到演示事件的两条服务端提醒计划，并核对了事件往返焦点。没有向真实设备试发通知。

## References

- [仓库说明](../../../../README.md)
- [迁移状态](../../../implementation-status.md)
- [交互约定](../../../../DESIGN.md)

## Observations

- [result] 报道推送设备名称查重已验收，日历提醒设置已达到可在真机操作的阶段。
- [decision] 日历提醒复用已验收的设备管理和自动保存交互，计划由既有提醒接口计算。
- [next_step] 在手机预览启用提醒并选择演示平板，核对提前量、事件往返与暂停后的历史入口。

## Relations

- continues [[Codex checkpoint - 2026-11-30T16-21-08Z - 报道推送设备管理待实操复验]]
- relates_to [[通知设备按停用原因恢复并保留投递历史]]
