---
title: Codex checkpoint - 2026-11-29T15-56-25Z - 报道悬浮搜索双向滑动待真机验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-29-t15-56-25-z-报道悬浮搜索双向滑动待真机验收
status: open
project: finevent
started: '2026-11-29T15:56:25Z'
capture: deliberate
agent: codex
trigger: handoff
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 5d9dfa416bbc788cc6ae616e5a52cb15a3efc077
sources:
  - DESIGN.md
  - apps/web/src/varlet-reader/PilotReader.vue
  - apps/web/src/varlet-reader/ReportSearchFab.vue
  - apps/web/src/varlet-reader/reader.css
  - apps/web/e2e/reader.spec.ts
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-29T15-56-25Z - 报道悬浮搜索双向滑动待真机验收

## Summary

回到报道列表顶部时，悬浮搜索按钮沿最近停靠的一侧滑出屏幕，顶部搜索框接回键盘焦点。

## Story

手机报道栏目改为平分整行并支持横滑后，深读时的搜索入口移到了底栏上方。维护者调整了悬浮按钮的样式，又指出回顶部时按钮突然消失。原因是列表直接卸载了组件。现在进出动画作用在按钮的外层，Varlet 继续管理拖拽和吸附。离场开始时立即停用点击和键盘交互，快速反向滚动会从动画当前位置折返。「减少动态效果」下直接切换入口。

## Working State

实现位于分支 `codex/varlet-reader-pilot` 的本地工作区。基点为本地提交 `5d9dfa416bbc788cc6ae616e5a52cb15a3efc077`，远端未查到此提交或此分支的 PR。`ReportSearchFab.vue` 尚未加入 Git。分支上还保留了此前导航、主题和横滑相关的未提交修改。本机预览产物已更新，小米真机验收待完成。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`、`pnpm build`、`pnpm test:e2e:pilot --fully-parallel --workers=3` 和 `git diff --check` 通过。单测 84 项，试点浏览器测试 77 项。Lint 保留既有的跳过测试警告。已通过 Chromium 在实际 HTTPS 预览验证两侧的进出、中途反向滚动、减少动态效果和搜索焦点，资源版本为 `4ecd2818c2776c2a`。

## References

- 移动端搜索入口的显示条件与焦点交接见 `DESIGN.md` 和 `apps/web/src/varlet-reader/PilotReader.vue`。
- 停靠侧记忆、拖拽和动画分别见 `apps/web/src/varlet-reader/ReportSearchFab.vue` 与 `apps/web/src/varlet-reader/reader.css`。浏览器回归在 `apps/web/e2e/reader.spec.ts` 的「手机列表手势」组。

## Observations

- [result] 触摸拖到左侧后，下一次从左侧滑出和滑入。退场中的按钮不拦截底下的内容。
- [next_step] 在小米报道列表把按钮拖到另一侧，再滚回顶部并中途反向，验收离场方向和折返手感。

## Relations

- continues [[Codex checkpoint - 2026-11-29T13-46-21Z - 报道栏目横滑与导航待验收]]
