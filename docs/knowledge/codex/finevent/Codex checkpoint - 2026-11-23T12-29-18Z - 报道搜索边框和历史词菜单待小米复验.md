---
title: Codex checkpoint - 2026-11-23T12-29-18Z - 报道搜索边框和历史词菜单待小米复验
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-23-t12-29-18-z-报道搜索边框和历史词菜单待小米复验
status: open
project: finevent
started: '2026-11-23T12:29:18Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 02eb413bb81d996b3cd1909ab1ceac05f04dca13
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-23T12-29-18Z - 报道搜索边框和历史词菜单待小米复验

## Summary

报道搜索页已用边框表示筛选面板展开，历史词与 Select 使用相同的展开动画，桌面每个历史词的删除操作已放回对应行内。

## Story

Varlet 报道试点按实际阅读流程逐步替换旧界面。搜索页此前已能记住关键词，桌面点行末按钮、手机长按都可直接删除单项，清空全部需要确认。维护者复核预览后认为筛选按钮底色难以区分展开状态，历史菜单从左侧出现与旁边的 Select 不一致，删除按钮也应属于对应列表项。本次以单个 Varlet MenuOption 承载关键词和删除按钮。点击整行复用关键词，点击删除会终止事件冒泡并把焦点交回搜索框。菜单改用填充 Select 的底部居中定位，保留与输入框两端直边对齐的宽度。

## Working State

实现保存在本地提交 `02eb413bb81d996b3cd1909ab1ceac05f04dca13`，分支 `codex/varlet-reader-pilot`，本次查询未发现该分支的 PR。小米预览的搜索入口为 `/finevent/news/search`。运行中的预览服务和 `.validation/varlet-reader/` 下的构建产物依赖本机环境，可从该提交重新构建。真机复验待维护者进行。

## Changed Files

`apps/web/src/varlet-reader/PilotSearch.vue` 控制筛选按钮的 text 与 outline 状态。`apps/web/src/varlet-reader/RecentSearchField.vue` 和 `apps/web/src/varlet-reader/reader.css` 负责菜单定位、列表项、键盘路径及触摸处理。设计与验收状态分别见 `DESIGN.md` 和 `docs/implementation-status.md`。回归入口为 `apps/web/e2e/reader.spec.ts`。

## Verification

`pnpm ci:format`、`pnpm ci:lint` 和 `git diff --check` 通过，Lint 有一条既有的跳过测试警告。`pnpm test:unit` 通过 79 项，`pnpm test:e2e` 通过 68 项，`pnpm test:e2e:pilot` 通过 35 项。第一次试点检查发现 outline 单独启用仍有实色背景，补上原生 text 属性后整套试点通过。局域网预览中，桌面日间及 360 像素宽暗色触屏浏览器的历史列表和类别 Select 均从顶部中心缩放。实测删除保留搜索草稿、键盘焦点和其他词，触屏长按正常，筛选收起时已有条件仍可保留。

## Observations

- [decision] 仅报道搜索页以透明底边框表示高级筛选展开，收起后恢复无边框。
- [result] 行内删除与整行搜索可分别用指针或键盘操控，单项删除停留在搜索页。
- [next_step] 在小米上复验搜索页的筛选边框、历史词居中展开与长按删除。

## Relations

- continues [[Codex checkpoint - 2026-11-23T11-35-41Z - 报道搜索筛选与历史词待小米验收]]
