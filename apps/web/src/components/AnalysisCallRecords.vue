<script setup lang="ts">
import { aiState, yuan, type AIJob } from '../ai';
import { newsTime } from '../news';
defineProps<{ calls: AIJob['calls'] }>();
</script>
<template>
  <ul class="plain-list">
    <li v-for="(call, index) in calls" :key="index">
      <p>
        {{ newsTime(call.started) }} {{ aiState[call.status] ?? call.status }}，{{
          call.estimated_nano === null
            ? `费用未结，保留预留 ${yuan(call.reserved_nano)}`
            : `用量估算 ${yuan(call.estimated_nano)}`
        }}
      </p>
      <p class="caption byline">
        输入 {{ call.prompt_tokens ?? '未知' }} / 输出 {{ call.completion_tokens ?? '未知' }} token
        · 价格 {{ call.price_version }} ·
        {{
          call.price_basis.startsWith('off_peak')
            ? '按请求所在空闲时段估算'
            : '按配置高峰价保守计入'
        }}{{ call.price_basis.endsWith('cache_unknown') ? '；缓存用量未知，按未命中估算' : '' }}
      </p>
      <slot v-if="index < calls.length - 1" name="divider" />
    </li>
  </ul>
</template>
