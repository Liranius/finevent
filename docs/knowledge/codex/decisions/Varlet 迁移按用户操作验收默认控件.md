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
  - apps/web/vite.pilot.config.ts
  - apps/web/config/varlet-google-blue.json
  - apps/web/config/varlet-theme.ts
  - apps/web/e2e/reader.spec.ts
tags:
  - ui
  - varlet
---

# Varlet 迁移按用户操作验收默认控件

新版页面优先使用 Varlet 默认控件，按读者实际操作验收。维护者暂停了为贴合原型而深度定制 Vuetify 的迁移。报道试点中，旧的统一标题聚焦规则曾让首项出现焦点框，也会在正文加载完成时打断菜单操作。这两处按读者进入页面的方式分别处理。

## Observations

- [decision] 业务语义、键盘和触摸可访问性、阅读位置及草稿恢复随功能迁移。新页面先验收默认控件；遇到具体操作障碍，再对该处适配。规则入口见 `DESIGN.md`。
- [alternative] 仅改首屏会遗漏同类焦点问题。把所有页面与旧测试一次换掉，又会丢失旧入口仍依赖的回归依据，使新问题难以归因。
- [consequence] 旧库内部类名、固定动效与历史像素断言继续用于原入口。新版沿用 Varlet 的默认尺寸和组件外观，交互主色由 `DESIGN.md` 约定的全局主题提供。底栏按当前项可辨、系统手势区与末行可点验收，旧版 64dp 数值只用于维护旧入口。
- [scope] 试点自身也可能把临时布局固定在测试中。首个 Tab 可操作且焦点可见、正文到达时保留当前焦点，都能独立验收。阅读页曾为实测外观提供菜单，此入口随设置页迁移的安排见 `DESIGN.md`。
- [implementation] Varlet 的变体底栏与分段按钮使用次要容器色及其前景色，底栏背景使用表面容器色。预览色板按 Chromium 默认角色取 HEX，在构建时转换成组件使用的 HSL 通道，避免整数近似造成色差。禁用背景和文字按 Chromium 的禁用态透明度在各模式的页面底色上合成。当前范围与验收状态见 `DESIGN.md`。

## Relations

- supersedes [[旧正式入口采用 Vuetify 4 的 MD3 预设]]
- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
