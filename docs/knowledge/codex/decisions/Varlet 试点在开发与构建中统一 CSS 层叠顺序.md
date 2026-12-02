---
title: Varlet 试点在开发与构建中统一 CSS 层叠顺序
type: decision
permalink: finevent/codex/decisions/varlet-试点在开发与构建中统一-css-层叠顺序
status: accepted
decided: '2026-11-24'
project: finevent
sources:
  - apps/web/vite.config.ts
  - apps/web/vite.pilot.config.ts
  - apps/web/src/varlet-reader/reader.css
  - apps/web/e2e/reader.spec.ts
---

# Varlet 试点在开发与构建中统一 CSS 层叠顺序

报道入口和 AI 状态演示页共用阅读样式。Vite 在生产构建中抽取共享样式后，日期卡片使用的 Varlet 默认宽度曾覆盖阅读页设置，导致手机卡片右边越出阅读区。同一处修改在开发服务和生产预览应得到一致的结果。

- [decision] 两个入口沿用现有按需导入。正式入口与样例预览共用 Vite 配置，将 Varlet 的 CSS 放进 `varlet` 层。通用页面基础样式位于更低的 `base` 层，主题和业务样式在具名层外。
- [rationale] 由浏览器根据层叠顺序应用普通声明，构建可以继续拆分 CSS。逐项提高选择器权重会把构建细节带进每处组件覆盖。
- [consequence] 调整单个组件时可以继续使用业务类。手机回归验证日期卡片完整落在阅读区内，具体宽度和留白由当前样式决定。

## Relations

- relates_to [[Varlet 迁移按用户操作验收默认控件]]
