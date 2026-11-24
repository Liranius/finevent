---
title: Codex checkpoint - 2026-11-24T10-13-56Z - 桌面报道筛选三列与阶段收尾
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-24-t10-13-56-z-桌面报道筛选三列与阶段收尾
status: open
project: finevent
started: '2026-11-24T10:13:56Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 5cf0978ec4edcbbf86f9d78fd194c2d3369dd8d0
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-24T10-13-56Z - 桌面报道筛选三列与阶段收尾

## Summary

桌面报道高级筛选已改为三列两行并更新预览。对照旧版和当前设计，报道自身还有列表时间信息和桌面搜索快捷键两处差异。

## Story

项目暂停 Vuetify 重构后，先在独立 Varlet 入口打通报道列表、搜索、详情和返回续读。维护者已确认前次桌面筛选高亮和手机换篇底栏通过验收，本次要求压缩桌面展开面板的高度，并核对阶段余项。

六个控件保持原有字段和键盘顺序，由表单网格负责两端排版。桌面第二行容纳来源、日期范围和排序。日期校验文字与输入框放在同一格，单端或倒序日期仍能在原处修改。手机前四项排两列，后两项分别占满一行。

收尾清单以 `docs/implementation-status.md` 的「报道阶段收尾核对」为准。列表和结果共用的报道行只显示主时间，仍缺桌面次要时间和手机跨日发布说明；旧版的行内修订版号需单独决定。桌面详情按 `/` 无法打开搜索，焦点在搜索页筛选按钮时也无法用它回到关键词框。日程反查、日历返回位置和通知深链仍随相应模块迁移验收。

## Working State

分支 `codex/varlet-reader-pilot` 的本地基点为 `5cf0978ec4edcbbf86f9d78fd194c2d3369dd8d0`。远端没有收录此提交，分支没有 PR。上述改动和此前的报道验收改动都在未提交工作区。本地预览构建为 `9e60127f8101439a`，预览进程和演示库属于本机状态。

## Changed Files

- `apps/web/src/varlet-reader/PilotSearch.vue` 和 `apps/web/src/varlet-reader/reader.css` 处理控件排列与日期错误位置。
- `apps/web/e2e/reader.spec.ts` 在已有的键盘和触摸搜索流程中核对每行实际显示的控件。
- `DESIGN.md` 记录报道搜索的双端布局。`docs/implementation-status.md` 更新验收状态与剩余事项。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`、`pnpm test:e2e:pilot`、`pnpm test:e2e` 和 `git diff --check` 通过。单测 79 项、试点浏览器 43 项、正式入口浏览器 68 项。Lint 保留正式入口测试的一条既有警告。项目知识检查无未关联项或警告。

浏览器在 1440 和 850 像素的预览中均实测六项排成三列，393 像素触摸视口维持四行。检查了日期错误焦点、日期完整可见、按来源选择、关键词提交和从结果返回。跨日且已修订的样例仅覆盖测试浏览器的列表响应。维护者对本次桌面排版的验收待进行。

## References

- `apps/web/src/news.ts` 的 `newsRowTimes` 与 `apps/web/src/varlet-reader/PilotReader.vue` 的报道行。
- `apps/web/src/App.vue` 中的 `searchShortcut` 与试点阅读页的 `shortcut`。
- `docs/implementation-status.md` 中的「跨页面验收依赖」。

## Observations

- [result] 桌面与手机预览均能提交条件并沿历史恢复原搜索表单。
- [decision] 三列两行只适用于桌面报道搜索的六个高级筛选控件。
- [next_step] 请维护者打开桌面搜索并展开筛选，验收两行控件的密度与顺序。

## Relations

- continues [[Codex checkpoint - 2026-11-23T16-58-57Z - 报道双端导航与关联依据待复验]]
