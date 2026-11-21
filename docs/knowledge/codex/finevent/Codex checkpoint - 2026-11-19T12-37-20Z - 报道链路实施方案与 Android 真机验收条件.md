---
title: Codex checkpoint - 2026-11-19T12-37-20Z - 报道链路实施方案与 Android 真机验收条件
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-19-t12-37-20-z-报道链路实施方案与-android-真机验收条件
status: open
project: finevent
started: '2026-11-19T12:37:20Z'
capture: deliberate
agent: codex
repository: finevent
branch: main
git_sha: ab571df2529bed8021aa7d42e3aa50603892dfda
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-19T12-37-20Z - 报道链路实施方案与 Android 真机验收条件

## Summary

第 1 步共用布局已有浏览器验收记录，第 2 步方案已写入 `docs/implementation-status.md`，首次真机验收安排在真实报道能刷新、续载并从详情原位返回之后。

## Story

选定 Vuetify 后，正式应用已接入 MD3 主题、品牌和双端导航。用户希望把 Android 主屏 PWA 作为移动端主力环境，并决定等报道阅读链路接通后再做第一次真机验收。实施方案沿用已上线的列表与详情接口，先解决顶部下拉、滚动到底加载下一页，以及 Android 系统返回时恢复第二页原条目的问题。扩大搜索接口和迁移完整详情交互安排在此次里程碑之后。

## Working State

本地 `main` 领先 `origin/main` 一个提交，当前分支无开放 PR。第 1 步实现、此前小样和第 2 步方案均有未提交内容，恢复工作时需使用含这些改动的工作区。本次仅编写方案。第 2 步实现、真机预览和设备验证待完成。

## Changed Files

本次修改 `docs/implementation-status.md` 中的“第 2 步实施方案 · 报道链路”。接口缺口沿用 `docs/news-api.md`，交互设计沿用 `DESIGN.md`。

## Verification

方案文档通过 `pnpm exec oxfmt --check docs/implementation-status.md`，六处新增链接的文件及标题均有效，`git diff --check` 通过。第 1 步的 76 项单测、59 项 Chromium 用例和两种手机浏览器模拟来自已有实施记录。本轮未重跑应用测试，亦未进行真机验收。

## References

仓库 `finevent`，本地未推送提交 `ab571df2529bed8021aa7d42e3aa50603892dfda`，远端跟踪引用 `origin/main` 为 `6003e91ab3babc1752d36bacf335e982b891a4a5`。报道数据与视口恢复分别从 `apps/web/src/components/NewsWorkspace.vue`、`apps/web/src/workspace-navigation.ts` 开始核对。手势原型证据见 `docs/design/vuetify-sample/README.md`。

## Observations

- [decision] Android 主屏 PWA 承担首个真机里程碑，iPhone 同期复查登录、安全区及返回。浏览器模拟与真机结果分别记录。
- [result] 现有接口每页 30 条，只要当前条件至少命中 31 条，就能用真实第二页验证续载和返回。摘要、准确篇数、日期上界及升序分页在后半段实施。
- [next_step] 按方案前半段迁移正式报道列表与详情，把刷新、续载和返回恢复接到同一个主体滚动容器，再按准入清单交付手机可用的预览。

## Relations

- continues [[Codex checkpoint - 2026-11-19T11-33-29Z - Vuetify 选型与报道页首个里程碑]]
- relates_to [[新版界面采用 Vuetify 4 的 MD3 预设]]
