<script setup lang="ts">
import { Alert as VarAlert, Button as VarButton, Loading as VarLoading } from '@varlet/ui';
import { computed } from 'vue';

import { aiState, canRetry, type AIJob } from '../ai';
import AnalysisCallRecords from '../components/AnalysisCallRecords.vue';
import { newsTime } from '../news';

const props = defineProps<{
  job: AIJob | null;
  loaded: boolean;
  configured?: boolean;
  enabled?: boolean;
  busy?: boolean;
  needsUpdate?: boolean | null;
  callsOpen?: boolean;
}>();
defineEmits<{ request: [] }>();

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
    <template v-if="loaded && !job">
      <VarButton
        v-if="configured && enabled"
        text
        size="small"
        type="primary"
        :disabled="busy"
        @click="$emit('request')"
        >{{ busy ? '正在安排…' : '请求解读' }}</VarButton
      >
      <template v-else>{{
        configured ? 'AI 解读尚未启用。' : '服务端 AI 配置尚未就绪。'
      }}</template>
    </template>
    <template v-else-if="job">
      <div v-if="job.error || failed">{{ job.error || aiState[job.status] }}</div>
      <div>{{ job.model }} · {{ newsTime(job.completed || job.created) }}</div>
      <div v-if="job.stale">来源已修订，本次解读对应旧版本。</div>
      <details v-if="job.calls?.length" data-disclosure="calls" :open="callsOpen">
        <summary>调用与费用记录</summary>
        <AnalysisCallRecords :calls="job.calls" />
      </details>
      <template v-if="configured && enabled && (needsUpdate || canRetry(job))">
        <div v-if="!needsUpdate">
          重试可能产生新费用，原调用的未结预留仍计入预算。每份内容最多尝试 3 次。
        </div>
        <VarButton text size="small" type="primary" :disabled="busy" @click="$emit('request')">{{
          busy ? '正在安排…' : needsUpdate ? '解读最新版本' : '重试解读'
        }}</VarButton>
      </template>
    </template>
  </VarAlert>
</template>
