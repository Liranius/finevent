---
title: 新版界面采用 Vuetify 4 的 MD3 预设
type: decision
permalink: finevent/codex/decisions/新版界面采用-vuetify-4-的-md3-预设
status: accepted
decided: '2026-11-19'
project: finevent
repository: finevent
sources:
  - DESIGN.md
  - docs/implementation-status.md
  - docs/design/vuetify-sample/README.md
  - docs/design/vuetify-sample/package.json
  - apps/web/package.json
  - apps/web/vite.pilot.config.ts
  - pnpm-workspace.yaml
tags:
  - ui
  - vuetify
  - pwa
---

# 新版界面采用 Vuetify 4 的 MD3 预设

新版双端设计以 Material Design 3 为基线。维护者确认在现有 Vue 3、Vue Router、TypeScript 6 和 Vite 工程中采用 Vuetify 4，首版按小样验证的 4.3.4 接入。设计意图见 `DESIGN.md`，迁移阶段与真机验收进度见 `docs/implementation-status.md`。

## Observations

- [scope] 2026-11-21 起，正式入口保留现有实现，暂停扩大 Vuetify 迁移。维护者授权在 `codex/varlet-reader-pilot` 以 Varlet 默认控件试做真实报道的连续阅读。范围和真机验收见 `docs/implementation-status.md`。
- [result] Varlet 3.20.11 在两条精确的 peer 例外下通过 TS6 冻结安装和构建。试点在构建时输出同源主题 CSS 和图标字体，以适配正式 CSP。

- [decision] 11 月 19 日选定的 Vuetify 入口使用 `md3` 预设，报道排版、配色与阅读位置恢复由产品实现。后续 Varlet 试点的规则见 [[Varlet 迁移按用户操作验收默认控件]]。
- [rationale] Vuetify 通过现有工具链的严格依赖解析与类型检查。桌面账户菜单的键盘导航和焦点返回可复用组件行为。
- [alternative] 继续使用 Quasar 可减少初始替换，但需要长期维护与新版设计的样式差异。Varlet 的 MD3 底栏适配简单，其间接依赖与 TypeScript 6 的严格安装冲突。Framework7 Vue 适合移动手势，页面与路由机制还需评估与现有导航的衔接。
- [consequence] 移动端以从 Android 主屏启动的 PWA 为主。报道列表沿用原型的手势规则，首批以真实列表、刷新、续载、详情和系统返回验证体验。小样的 Chromium 触摸模拟结果与真机验收分别记录。

## Relations

- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
- relates_to [[移动端主力环境为 Android PWA]]
