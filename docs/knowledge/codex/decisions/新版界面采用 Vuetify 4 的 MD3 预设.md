---
title: 旧正式入口采用 Vuetify 4 的 MD3 预设
type: decision
permalink: finevent/codex/decisions/新版界面采用-vuetify-4-的-md3-预设
status: superseded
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

# 旧正式入口采用 Vuetify 4 的 MD3 预设

这项选型仅供维护现有 Vuetify 正式入口时参考。自 2026-11-21 起，后续页面迁移遵循 [[Varlet 迁移按用户操作验收默认控件]]。试点范围和真机结果见 `docs/implementation-status.md`。

## Observations

- [decision] 11 月 19 日选定的 Vuetify 4.3.4 入口使用 `md3` 预设，报道排版、配色与阅读位置恢复由产品实现。
- [rationale] Vuetify 通过现有工具链的严格依赖解析与类型检查。桌面账户菜单的键盘导航和焦点返回可复用组件行为。
- [alternative] 当时继续使用 Quasar 需要长期维护与原型的样式差异。Varlet 的底栏适配简单，但小样遇到间接依赖的 TypeScript 6 peer 声明冲突。Framework7 Vue 的页面与路由机制还需评估。
- [result] 后来的 Varlet 3.20.11 试点以两条精确的 peer 例外通过 TS6 冻结安装和构建，并在构建时输出同源主题 CSS 和图标字体以满足正式 CSP。
- [consequence] 移动端以从 Android 主屏启动的 PWA 为主。报道列表沿用原型的手势规则，首批以真实列表、刷新、续载、详情和系统返回验证体验。小样的 Chromium 触摸模拟结果与真机验收分别记录。

## Relations

- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
- relates_to [[移动端主力环境为 Android PWA]]
