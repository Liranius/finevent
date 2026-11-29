---
title: Varlet Popup 使用无标题栏过渡，完整日期统一为 YYYY-MM-DD
type: decision
permalink: finevent/codex/decisions/varlet-popup-使用无标题栏过渡完整日期统一为-yyyy-mm-dd
status: accepted
project: finevent
decided: '2026-11-22'
sources:
  - DESIGN.md
  - apps/web/src/varlet-reader/ReportPanel.vue
  - apps/web/src/date-format.ts
  - apps/web/e2e/reader.spec.ts
tags:
  - ui
  - varlet
---

# Varlet Popup 使用无标题栏过渡，完整日期统一为 YYYY-MM-DD

在收录记录和引用快照上确认的进出动画与无标题栏布局，现已由维护者明确扩展到整个 Varlet 界面。关联查找曾在路由关闭时立即卸载容器，导致组件收不到离场过渡。保留已挂载容器和离场内容，按显示状态切换，就能沿用组件动画和已有的逐层返回。适用范围见 `DESIGN.md`。

月份统一使用 `YYYY-MM`，完整年月日统一使用 `YYYY-MM-DD`。原先详情与日期输入有的使用短横线，有的受区域设置影响显示斜杠，跨页核对同一天时需要切换读法。共享日期格式保留北京时间和各字段既有的时间精度，相对日和仅月日的简写仍按阅读场景展示。

## Observations

- [decision] 所有现有及后续 Varlet Popup 均省去独立标题栏，保留可访问名称和开关过渡，并尊重减少动态效果偏好。
- [decision] 当前及后续界面按精度显示月份或完整年月日，分别采用 `YYYY-MM` 和 `YYYY-MM-DD`，带时刻的日期和筛选输入也沿用该格式。
- [scope] 关联日程使用描边字段、行末菜单和解除确认对话框，是这个流程的设计选择。

## Relations

- relates_to [[Varlet 迁移按用户操作验收默认控件]]
