---
title: Codex checkpoint - 2026-11-22T10-36-20Z - 报道详情两个链接待小米复验
type: coding_session
permalink: finevent/codex/finevent/codex-checkpoint-2026-11-22-t10-36-20-z-报道详情两个链接待小米复验
status: open
project: finevent
started: '2026-11-22T10:36:20Z'
capture: deliberate
agent: codex
repository: finevent
branch: codex/varlet-reader-pilot
git_sha: 8bbd84313ac4ff8821b331046f07637486c6aa5c
tags:
  - codex
  - checkpoint
---

# Codex checkpoint - 2026-11-22T10-36-20Z - 报道详情两个链接待小米复验

## Summary

维护者在小米上确认正文排版基本可用，本轮把时间旁的「查看详情」改成同字号行内链接，并让读者看得出报道是否提供了原文地址。

## Story

报道重构采用 Varlet，逐段用手机验证列表、详情与返回续读。维护者看过 `447e95e` 的正文后反馈「来源原文」缺失。核对详情接口、演示数据和前端后，发现真实快讯带有效地址，原创演示稿「降准观察」没有地址，旧来源行会隐藏整段入口。现在来源行按地址状态显示「来源原文」「未提供原文链接」或「原文链接不可用」。时间行的「查看详情」沿用主题主色和收录记录路由，触摸或键盘均可打开，逐层返回会恢复入口焦点和阅读位置。

## Working State

本地功能提交 `8bbd84313ac4ff8821b331046f07637486c6aa5c` 在分支 `codex/varlet-reader-pilot`，提交时工作树干净，分支无 PR。小米局域网预览的构建标识为 `533b7005a5410d2c`。服务和演示库是本机状态，重建入口见 `docs/implementation-status.md`。

## References

- `apps/web/src/varlet-reader/PilotReader.vue` 渲染来源名、原文链接及缺失提示。预览的原文和无地址样例分别为 `/finevent/news/60` 和 `/finevent/news/61`。演示数据见 `apps/server/testdata/varlet-preview/main.go`。
- `apps/web/src/varlet-reader/ReportCollectionRecord.vue` 处理收录记录入口和返回焦点，`apps/web/src/varlet-reader/reader.css` 定义时间行的排版。
- `apps/web/e2e/reader.spec.ts` 覆盖来源状态、主题色和字号、触摸与键盘打开，以及返回到原阅读位置。

## Verification

`pnpm ci:format`、`pnpm ci:lint`、`pnpm test:unit`（79 项）、`pnpm test:e2e`（68 项）和 `pnpm test:e2e:pilot`（31 项）通过。Lint 保留既有的跳过测试注解警告。桌面、手机窄屏的局域网浏览器验证覆盖了日夜主色、打开收录记录、返回链接和回到原列表条目。已核对预览中原文入口的目标地址，第三方页面内容未经验证。

## Observations

- [result] 无原文地址的演示稿现在给出可见说明，有地址的快讯仍提供原文直达链接。
- [decision] 时间行的链接与时间同字号，保留主色、打开收录记录和返回原位的行为，适用范围为本次报道详情调整。
- [next_step] 在小米真机对照两条样例的来源行，并点时间旁的「查看详情」后按一次系统返回，确认回到刚才的阅读位置。

## Relations

- continues [[Codex checkpoint - 2026-11-21T17-22-46Z - 报道详情收录记录待小米验收]]
