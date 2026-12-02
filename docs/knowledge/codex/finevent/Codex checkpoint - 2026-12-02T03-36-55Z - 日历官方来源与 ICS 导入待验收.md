---
title: Codex checkpoint - 2026-12-02T03-36-55Z - 日历官方来源与 ICS 导入待验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-12-02-t03-36-55-z-日历官方来源与-ics-导入待验收
status: open
project: finevent
started: '2026-12-02T03:36:55Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 7e22b89ff26991240ab2054ea4f7f56e28da3230
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-12-02T03-36-55Z - 日历官方来源与 ICS 导入待验收

## Summary

采集通道与故障记录已通过验收，Varlet 试点新增「日历官方来源」，可核对发布机构的同步状态与生效快照，也可在同一页预览并确认导入 BLS 日历文件。

## Story

设置模块按旧版目录逐项迁移，使用者已接受通道列表恢复原布局、保留 Varlet 提示，以及折叠标题的整行矩形高亮。本次进入来源状态分组的最后一页。读者可以从设置进入，也可以点财经日历的快照提示查看依据，再回到原月份、视图和阅读位置。

来源详情分别显示自动同步的最近结果和正在生效的快照。手动导入保留来源、时间和原文件，主源最近一次同步失败仍可单独核对。BLS 文件与正式入口共用导入逻辑。选择文件后先预览具体变更，确认时若服务端记录已变化，可用原文件重新预览。验收样例只有一条虚构日程。

## Working State

仓库 `finevent` 的分支为 `codex/varlet-reader-pilot`，本地 HEAD 为 `7e22b89ff26991240ab2054ea4f7f56e28da3230`。核对时远端查不到该提交，分支也没有关联 PR。各阶段变更仍在同一未提交工作区，包含未跟踪文件。演示数据库、预览进程和 `.validation/varlet-reader/` 中的截图均属于本地临时状态。实操后已放弃样例预览，保留首次确认导入的验收条件。

## Changed Files

- `apps/web/src/varlet-reader/CalendarOfficialSources.vue`、`CalendarICSImport.vue`（同目录）与 `apps/web/src/use-bls-calendar-import.ts` 实现来源查询、文件预览和确认。正式入口 `apps/web/src/components/BLSCalendarImport.vue` 复用相同的导入逻辑。
- `apps/web/src/varlet-reader/SettingsSourceList.vue` 统一来源折叠标题的交互，`apps/web/src/varlet-reader/NewsChannelStatus.vue` 保留从历史返回时展开项的位置与焦点。
- `apps/web/src/varlet-reader/ReaderSettings.vue`、`apps/web/src/varlet-reader/CalendarReader.vue`、`apps/web/src/varlet-reader/main.ts` 与 `apps/web/src/workspace-navigation.ts` 负责设置入口、快照提示与返回。
- `apps/web/vite.pilot.config.ts`、`deploy/finevent.nginx.conf` 和 `deploy/test_web_release.py` 包含直达路由与验证。`apps/web/e2e/reader.spec.ts` 覆盖完整交互，演示文件在 `apps/server/testdata/varlet-preview/demo-bls-calendar.ics`。

## Verification

`pnpm ci:format`、`pnpm build` 和 `git diff --check` 通过。`pnpm ci:lint` 通过，保留 `e2e/news.spec.ts` 中已有的一条条件跳过警告。`pnpm test:unit` 通过 84 项，`pnpm test:e2e` 通过 69 项，`pnpm test:e2e:pilot` 通过 106 项。实际 Nginx 发布测试通过 3 项，采集通道键盘返回位置回归另连续通过 5 次。

桌面亮色与手机宽度暗色均通过真实演示接口下载快照、预览一条新增日程并放弃。试点自动化另覆盖确认导入、重复文件、预览冲突后重试与加载失败。项目知识关联检查无警告。

## References

- `DESIGN.md` 记录主源健康与导入记录的展示约定。
- `docs/implementation-status.md` 标注采集通道已验收、日历官方来源待验收，并链接验收文件。

## Observations

- [result] 来源状态分组现有采集通道状态、故障与恢复记录、日历官方来源三个独立入口。
- [decision] 延续已确认的来源规则，手动导入能更新快照与日程，自动同步健康仅由主源检查结果决定。
- [next_step] 在试点「日历官方来源」核对快照，再选择样例 ICS，检查一条新增日程的预览、确认导入与重复文件反馈，完成本页阶段验收。

## Relations

- continues [[Codex checkpoint - 2026-12-01T12-06-21Z - 采集通道与独立故障记录待验收]]
