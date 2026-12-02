<script setup lang="ts">
import {
  Button as VarButton,
  Cell as VarCell,
  Icon as VarIcon,
  Ripple as vRipple,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { aiState, type AIOverview } from '../ai';
import { api, ApiError } from '../api';
import { newsTime } from '../news';
import AIHistoryRecord from './AIHistoryRecord.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { restoreReportFocus, useReportPanels } from './report-panels';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
const { remember } = useReportPanels();
const root = ref<HTMLElement>();
const recent = ref<AIOverview['recent']>();
const busy = ref(false);
const error = ref('');
const record = computed(() => (typeof route.query.record === 'string' ? route.query.record : ''));
let disposed = false;

async function refresh() {
  if (busy.value) return;
  busy.value = true;
  try {
    const data = await api<AIOverview>('ai');
    if (disposed) return;
    const retryFocused = root.value
      ?.querySelector('[role="alert"]')
      ?.contains(document.activeElement);
    recent.value = data.recent;
    error.value = '';
    await nextTick();
    if (retryFocused && document.activeElement === document.body) focusRefresh();
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else error.value = cause instanceof Error ? cause.message : '暂时无法读取解读记录';
  } finally {
    busy.value = false;
  }
}
function focusRefresh() {
  root.value
    ?.querySelector<HTMLButtonElement>('.history-toolbar button')
    ?.focus({ preventScroll: true });
}
function recordRoute(id?: string) {
  return {
    path: route.path,
    hash: route.hash,
    query: { ...route.query, record: id, panel: undefined, item: undefined },
  };
}
function open(id: string, event: MouseEvent) {
  remember(event.currentTarget as HTMLElement);
  void router.push(recordRoute(id));
}
function close() {
  const list = recordRoute();
  if (router.options.history.state.back === router.resolve(list).fullPath) router.back();
  else void router.replace(list);
}
watch(record, async (id, previous) => {
  if (id || !previous) return;
  await nextTick();
  if (root.value && !restoreReportFocus(root.value)) focusRefresh();
});
onMounted(refresh);
useCalendarRefresh(() => void refresh());
onUnmounted(() => {
  disposed = true;
});
</script>

<template>
  <section ref="root" aria-label="最近解读记录">
    <div class="history-toolbar">
      <h2>最近解读记录</h2>
      <VarButton
        text
        type="primary"
        aria-label="刷新解读记录"
        :aria-busy="busy"
        :aria-disabled="busy"
        @click="refresh"
      >
        <VarIcon name="refresh" aria-hidden="true" />刷新
      </VarButton>
    </div>
    <ReaderRetryMessage v-if="error" :message="error" @retry="refresh" />
    <p v-if="!recent && busy" role="status">正在读取解读记录…</p>
    <p v-else-if="recent?.length === 0">尚无解读任务。启用 AI 解读后，可在报道详情请求解读。</p>
    <template v-if="recent?.length">
      <ol class="delivery-list">
        <li v-for="(entry, index) in recent" :key="entry.id">
          <a
            :id="'ai-record-' + entry.id"
            v-ripple
            class="settings-entry history-entry"
            :href="router.resolve(recordRoute(entry.id)).href"
            aria-haspopup="dialog"
            @click.left.exact.prevent="open(entry.id, $event)"
          >
            <VarCell :border="index < recent.length - 1">
              <span class="delivery-meta"
                >{{ newsTime(entry.created) }} · {{ aiState[entry.status] ?? entry.status }}</span
              >
              <strong class="delivery-title">{{ entry.title || '查看解读记录' }}</strong>
              <p v-if="entry.error" class="delivery-error">{{ entry.error }}</p>
              <template #extra><VarIcon name="chevron-right" aria-hidden="true" /></template>
            </VarCell>
          </a>
        </li>
      </ol>
      <p class="settings-hint">显示最近 20 项，解读及输入快照至少保留一年。</p>
    </template>
    <AIHistoryRecord :record="record" @back="close" @expired="emit('expired')" />
  </section>
</template>

<style scoped>
.history-entry {
  border-radius: 0;
  overflow-wrap: anywhere;
}
</style>
