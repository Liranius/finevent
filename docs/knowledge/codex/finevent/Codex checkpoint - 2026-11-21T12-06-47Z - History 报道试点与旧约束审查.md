---
title: Codex checkpoint - 2026-11-21T12-06-47Z - History 报道试点与旧约束审查
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-21-t12-06-47-z-history-报道试点与旧约束审查
status: open
project: finevent
started: '2026-11-21T12:06:47Z'
capture: deliberate
agent: codex
trigger: compaction
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 1159f7758ab72df045185c400c6d05d2bd957479
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-21T12-06-47Z - History 报道试点与旧约束审查

## Summary

报道列表与详情已切换到 History 地址。小米真机待验收，后续开发最容易误用旧规则的地方是默认测试入口、组件库决策的摘要和接口文档中的页面地址。

## Story

维护者暂停了需要大量样式定制的 Vuetify 重构，先用 Varlet 默认控件打通阅读。旧版焦点修复后，维护者在小米上确认首次进入没有顶部选框，从第二页返回能接着读。随后试点移除了手机顶栏的刷新和外观按钮，以及动态总篇数。手机保留下拉刷新，外观选择留待设置页。

维护者确认本次正式替换允许旧 hash 收藏与已发通知失效。从新版首次公开发布开始，以后的路由变更须让公开地址继续定位到同一内容。独立试点已使用 `/finevent/news` 和 `/finevent/news/<id>`。现有正式入口和通知生成仍服务旧版，正式切换时同步修改新发通知。

这次核对了开发者平时进入项目的路径。`AGENTS.md` 已指向 Varlet 迁移规则，但列出的前端入口和浏览器检查只覆盖旧应用。`docs/implementation-status.md` 单列了试点命令。同一文档的 Vuetify 历史章节仍用将来时写迁移计划。旧选型知识仍有 accepted 状态和面向“新版”的首段，范围说明在下方；相比之下，旧路由决策已在开头明确哪些部分被替代。通用设计技能要求保存控件尺寸、强调视觉特色，项目对默认控件的约定优先。

`docs/news-api.md` 把旧页面地址和转换规则写在数据接口旁。`docs/news-push-api.md`、`docs/calendar-api.md` 和 `docs/source-health-api.md` 也有旧地址。它们可说明当前正式入口。试点采用已确认的 History 决策，数据接口仍按各自契约验收。

## Working State

仓库 `finevent` 的本地分支为 `codex/varlet-reader-pilot`，本地实现提交为 `1159f77`。审查开始时工作区干净，该分支未查到 PR。Vuetify 恢复点为 `codex/vuetify-refactor-snapshot` 的 `f687764`。局域网预览进程与 `.validation/varlet-reader/` 中的构建和证据属于本机临时状态。预览启动方式见 `docs/implementation-status.md` 的「Varlet 报道试点」。

## Verification

上一轮试点浏览器测试 9 项、正式入口 Chromium 测试 68 项、单元测试 78 项通过。局域网 HTTPS 下，桌面和 Android 触摸模拟已验证第二页返回、详情直达与刷新。部署模板已实际验证页面回退及缺失资源和 API 的错误响应。全仓格式检查有一份既有不可变交接记录未通过。切换 History 后的小米验收仍待维护者反馈。

本次按 Basic Memory 检索结果回读决策，核对了 `AGENTS.md`、`.agents/skills/interface-design/SKILL.md`、`.github/workflows/ci.yml`、两套 Playwright 配置及对应断言。无应用代码或规则变更，未重跑应用测试。

## References

- `apps/web/src/varlet-reader/main.ts`、`apps/web/vite.pilot.config.ts`、`deploy/finevent.nginx.conf` 给出试点地址和页面回退的实现。
- `apps/web/e2e/reader.spec.ts` 验证试点阅读路径，`e2e/navigation.spec.ts` 保留旧入口的断点、尺寸和控件结构回归。
- `docs/knowledge/codex/decisions/新版界面采用 Vuetify 4 的 MD3 预设.md` 保留旧选型的证据和适用范围。

## Observations

- [decision] 新版优先使用 Varlet 默认控件，定制需能对应具体阅读或操作问题。
- [decision] 本次正式替换允许旧 hash 地址失效。此后已发布的新版地址须继续定位到同一内容。
- [result] 仅运行根目录的 `pnpm test:e2e` 会漏掉试点。独立验证命令见 `docs/implementation-status.md`。
- [next_step] 在小米主屏预览验收 History 版本，从第二页进入详情后用系统返回续读，再直接打开并刷新独立详情链接。

## Relations

- continues [[Codex checkpoint - 2026-11-21T10-59-28Z - Varlet 报道焦点修复与旧规则审查]]
- relates_to [[新版采用 History 路由并从首次正式发布起兼容地址]]
- relates_to [[Varlet 迁移按用户操作验收默认控件]]
