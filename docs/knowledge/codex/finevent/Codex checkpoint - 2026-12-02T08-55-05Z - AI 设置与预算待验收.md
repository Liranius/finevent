---
title: Codex checkpoint - 2026-12-02T08-55-05Z - AI 设置与预算待验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-12-02-t08-55-05-z-ai-设置与预算待验收
project: finevent
status: open
started: '2026-12-02T08:55:05Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 7e22b89ff26991240ab2054ea4f7f56e28da3230
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-12-02T08-55-05Z - AI 设置与预算待验收

## Summary

「日历官方来源」和 ICS 文件选择按钮已通过验收。Varlet 设置目录现在可以打开「AI 设置与预算」，调整解读开关并查看当月预算，等待使用者实操验收。

## Story

设置迁移沿用旧版目录和已确认的交互约定。这一项保留原有的 `/finevent/ai` 地址。两个开关分别控制解读总开关和新入库重要报道的自动解读偏好，复用设置页的 500 毫秒合并保存。服务端配置缺失时，已暂停的总开关无法开启，读者仍能预设自动解读偏好。页面展示模型和价格有效期，按北京时间月份列出可用额度、已知用量估算、调用预留和任务数。月度预算额度由服务端管理。

## Working State

当前工作区汇集多次设置迁移的未提交改动。真实联调服务缺少模型配置，已验证其禁用提示和自动解读偏好的写回，测试后恢复了原值。为便于验收已配置状态，单独运行了使用模拟接口的预览；模拟预览使用内存保存两个开关，刷新可见，重启进程后会重置。预览进程和 `.validation/varlet-reader/` 下的演示脚本、截图属于本地临时状态。「AI 解读记录」仍由原前端提供。

## Changed Files

- `apps/web/src/varlet-reader/AIBudgetSettings.vue` 新增解读设置与只读预算明细，`apps/web/src/varlet-reader/ReaderSettings.vue` 增加分组、目录项和详情入口。两个文件目前均未跟踪。
- `apps/web/src/varlet-reader/main.ts`、`apps/web/vite.pilot.config.ts`、`deploy/finevent.nginx.conf` 分别处理客户端路由、试点预览和部署路由。
- `apps/web/e2e/reader.spec.ts`、`deploy/test_web_release.py` 覆盖浏览器交互和直达地址。`docs/implementation-status.md` 记录迁移与验收边界。

## Verification

- `pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`、`pnpm build`、`pnpm test:e2e:pilot` 通过。单测 84 项，试点浏览器测试 108 项。Lint 保留既有的一条跳过测试警告，位置在 `e2e/news.spec.ts`。
- 使用 Nginx 运行 `deploy/test_web_release.py`，3 项通过。`git diff --check` 通过。`pnpm knowledge:check --since 7e22b89 --limit 50` 无警告。
- 桌面亮色与窄屏暗色分别操作了开关、刷新预算、展开计算说明和返回设置，已核实焦点回到入口。真实服务在总开关暂停时写入并重新读取自动解读偏好，随后恢复原值。模拟预览核对了两个开关与示例可用额度 ¥24.2830。

## References

仓库 `finevent`，分支 `codex/varlet-reader-pilot`，本地提交 `7e22b89ff26991240ab2054ea4f7f56e28da3230`。远端未找到该提交，该分支没有关联 PR。设计约定见 `DESIGN.md`，当前迁移范围见 `docs/implementation-status.md`。

## Observations

- [result] 设置首页的「AI 解读」分组可直达设置与预算；独立记录页尚待迁移。
- [decision] 沿用旧版服务端的设置权限，仅自动保存两个布尔开关；额度和计价信息只读。
- [next_step] 在模拟预览验收开关连续切换、刷新后的保存结果及预算卡片，再对照联调页核对模型未配置时的提示。

## Relations

- continues [[Codex checkpoint - 2026-12-02T03-36-55Z - 日历官方来源与 ICS 导入待验收]]
