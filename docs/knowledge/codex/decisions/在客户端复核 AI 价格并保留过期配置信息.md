---
title: 在客户端复核 AI 价格并保留过期配置信息
type: decision
permalink: finevent/codex/decisions/在客户端复核-ai-价格并保留过期配置信息
status: accepted
decided: '2026-12-04'
project: finevent
sources:
  - docs/ai-api.md
  - DESIGN.md
  - apps/server/internal/probe/analysis_types.go
  - apps/server/internal/probe/ai_pricing.go
  - apps/server/internal/probe/ai_price_reminders.go
  - apps/web/src/varlet-reader/AIPriceReview.vue
  - apps/web/src/varlet-reader/AIPriceReminders.vue
---

# 在客户端复核 AI 价格并保留过期配置信息

价格过期时，旧服务在启动阶段丢弃了整份 AI 配置。读者看到模型、版本和截止日期均为“未配置”，即使密钥仍在，维护者也得登录服务器核对并重启。

将配置完整性与价格时效分开判断。读者可以在设置中对照官方价格进行复核，价格不变时一次确认即可延长。保留人工确认有助于发现供应商调整，避免未经核对自动续期。日常复核不再依赖管理终端，密钥和模型继续由服务端管理。

## Observations

- [decision] 在截止前 7 天提醒复核。到期后继续展示费率和版本，暂停新的付费调用，复核不改变已有开关。
- [decision] 新价格保存后立即生效，进行中的调用按原预留版本记账。不同设备同时复核时，旧版本不能覆盖新结果。
- [scope] 提醒推送按设备单独选择，新闻与日历的接收偏好独立。
- [branch] `codex/wscn-collection-pilot`

## Relations

- relates_to [[以报道和财经日历组织阅读，配置与记录集中到设置]]
