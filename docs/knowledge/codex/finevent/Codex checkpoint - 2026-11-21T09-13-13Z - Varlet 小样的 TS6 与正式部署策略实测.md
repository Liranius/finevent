---
title: Codex checkpoint - 2026-11-21T09-13-13Z - Varlet 小样的 TS6 与正式部署策略实测
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-21-t09-13-13-z-varlet-小样的-ts6-与正式部署策略实测
status: open
project: finevent
started: '2026-11-21T09:13:13Z'
capture: deliberate
agent: codex
repository: finevent
branch: main
git_sha: ab571df2529bed8021aa7d42e3aa50603892dfda
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-21T09-13-13Z - Varlet 小样的 TS6 与正式部署策略实测

## Summary

Varlet 3.20.11 小样在精确放行两项 peer 要求、修正两处源码后，通过 TypeScript 6.0.3 正式配置构建及控件回归。对同一份产物施加正式 CSP 后，复现了 MD3 主题变量及图标字体被拦截。

## Story

维护者希望实测沿用 Varlet 的代价。实验从当前工作树复制正式前端、锁文件及原小样，以小样替换副本的 HTML 入口。每个依赖对照组从原锁重新解析。继续使用原有四项控件回归，并在相同构建上重放服务端响应头，比较主题切换后的计算样式。正式前端沿用已决定的 Vuetify 选型。

## Working State

仓库为 `finevent`，当前分支 `main`，本地提交 `ab571df2529bed8021aa7d42e3aa50603892dfda` 在核验时尚未推送，当前分支没有开放拉取请求。主工作树已有并行开发改动。实验全部位于 Git 忽略的 `.validation/varlet-ts6-20261121/`，仅在保留本地副本时可直接复跑。

## Verification

- 两个间接依赖分别为 `api-farmer@0.1.6` 和 `openapi-typescript@7.13.0`。两条只允许 TypeScript 6.0.3 的规则同时生效后严格解析和冻结安装通过。任意一条单独启用时另一项报错。
- 未修小样用 TS 6 和原小样 tsconfig 通过。切换正式配置后，ES2022 缺少 Map.groupBy，菜单按钮下标访问触发 noUncheckedIndexedAccess。修正两处后正式构建入口通过，包含 vue-tsc、Vite 和预缓存脚本。
- 四项既有 Chromium 用例在普通预览和正式 CSP 下各通过四项。附加主题对照复现日夜主色相同、底栏指示器由 28px 退回 30px，以及内嵌 varlet-icons 字体遭拒。测试使用 1280px 和 390px 视口，没有使用实体设备。
- api-farmer 使用本地 OpenAPI 3 样例生成了接口模块和模型类型。

## References

- 原样例与共享交互用例见 `docs/design/varlet-sample/`、`docs/design/component-tests/controls.spec.ts`。正式 CSP 见 `apps/server/internal/probe/http.go`。
- `.validation/varlet-ts6-20261121/REPORT.md` 汇总例外、配置对照、日志、源码补丁和复跑命令。

## Observations

- [result] 原样例在正式 TS 配置下触发的错误都可以在样例源码内修正，保留原有类型要求。
- [result] 主题模式切换、菜单键盘行为和搜索返回原位都可以通过，但单测主题模式属性无法发现浏览器拒绝注入 CSS。
- [next_step] 若再次考虑正式引入 Varlet，以同源静态 CSS 和图标资源承载主题后，重跑既有 CSP 对照与真机验收。

## Relations

- continues [[Codex checkpoint - 2026-11-19T10-26-42Z - Varlet MD3 双端控件小样与依赖验证]]
