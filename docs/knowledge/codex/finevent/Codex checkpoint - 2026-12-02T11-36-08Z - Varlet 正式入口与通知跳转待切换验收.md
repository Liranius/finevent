---
title: Codex checkpoint - 2026-12-02T11-36-08Z - Varlet 正式入口与通知跳转待切换验收
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-12-02-t11-36-08-z-varlet-正式入口与通知跳转待切换验收
status: open
project: finevent
started: '2026-12-02T11:36:08Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 7e22b89ff26991240ab2054ea4f7f56e28da3230
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-12-02T11-36-08Z - Varlet 正式入口与通知跳转待切换验收

## Summary

当前分支的 Web 发布包已从 Varlet 入口启动。正式包完成了旧 PWA 升级、三类通知深链接和已有站点路由升级的本地验证，等待使用者验收。

## Story

报道、日历与设置完成逐项验收后，维护者确认用 Varlet 替换正式入口，要求通知同步改用新页面，并在切换验收后清理旧版。默认开发、构建和发布使用同一入口。旧版保留独立构建，用来重现同源升级和回退。报道通知打开报道详情，事件提醒打开事件详情，测试通知进入开发者功能并定位送达记录。已有独立托管站点通过渲染后的后端包扩展 Nginx 路由，在当前静态页面上先校验深链接，再按发布流程切换 API 和 Web。

## Working State

工作位于 `codex/varlet-reader-pilot` 的未提交工作区，基线为本地提交 `7e22b89ff26991240ab2054ea4f7f56e28da3230`。远端未解析到该提交，当前分支没有 PR。此前验收的设置迁移也在该工作区。正式构建产物、预览服务、模拟记录与渲染配置均为本地临时状态。线上尚未发布，锁屏推送需在小米真机复验。

## Changed Files

- `apps/web/index.html`、`apps/web/vite.config.ts`、`apps/web/vite.pilot.config.ts` 和 `apps/web/vite.legacy.config.ts` 定义正式、样例和旧版构建。
- `apps/web/src/varlet-reader/app-update.ts` 和 `apps/web/src/varlet-reader/PilotApp.vue` 处理更新提示及各标签页确认。
- `apps/server/internal/probe/push.go`、`apps/web/src/varlet-reader/DeveloperDiagnostics.vue` 与 `deploy/finevent.nginx.conf` 定义通知目标、记录定位和服务端路由。
- `deploy/install.py`、`deploy/web_release.py` 与 `deploy/test_web_release.py` 覆盖已有站点的路由升级及失败恢复。发布顺序见 `README.md`，验收和清理条件见 `docs/implementation-status.md`。

## Verification

- `pnpm ci:format`、`pnpm ci:lint`、`pnpm build` 与 `git diff --check` 通过。原有报道测试保留一条 lint 警告。`pnpm test:unit` 通过 86 项，`go test ./... -count=1` 和 `go vet ./...` 通过。
- `pnpm test:e2e` 通过 71 项。`pnpm test:e2e:pilot` 通过 112 项，使用最终 Web 包解包目录复跑 112 项通过。`e2e/release-cutover.spec.ts` 在最终 Web 包上复验旧版升级、会话恢复、独立确认更新、离线重开及通知直达。
- `scripts/build-release.ps1` 生成 Web 和 Linux 服务包。配套摘要及清单已校验。本地桌面和窄屏浏览器在打包的 Web、Go、Nginx 环境验证了三类链接、刷新和送达记录定位，静态指针成功回退并重新前进。临时 HTTPS 站点使用实际渲染包将旧路由升级，重复执行保留前后端指针。
- 部署套件运行 275 项，其中 7 项按平台跳过。Linux 单独运行的 Nginx 和静态版本管理回归 4 项通过，包括拒绝覆盖人工改动及失败恢复。

## References

- [finevent 仓库](https://github.com/Liranius/finevent)
- `release/generic/web/finevent-web-20261202T112052Z.tar.gz` 和 `release/generic/finevent-20261202T113103Z.tar.gz` 是本次本地验收产物。切换范围以工作区差异及 `DESIGN.md` 为准。

## Observations

- [decision] 首次切换允许旧 hash 收藏及已发通知失效。此后发布过的 History 链接须能继续定位同一内容。
- [result] 从旧 PWA 升级后沿用原有登录会话。打开的新版标签页各自确认更新，其他标签页的激活操作保留本页输入。
- [next_step] 由维护者实操验收正式入口和通知跳转，并在小米主力机复验锁屏送达与点击，再决定旧版清理。

## Relations

- continues [[Codex checkpoint - 2026-12-02T10-42-25Z - 开发者功能入口与填充样式待复验]]
- relates_to [[新版采用 History 路由并从首次正式发布起兼容地址]]
- relates_to [[前后端在同源入口独立发布与回滚]]
