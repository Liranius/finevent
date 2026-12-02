---
title: Codex checkpoint - 2026-11-30T16-21-08Z - 报道推送设备管理待实操复验
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-30-t16-21-08-z-报道推送设备管理待实操复验
status: open
project: finevent
started: '2026-11-30T16:21:08Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 7e22b89ff26991240ab2054ea4f7f56e28da3230
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-30T16-21-08Z - 报道推送设备管理待实操复验

## Summary

Varlet 报道推送页已能在暂停时查看通知历史，并在开启后按真实订阅状态选择、恢复或移出设备。已更新本地预览，待维护者实操验收。

## Story

报道和日历通过阶段验收后，设置按模块迁入 Varlet。维护者已验收设置首页、阅读与外观、通知记录及手机标题交互，本次要求精简暂停时的页面，并让停用设备有下一步操作。

页面用「通知设备」整行呈现可用与停用数量。展开后可连接本机，权限等待和错误留在操作旁，成功由 Snackbar 反馈。设备名称与按钮按输入框本体对齐，计数独占下一行。通知记录放在「其他」的主题色文字链接中，更改关注范围的影响放在页脚。配置继续按既有 500 ms 窗口自动保存。

旧订阅只有是否可用的标记。服务端新增停用原因，手动停用可恢复，已失效和旧数据缺少原因时提示原设备重连。移出设备保留历史记录及设备名，从报道推送与日历提醒的选择中移除。移出最后一台已选设备时暂停对应功能，保留关注范围。

## Working State

仓库 `finevent`，分支 `codex/varlet-reader-pilot`，本地基线 `7e22b89ff26991240ab2054ea4f7f56e28da3230`。远端查询未找到该提交或本分支 PR。本批与先前设置迁移均在未提交工作区，部分 Vue 组件仍未跟踪。用于手验的进程、数据库与截图在忽略目录 `.validation/varlet-reader/`，不随克隆迁移。预览路由为 `/finevent/news/push`，演示平板可用，演示手机手动停用，演示桌面的订阅已失效。

## Changed Files

- `apps/web/src/varlet-reader/NewsPushPreferences.vue` 和 `apps/web/src/varlet-reader/NotificationDevices.vue` 实现页面及设备操作，`apps/web/src/api.ts` 描述停用原因。
- `apps/server/internal/probe/http.go` 和 `apps/server/internal/probe/push.go` 负责设备操作和投递失效。`apps/server/internal/probe/news_store.go` 增加兼容旧库的列。通知设置与提醒接口只返回仍在列表的设备。
- `apps/web/e2e/reader.spec.ts` 和 `apps/server/internal/probe/probe_test.go` 覆盖界面和持久化行为。设计、接口与迁移进度分别见 `DESIGN.md`、`docs/news-push-api.md` 和 `docs/implementation-status.md`。

## Verification

`pnpm test:unit` 通过 84 项，`pnpm test:e2e:pilot` 通过 97 项，`pnpm test:e2e` 通过 68 项。`pnpm build`、`pnpm test:go`、`pnpm vet:go`、`pnpm ci:format`、`pnpm ci:lint` 与 `git diff --check` 通过。Lint 保留一条既有跳过测试注解警告。单测最初受临时目录链接限制及并行负载影响，Go 回环服务最初受沙箱限制，均已按原门禁重跑通过。触摸用例最初读回固定的暂停状态，修正用例数据后完整通过。`pnpm knowledge:check --since 7e22b89 --limit 50` 无未关联项或警告。

使用浏览器实操 1366px 亮色、390px 暗色与 320px 亮色。核对关闭状态、日志文字链接及返回焦点、展开设备、输入框和按钮布局。通过真实预览接口停用并恢复演示平板。本轮未实测系统锁屏送达。

## Observations

- [decision] 主开关关闭时只显示主开关和「其他」中的通知记录。启用后的接收列表只列可用设备。
- [result] 移出设备后保留历史投递记录及其名称。失效的同一订阅凭据再次登记会收到重置本站通知权限的指引。
- [next_step] 在预览的「通知设备」中用演示手机、平板和失效桌面复验这一版操作与布局。

## Relations

- continues [[Codex checkpoint - 2026-11-30T14-06-14Z - 设置标题与两类通知记录待复验]]
- implements [[通知设备按停用原因恢复并保留投递历史]]
