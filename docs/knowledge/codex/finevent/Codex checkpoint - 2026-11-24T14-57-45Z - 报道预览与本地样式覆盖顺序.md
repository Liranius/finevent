---
title: Codex checkpoint - 2026-11-24T14-57-45Z - 报道预览与本地样式覆盖顺序
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-24-t14-57-45-z-报道预览与本地样式覆盖顺序
status: open
project: finevent
started: '2026-11-24T14:57:45Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 4d852c70f9fad730d06954d480c8be38d354ad8e
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-24T14-57-45Z - 报道预览与本地样式覆盖顺序

## Summary

同一份报道样式在开发服务和小米预览得到不同结果，原因是双入口构建抽取共享 CSS 后，部分 Varlet 默认规则排在项目覆盖规则之后。

## Story

报道列表、搜索和详情改用 Varlet 并经多轮验收后，维护者开始在开发服务中手调样式，再把工作区同步到真机预览。本次只定位两端差异。开发入口按导入顺序插入 Varlet 样式和项目样式。生产构建中，报道主入口与 AI 状态演示入口共用 `reader.css`，构建把它抽到共享样式表，主入口单独使用的 Card、Divider 和 Chip 默认规则位于随后引入的样式表。两组规则均为同一层的单类选择器，顺序决定最终取值。

## Working State

分支为 `codex/varlet-reader-pilot`，本地提交为 `4d852c70f9fad730d06954d480c8be38d354ad8e`。远端未解析到该提交，当前分支未查到 PR。工作区的未提交修改位于 `apps/web/src/news.ts` 和 `apps/web/src/varlet-reader/` 下的 `PilotApp.vue`、`PilotReader.vue`、`main.ts`、`reader.css`。此次排查保留了已有改动。预览构建标识为 `233f505926f58f9d`。浏览器诊断脚本和产物在被 Git 忽略的 `.validation/` 下，仅用于本地复验。

## Verification

用同一 Chromium 在全新上下文中禁用 Service Worker，固定浅色主题、视口和报道。393 px 视口下，日期卡片由开发版的 361 px 变为预览版的 393 px，分隔线单侧外边距由 16 px 变为 0，重要性标签的垂直对齐由 bottom 变为 middle。在预览页面中仅调换两个样式表的顺序，等待样式重新加载，三项计算值均与开发版吻合。1366 px 视口也复现了分隔线外边距与标签对齐差异。只做浏览器诊断，未执行全量测试或发布新预览。

## References

- 构建入口为 `apps/web/vite.pilot.config.ts`，主入口样式导入见 `apps/web/src/varlet-reader/main.ts`，共享样式的另一入口见 `apps/web/preview/analysis-states.html`。
- 导出的样式表顺序见本机构建产物 `.validation/varlet-reader/dist/index.html`。

## Observations

- [result] 只交换预览页的样式表顺序即可复原开发页的计算值，后续可以用这些值校验构建修复。
- [next_step] 如进入修复，在统一的样式入口明确 Varlet 默认规则与项目覆盖规则的层叠顺序，再用同一组浏览器对照复验。

## Relations

- continues [[Codex checkpoint - 2026-11-24T10-13-56Z - 桌面报道筛选三列与阶段收尾]]
