<script setup lang="ts">
import { mdiBookOpenPageVariantOutline, mdiChevronDown } from '@mdi/js';
import { VBtn, VIcon } from 'vuetify/components';

import { canRetry } from '../ai';
import type { NewsEntry } from '../news';
import { useReportAnalysis } from '../use-report-analysis';
import AnalysisResult from './AnalysisResult.vue';
import InlineAction from './InlineAction.vue';
const props = defineProps<{ newsId: number; article?: NewsEntry }>();
const emit = defineEmits<{ expired: []; ready: []; cite: [text: string] }>();
const { job, info, needsUpdate, loaded, busy, error, refresh, request } = useReportAnalysis(
  () => props.newsId,
  () => emit('expired'),
  () => emit('ready'),
);
</script>

<template>
  <component
    :is="job?.result && job.status === 'succeeded' ? 'details' : 'section'"
    class="reader-fold"
    data-disclosure="analysis"
  >
    <summary v-if="job?.result && job.status === 'succeeded'">
      <VIcon :icon="mdiBookOpenPageVariantOutline" size="20" />AI 解读与引用<VIcon
        class="fold-indicator"
        :icon="mdiChevronDown"
        size="20"
      />
    </summary>
    <h3 v-else class="reader-section-title">
      <VIcon :icon="mdiBookOpenPageVariantOutline" size="20" />AI 解读与引用
    </h3>
    <div class="news-analysis reader-fold-body">
      <p v-if="error" class="message error" role="alert">
        {{ error }}
        <VBtn variant="text" @click="refresh(true)">重新读取</VBtn>
      </p>
      <p v-if="!loaded && !error" role="status">正在读取解读状态…</p>
      <div v-if="loaded && !job" class="message">
        这篇报道尚无 AI 解读。<InlineAction
          v-if="info?.configured && info.settings.enabled"
          :disabled="busy"
          @activate="request"
          >{{ busy ? '正在安排…' : '请求解读' }}</InlineAction
        >
        <span v-else-if="info?.configured">AI 解读尚未启用。</span>
        <span v-else>服务端 AI 配置尚未就绪。</span>
      </div>
      <AnalysisResult v-if="job" :job="job" :article="article" @cite="emit('cite', $event)" />
      <template
        v-if="job && info?.configured && info.settings.enabled && (needsUpdate || canRetry(job))"
      >
        <p v-if="!needsUpdate && canRetry(job)" class="caption">
          重试可能产生新费用，原调用的未结预留仍计入预算；每份内容最多尝试 3 次。
        </p>
        <VBtn variant="text" :disabled="busy" @click="request">{{
          needsUpdate ? '解读最新版本' : '重试解读'
        }}</VBtn>
      </template>
    </div>
  </component>
</template>
