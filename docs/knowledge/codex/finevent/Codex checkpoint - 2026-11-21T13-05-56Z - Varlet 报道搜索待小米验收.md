---
title: Codex checkpoint - 2026-11-21T13-05-56Z - Varlet 报道搜索待小米验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-21-t13-05-56-z-varlet-报道搜索待小米验收
status: open
project: finevent
started: '2026-11-21T13:05:56Z'
capture: deliberate
agent: codex
trigger: compaction
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1bf45bb49a950e44b0175cef1803aac8f20c0a28
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-21T13-05-56Z - Varlet 报道搜索待小米验收

## Summary

小米已验收报道栏目的独立阅读位置。搜索已接入同一个试点预览，桌面与 Android 触摸模拟均已走通从「重要」搜索全部、阅读详情和返回的路径。

## Story

为减少组件二次开发，维护者暂停了 Vuetify 重构，让新版优先使用 Varlet 默认控件。首次进入的顶部焦点框、手机刷新方式和 History 详情链接均已在早期试点修正，列表版本又通过了从「全部」第二页切换到「重要」并返回续读的小米验收。

本次把搜索从栏目筛选中独立出来。从任一栏目进入都能查全部留存报道，只有用户主动选择的重要性才限制结果。搜索条件在结果地址中，页数、阅读位置和返回焦点留在相应历史条目中。搜索输入、选项和操作按钮使用 Varlet，日期沿用系统日期输入。键盘从选择框快速移到其他字段时，通过组件公开的失焦方法收起菜单。

## Working State

仓库 `finevent`，分支 `codex/varlet-reader-pilot`。列表验收记录为本地提交 `e6c5200`，本次搜索实现为本地提交 `1bf45bb`。提交后工作区干净，分支未查到 PR。暂停的旧重构可由 `codex/vuetify-refactor-snapshot` 的 `f687764` 恢复。局域网 HTTPS 进程和 `.validation/varlet-reader/` 下的预览构建、实测记录均为本机临时状态。重启方式见 `docs/implementation-status.md`。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`、`pnpm test:e2e` 和 `pnpm test:e2e:pilot` 通过。单测 78 项，正式入口 Chromium 68 项，Varlet 试点 16 项。Lint 保留旧 Chromium 用例的一处跳过标注警告。隔离 Nginx 实测搜索和结果直达返回带正式 CSP 的应用入口，错误的页面、资源和 API 路径保持各自的错误响应。

真实 HTTPS 预览从「重要」搜“拼多多”，按 11 月 19 日首次记录日期筛选，命中 4 篇。分别在桌面和 Android 触摸模拟中刷新详情并返回、修改条件、恢复「全部」第二页，两个阅读位置偏差均为 0 像素。另开结果链接并刷新也能重新取得同一批报道。搜索的小米真机验收待维护者确认。

## References

- `apps/web/src/varlet-reader/PilotSearch.vue`、`apps/web/src/varlet-reader/PilotReader.vue` 和 `apps/web/src/news-search.ts` 给出表单、查询及按历史条目恢复阅读的实现。
- `apps/web/e2e/reader.spec.ts` 覆盖键盘与触摸、分页、日期错误、重试及返回。页面回退见 `apps/web/vite.pilot.config.ts` 和 `deploy/finevent.nginx.conf`。
- `DESIGN.md` 和 `docs/implementation-status.md` 分别维护产品行为与真机验收进度。

## Observations

- [result] 搜索结果可用 History 地址直接打开和刷新。由某个栏目进入时，离开搜索后可回到该栏目的阅读位置。
- [decision] 本阶段继续使用独立 Varlet 试点；正式切换及以后发布地址的兼容范围沿用已批准的路由决策。
- [next_step] 在小米主屏预览从「重要」搜“拼多多”，打开一篇、系统返回、修改搜索后再退回原栏目，复核条件和阅读位置。

## Relations

- continues [[Codex checkpoint - 2026-11-21T12-06-47Z - History 报道试点与旧约束审查]]
- relates_to [[新版采用 History 路由并从首次正式发布起兼容地址]]
- relates_to [[Varlet 迁移按用户操作验收默认控件]]
