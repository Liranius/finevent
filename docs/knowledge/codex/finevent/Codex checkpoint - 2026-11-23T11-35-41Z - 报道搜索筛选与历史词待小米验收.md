---
title: Codex checkpoint - 2026-11-23T11-35-41Z - 报道搜索筛选与历史词待小米验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-23-t11-35-41-z-报道搜索筛选与历史词待小米验收
status: open
project: finevent
started: '2026-11-23T11:35:41Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 82037a8fec6a1b4cf42a8c5816344a633b119686
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-23T11-35-41Z - 报道搜索筛选与历史词待小米验收

## Summary

报道搜索已可从键盘直接提交，在同一日期控件选择范围，聚焦时点选历史词或长按确认删除。小米预览已更新，真机验收待维护者进行。

## Story

这次重构用 Varlet 接续已暂停的旧界面，目标是减少组件二次开发，同时保住报道阅读位置和返回行为。上一次交接后，报道详情的调用费用转入独立 Popup，解读和正文重试改为行内操作。详情交互收尾及推迟到报道刷新或日历阶段的工作已记在 `docs/implementation-status.md`。

维护者随后要求独立搜索页与列表页的输入框纵向对齐，简化提交方式，并把最近关键词收到下拉列表。两端共用填充式小尺寸 Input 和放大镜，聚焦时占位文字保持原色，100 字限制继续生效。用户用键盘搜索键或回车提交，手机保留框外返回。筛选首四项按两列排列，下接首次记录日期范围和排序。库内 AutoComplete 会自行生成选项，没有供应用绑定逐项长按的插槽，因此保留现有 Input，组合 MenuSelect、MenuOption 和 Dialog。点词提交，长按进入确认，键盘可用方向键选择后按 Delete。

## Working State

本地分支 `codex/varlet-reader-pilot`，搜索页实现提交 `82037a8fec6a1b4cf42a8c5816344a633b119686`。创建本交接前工作区干净，远端未查到该提交及分支 PR。预览构建和运行中的服务属于本机临时状态，恢复入口见 `docs/implementation-status.md`。验收从应用路径 `/finevent/news` 开始。

## Changed Files

`apps/web/src/varlet-reader/ReportSearchField.vue` 负责两页共用的输入外观、清空和中文组词。`apps/web/src/varlet-reader/RecentSearchField.vue` 组合历史菜单和删除确认。`apps/web/src/varlet-reader/PilotSearch.vue`、`apps/web/src/varlet-reader/PilotSearchSelect.vue` 和 `apps/web/src/varlet-reader/reader.css` 处理范围草稿、填充筛选及两端布局。当前约定见 `DESIGN.md` 的报道搜索段落。

## Verification

`pnpm ci:format`、`git diff --check` 通过。`pnpm ci:lint` 通过，保留一条正式入口既有的跳过测试注记。`pnpm test:unit` 79 项、`pnpm test:e2e:pilot` 34 项、`pnpm test:e2e` 68 项通过。搜索浏览器用例位于 `apps/web/e2e/reader.spec.ts`，覆盖输入限制、日期倒序、返回原阅读位置、触摸长按取消与删除、系统返回和清空历史。在更新后的局域网预览，以桌面日间和窄屏暗色浏览器实测搜索框位置与占位文字颜色、下拉列表、四项筛选排列、日历选取和仅含结束日期的直达链接。

## Observations

- [decision] 这组交互约定适用于 Varlet 报道搜索页。筛选展开或条件生效时，按钮均保持高亮。
- [result] DateInput 手输倒序日期后离开字段仍保留原文，提交时返回日期框。长按松手后确认对话框继续等待选择。
- [next_step] 在小米上从列表搜索「降准」，再进入搜索页验收最近词的短按、长按删除，以及高级筛选中的日期范围和提交。

## Relations

- continues [[Codex checkpoint - 2026-11-22T16-18-18Z - 报道详情对照与关联菜单待真机复验]]
