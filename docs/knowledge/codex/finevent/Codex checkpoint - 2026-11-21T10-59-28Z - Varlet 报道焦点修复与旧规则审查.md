---
title: Codex checkpoint - 2026-11-21T10-59-28Z - Varlet 报道焦点修复与旧规则审查
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-21-t10-59-28-z-varlet-报道焦点修复与旧规则审查
status: open
project: finevent
started: '2026-11-21T10:59:28Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 4df161832160349ba989bca814f1cd5e2620a820
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-21T10-59-28Z - Varlet 报道焦点修复与旧规则审查

## Summary

报道试点已修正首次打开、正文加载和关闭外观菜单时的焦点，真实数据的第二页返回位置已在桌面和 Android 模拟浏览器复验。

## Story

维护者决定暂停扩大 Vuetify 重构，先用 Varlet 默认控件试做登录、报道列表、详情和返回续读。首轮手机反馈确认流程可用，也指出刚进入时顶部出现焦点框。旧设计规范要求导航后统一聚焦标题。核对旧规则及回归测试后，明确了不同进入方式的焦点行为、需要跨库保留的产品要求，以及只用于维护现有入口的视觉断言。64dp 底栏是曾单独确认的选择，迁移一级导航时再按实际设备复核。

## Working State

仓库 `finevent` 的本地分支 `codex/varlet-reader-pilot` 已提交修复 `4df161832160349ba989bca814f1cd5e2620a820`，提交后工作区干净。该分支尚无 PR。原重构保存在 `codex/vuetify-refactor-snapshot` 的 `f687764`。当前试点构建、证书、验证记录和预览进程属于本机临时状态；复建说明见 `docs/implementation-status.md` 的「Varlet 报道试点」。

## References

- `AGENTS.md`、`DESIGN.md` 和 `docs/implementation-status.md` 分别提供迁移规则入口、规则正文和真机验收范围。旧控件小样的适用范围见 `docs/design/varlet-sample/README.md` 和 `docs/design/vuetify-sample/README.md`。
- `apps/web/src/varlet-reader/PilotReader.vue` 按进入方式决定焦点，正文响应只更新内容。`apps/web/src/varlet-reader/PilotApp.vue` 区分菜单内关闭和点外部输入框。`apps/web/e2e/reader.spec.ts` 覆盖这些操作与分页返回。

## Verification

旧预览先复现三个新增回归用例失败。最终 `pnpm --filter @finevent/web build:pilot` 通过，试点 8 项浏览器测试、`pnpm test:unit` 的 78 项单测、`pnpm test:e2e` 的 68 项现有 Chromium 测试通过。`pnpm ci:lint` 通过，带一条已有的跳过测试注解警告。所有本次变更通过格式和 Git 差异检查。`pnpm ci:format` 仍指出上一份不可变交接记录的既有格式差异。前驱关系见下文。

真实 HTTPS 预览上的桌面与 Android 触摸模拟都从 30 条加载到 60 条，打开第 40 条后返回的视口偏差为 0 像素。已验证冷启动、直达详情、正常键盘焦点、离线恢复，未观察到 CSP 违规。此次修复仍待小米真机复验。

## Observations

- [decision] 迁移验收以使用者能够完成的操作和数据语义为依据，原型及组件库内部样式断言继续约束原有入口。
- [result] 键盘进入详情时在导航阶段聚焦标题，触摸和冷启动保留自然焦点。迟到的正文与外观菜单关闭都能保留用户正在操作的控件。
- [next_step] 在小米手机冷启动新版预览，核对首屏标题、点密码框和从第二页返回续读的表现。

## Relations

- continues [[Codex checkpoint - 2026-11-21T09-13-13Z - Varlet 小样的 TS6 与正式部署策略实测]]
- relates_to [[Varlet 迁移按用户操作验收默认控件]]
