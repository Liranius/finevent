<script setup lang="ts">
import { mdiBookOpenPageVariantOutline, mdiChevronDown } from '@mdi/js';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { VBtn, VIcon } from 'vuetify/components';

import { canRetry, type AIJob, type AIOverview } from '../ai';
import { api, ApiError } from '../api';
import type { NewsEntry } from '../news';
import AnalysisResult from './AnalysisResult.vue';
import InlineAction from './InlineAction.vue';
const props = defineProps<{ newsId: number; article?: NewsEntry }>();
const emit = defineEmits<{ expired: []; ready: []; cite: [text: string] }>();
const job = ref<AIJob | null>(null);
const info = ref<AIOverview | null>(null);
const needsUpdate = computed(
  () =>
    job.value &&
    (job.value.stale ||
      job.value.model !== info.value?.model ||
      ['superseded', 'config_changed'].includes(job.value.status)),
);
const loaded = ref(false),
  busy = ref(false),
  error = ref('');
let disposed = false,
  refreshing = false,
  refreshRequest = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function failure(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '解读暂时无法读取';
}
async function refresh(manual = false) {
  if ((refreshing && !manual) || disposed) return;
  clearTimeout(timer);
  const request = ++refreshRequest;
  refreshing = true;
  if (manual) error.value = '';
  try {
    const [detail, status] = await Promise.all([
      api<{ job: AIJob | null }>(`news/${props.newsId}/analysis`),
      api<AIOverview>('ai'),
    ]);
    if (!disposed && request === refreshRequest) {
      job.value = detail.job;
      info.value = status;
      loaded.value = true;
    }
  } catch (cause) {
    if (!disposed && request === refreshRequest) error.value = failure(cause);
  } finally {
    if (!disposed && request === refreshRequest) {
      refreshing = false;
      const pending =
        job.value?.status === 'running' ||
        (job.value?.status === 'queued' && info.value?.settings.enabled);
      timer = setTimeout(visible, pending ? 5000 : 30000);
    }
  }
}
async function request() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api(`news/${props.newsId}/analysis`, 'POST', {
      retry: Boolean(job.value && !needsUpdate.value && canRetry(job.value)),
    });
    await refresh(true);
  } catch (cause) {
    if (!disposed) error.value = failure(cause);
  } finally {
    if (!disposed) busy.value = false;
  }
}
function visible() {
  if (document.visibilityState === 'visible') void refresh();
}
onMounted(async () => {
  const initial = refresh();
  document.addEventListener('visibilitychange', visible);
  await initial;
  if (!disposed) emit('ready');
});
onUnmounted(() => {
  disposed = true;
  clearTimeout(timer);
  document.removeEventListener('visibilitychange', visible);
});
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
