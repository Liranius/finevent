---
title: Codex checkpoint - 2026-11-29T07-26-19Z - 基金公告录入待小米验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-29-t07-26-19-z-基金公告录入待小米验收
status: open
project: finevent
started: '2026-11-29T07:26:19Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1a6dc6a47e65589953dd2119e67298eedc566ee1
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-29T07-26-19Z - 基金公告录入待小米验收

## Summary

财经日历的加号菜单已接入基金公告录入。可用演示基金 960218 验收从提取草稿到开放首日定位的完整操作。

## Story

维护者已验收事件月历的选中和跨月样式，随后选择先迁移基金公告录入。录入沿用既有服务端提取规则和草稿存储。读者退出后可以重新打开待确认草稿，在核对面板对照留存的正文与可编辑字段。勾选核对声明并确认后，日历定位到该事件的开放首日。

## Working State

分支上有此前日历开发和本次基金入口的未提交修改。元数据中的 SHA 是本地基线，新表单与面板尚未纳入 Git。预览服务和测试库属于本地运行状态。供维护者验收的青禾公告在 `apps/server/testdata/varlet-preview/demo-fund-announcement.txt`，开放日期为 2026-12-02 至 2026-12-04；独立的联调基金 990219 位于 2027-01-06。

## References

- `apps/web/src/varlet-reader/FundAnnouncementPanels.vue` 负责公告留存、草稿找回和原文核对。
- `apps/web/src/varlet-reader/CalendarEventForm.vue` 复用手工事件表单，`apps/web/src/varlet-reader/CalendarReader.vue` 负责入历定位。
- `apps/web/e2e/reader.spec.ts` 覆盖草稿退出找回、日期、原文、确认与重复打开。
- `docs/implementation-status.md` 记录待验收场景。分支为 `codex/varlet-reader-pilot`，本地基线为 `1a6dc6a47e65589953dd2119e67298eedc566ee1`。

## Verification

格式、Lint、构建、84 项单测及 69 项试点浏览器测试通过。交付用直达地址另有键盘和触摸两项定向回归。测试预览中已用独立浏览器会话找回同一草稿，打开原文、确认、定位，并从事件详情返回。桌面和窄屏都已核对入口与最终预览版本。

## Observations

- [result] 提取后草稿可在另一浏览器找回，确认后移出待确认列表。
- [next_step] 在小米上用青禾演示公告走完录入，核对 2026-12-02 的新事件。

## Relations

- continues [[Codex checkpoint - 2026-11-28T16-35-21Z - 事件月历条目与编辑入口验收进度]]
