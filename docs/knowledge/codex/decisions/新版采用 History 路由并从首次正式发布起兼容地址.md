---
title: 新版采用 History 路由并从首次正式发布起兼容地址
type: decision
permalink: finevent/codex/decisions/新版采用-history-路由并从首次正式发布起兼容地址
status: accepted
decided: '2026-11-21'
project: finevent
sources:
  - DESIGN.md
  - apps/web/src/varlet-reader/main.ts
  - apps/web/src/workspace-navigation.ts
  - deploy/finevent.nginx.conf
  - apps/server/internal/probe/push.go
  - apps/web/e2e/reader.spec.ts
tags:
  - routing
  - varlet
---

# 新版采用 History 路由并从首次正式发布起兼容地址

旧前端选用 hash 路由以适配当时的静态部署。维护者决定趁新版只有报道列表与详情时确定新的公开地址。先在独立试点验证直接打开、刷新和返回续读，再按相同方式迁移其他页面。

## Observations

- [decision] 新版采用 `/finevent/` 下的 History 地址。正式替换允许旧 hash 收藏和已发通知失效。新版首次发布后，对外提供过的地址在以后的路由变更中仍须定位同一内容。
- [alternative] 同时维护 hash 与 History 会把旧入口的转换规则带进每个迁移阶段。维护者接受这一次断开旧链接的代价。
- [consequence] Web 服务应为页面路径返回应用入口，静态资源与 API 保留各自的响应。详情从地址栏打开或刷新时须恢复同一篇报道，从列表打开则须能返回离开时的位置。
- [scope] 默认构建与新发通知使用同一套 History 地址。报道和事件通知定位详情，测试通知定位送达记录。运行中的生产版本以发布记录为准，升级验证见 `e2e/release-cutover.spec.ts`。

## Relations

- relates_to [[采用 Vue Router 统一导航，暂缓 Pinia]]
