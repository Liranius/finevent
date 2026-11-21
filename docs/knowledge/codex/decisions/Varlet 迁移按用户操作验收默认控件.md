---
title: Varlet 迁移按用户操作验收默认控件
type: decision
permalink: finevent/codex/decisions/varlet-迁移按用户操作验收默认控件
status: accepted
project: finevent
decided: '2026-11-21'
sources:
  - DESIGN.md
  - apps/web/src/varlet-reader/PilotReader.vue
  - apps/web/src/varlet-reader/PilotApp.vue
  - apps/web/e2e/reader.spec.ts
tags:
  - ui
  - varlet
---

# Varlet 迁移按用户操作验收默认控件

首次进入报道页时，原有的统一标题聚焦规则让浏览器给第一项套上了焦点框。同一做法还会在正文返回时打断正在操作的菜单。维护者同意一次核对旧规则的适用范围，先在已能连续阅读的试点修正有操作证据的问题。

## Observations

- [decision] 业务语义、键盘和触摸可访问性、阅读位置及草稿恢复随功能迁移。新页面先验收默认控件；遇到具体操作障碍，再对该处适配。规则入口见 `DESIGN.md`。
- [alternative] 仅改首屏会遗漏同类焦点问题。把所有页面与旧测试一次换掉，又会丢失旧入口仍依赖的回归依据，使新问题难以归因。
- [consequence] 旧库内部类名、固定动效与历史像素断言继续用于原入口。新版使用 Varlet 的默认尺寸和外观。底栏按当前项可辨、系统手势区与末行可点验收，旧版 64dp 数值只用于维护旧入口。
- [scope] 试点自身也可能把临时布局固定在测试中。首个 Tab 可操作且焦点可见、正文到达时保留当前焦点，都能独立验收。阅读页曾为实测外观提供菜单，此入口随设置页迁移的安排见 `DESIGN.md`。

## Relations

- relates_to [[新版界面采用 Vuetify 4 的 MD3 预设]]
- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
