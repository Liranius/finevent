<script setup lang="ts">
import { Alert as VarAlert, Loading as VarLoading } from '@varlet/ui';
import { computed } from 'vue';

import { aiState, canRetry, type AIJob } from '../ai';
import { newsTime } from '../news';
import ReportInlineAction from './ReportInlineAction.vue';

const props = defineProps<{
  job: AIJob | null;
  loaded: boolean;
  configured?: boolean;
  priceExpired?: boolean;
  enabled?: boolean;
  busy?: boolean;
  needsUpdate?: boolean | null;
}>();
defineEmits<{ request: []; calls: [event: MouseEvent] }>();

const failed = computed(() =>
  ['http_error', 'request_failed', 'invalid_output'].includes(props.job?.status ?? ''),
);
const title = computed(() => {
  if (!props.job) return props.loaded ? '这篇报道尚无 AI 解读。' : '正在读取解读状态…';
  return failed.value ? '解读失败' : (aiState[props.job.status] ?? props.job.status);
});
</script>
<template>
  <VarAlert
    variant="tonal"
    :type="failed ? 'danger' : job?.error || job?.status === 'budget_wait' ? 'warning' : 'info'"
    :title="title"
  >
    <template v-if="job?.status === 'running'" #icon>
      <VarLoading class="analysis-progress" size="small" aria-hidden="true" />
    </template>
    <template v-if="loaded && !job && configured && enabled" #title>
      {{ title
      }}<ReportInlineAction :disabled="busy" @activate="$emit('request')">{{
        busy ? '正在安排…' : '请求解读'
      }}</ReportInlineAction>
    </template>
    <div v-if="priceExpired">
      价格复核已到期，AI 调用已暂停。请前往<RouterLink :to="{ name: 'ai' }"
        >AI 设置与预算</RouterLink
      >复核。
    </div>
    <template v-if="loaded && !job && !priceExpired && !(configured && enabled)">{{
      configured ? 'AI 解读尚未启用。' : '服务端 AI 配置尚未就绪。'
    }}</template>
    <template v-else-if="job">
      <div v-if="job.error || failed">{{ job.error || aiState[job.status] }}</div>
      <div>{{ job.model }} · {{ newsTime(job.completed || job.created) }}</div>
      <div v-if="job.stale">来源已修订，本次解读对应旧版本。</div>
      <ReportInlineAction
        v-if="job.calls?.length"
        id="open-analysis-calls"
        aria-haspopup="dialog"
        @activate="$emit('calls', $event)"
        >调用与费用记录</ReportInlineAction
      >
      <div v-if="configured && enabled && (needsUpdate || canRetry(job))">
        <template v-if="!needsUpdate">
          重试可能产生新费用，原调用的未结预留仍计入预算。每份内容最多尝试 3 次。
        </template>
        <ReportInlineAction :disabled="busy" @activate="$emit('request')">{{
          busy ? '正在安排…' : needsUpdate ? '解读最新版本' : '重试解读'
        }}</ReportInlineAction>
      </div>
    </template>
  </VarAlert>
</template>
