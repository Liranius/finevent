---
title: Codex checkpoint - 2026-11-28T10-32-42Z - 日程来源与历史 ICS 待小米验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-28-t10-32-42-z-日程来源与历史-ics-待小米验收
status: open
project: finevent
started: '2026-11-28T10:32:42Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-28T10-32-42Z - 日程来源与历史 ICS 待小米验收

## Summary

财经日历已能在手机预览中核对日程来源，下载当前文件，也能取回改期前的原始 ICS。

## Story

为降低组件定制成本，项目按阅读流程逐步迁移到 Varlet。维护者已经在小米验收日历浏览、改期与取消提醒，这次要求读者能够判断日期依据、核对发布机构并追溯历史。月历和议程沿用正式入口的统计口径，汇总所有来源中仍依赖官方快照的条目。日程详情按来源展示原始时区、时刻或日期范围、采集与核对时间以及可用链接。每次修订都从该版留存的来源记录取文件。

## Working State

仓库 `finevent`，分支 `codex/varlet-reader-pilot`，本地未推送基点 `1a6dc6a47e65589953dd2119e67298eedc566ee1`，未找到对应拉取请求。来源功能与已有日历、主题修改仍在未提交工作区。预览进程、数据库和构建产物都是本机临时状态。使用已有预览库可重放 `go -C apps/server run ./testdata/varlet-preview -calendar-sources-demo`。此次重放后发布会仍恰好有两版。

## Changed Files

- `apps/web/src/calendar.ts`、`apps/web/src/components/CalendarWorkspace.vue` 和 `apps/web/src/varlet-reader/CalendarReader.vue` 共用有效快照计数。
- `apps/web/src/varlet-reader/CalendarSourceInfo.vue` 和 `apps/web/src/varlet-reader/LinkedEventReader.vue` 展示详情与历史版本的来源。
- `apps/web/vite.pilot.config.ts` 转发同源只读附件下载，`apps/web/e2e/reader.spec.ts` 覆盖快照计数与版本下载。
- `apps/server/testdata/varlet-preview/calendar_sources.go` 与 `apps/server/testdata/varlet-preview/main.go` 安装官方原文、日程摘录、纽约联储补充来源和两版 ICS。

## Verification

格式、Lint、类型检查、构建和 84 项单测通过。正式入口 Chromium 68 项通过，试点 59 项通过。日历 Go 测试和相关 API 测试通过。窄屏触摸与桌面键盘均从局域网 HTTPS 预览实际下载国家统计局原文、美国劳工统计局表格摘录及现行、旧版 ICS，四个文件的 SHA-256 均与来源记录相符。真实小米上的本轮验收仍待维护者进行。

## References

验收范围与演示重建方式见 `docs/implementation-status.md`。来源端点和更新限制见 `docs/calendar-api.md` 与 `DESIGN.md`。

## Observations

- [result] 当前预览库有 58 条日程沿用官方快照，手动导入的 ICS 单独显示。演示发布会当前文件为纽约时间 09:30，历史第 1 版为 08:30。
- [next_step] 在小米真机核对列表计数、官方入口和两版 ICS 下载。

## Relations

- continues [[Codex checkpoint - 2026-11-27T15-42-10Z - 日程改期与取消待小米验收]]
