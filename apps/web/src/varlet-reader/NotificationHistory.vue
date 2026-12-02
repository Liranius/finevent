<script setup lang="ts">
import { Button as VarButton, Cell as VarCell, Chip as VarChip, Icon as VarIcon } from '@varlet/ui';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { newsTime } from '../news';
import type { NewsPushData } from '../news-push';
import { reminderState, type ReminderData } from '../reminders';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const props = defineProps<{ reports: boolean }>();
const emit = defineEmits<{ expired: [] }>();
type Entry = NewsPushData['history'][number] | ReminderData['history'][number];
const route = useRoute();
const router = useRouter();
const history = router.options.history;
const entries = ref<Entry[]>();
const busy = ref(false);
const error = ref('');
const root = ref<HTMLElement>();
let disposed = false;

const timestamps = [
  { field: 'accepted_at', label: '推送服务接受' },
  { field: 'received_at', label: '设备回执' },
  { field: 'clicked_at', label: '点击' },
] as const;

function target(item: Entry) {
  return 'news_id' in item
    ? { name: 'news-detail', params: { id: item.news_id } }
    : { name: 'calendar-event', params: { id: item.event_id } };
}

function openRecord(item: Entry, event: MouseEvent) {
  const link = event.currentTarget as HTMLAnchorElement;
  history.replace(route.fullPath, {
    deliveryId: item.id,
    deliveryTop: link.getBoundingClientRect().top,
  });
  void router.push({
    ...target(item),
    state: {
      linkedFrom: route.fullPath,
      reportView: history.state.reportView,
      calendarReader: history.state.calendarReader,
    },
  });
}

async function load() {
  if (busy.value) return;
  busy.value = true;
  const firstLoad = !entries.value;
  try {
    const result = await api<{ history: Entry[] }>(props.reports ? 'news-push' : 'reminders');
    if (disposed) return;
    const retryFocused = root.value
      ?.querySelector('[role="alert"]')
      ?.contains(document.activeElement);
    entries.value = result.history;
    error.value = '';
    await nextTick();
    if (disposed) return;
    const { deliveryId, deliveryTop } = history.state;
    if (firstLoad && typeof deliveryId === 'number' && typeof deliveryTop === 'number') {
      const link = document.getElementById('delivery-' + deliveryId);
      const port = link?.closest('.reader-scroll');
      if (
        link &&
        port &&
        (document.activeElement === document.body || port.querySelector('h1:focus'))
      ) {
        port.scrollTop += link.getBoundingClientRect().top - deliveryTop;
        link.focus({ preventScroll: true });
      }
    }
    if (retryFocused && document.activeElement === document.body)
      root.value
        ?.querySelector<HTMLButtonElement>('.history-toolbar button')
        ?.focus({ preventScroll: true });
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else error.value = cause instanceof Error ? cause.message : '暂时无法读取通知记录';
  } finally {
    busy.value = false;
  }
}

onMounted(load);
useCalendarRefresh(() => void load());
onUnmounted(() => {
  disposed = true;
});
</script>

<template>
  <section ref="root" class="notification-history" :aria-label="reports ? '最近通知' : '最近提醒'">
    <div class="history-toolbar">
      <h2>{{ reports ? '最近通知' : '最近提醒' }}</h2>
      <VarButton
        text
        type="primary"
        :aria-busy="busy"
        :aria-disabled="busy"
        :aria-label="reports ? '刷新报道通知记录' : '刷新事件提醒记录'"
        @click="load"
      >
        <VarIcon name="refresh" aria-hidden="true" />刷新
      </VarButton>
    </div>
    <ReaderRetryMessage v-if="error" :message="error" @retry="load" />
    <p v-if="!entries && busy" role="status">正在读取记录…</p>
    <p v-else-if="entries?.length === 0">
      {{ reports ? '尚无报道通知。' : '还没有事件提醒记录。' }}
    </p>
    <ol v-else-if="entries" class="delivery-list">
      <li v-for="(item, index) in entries" :key="item.id">
        <VarCell :border="index < entries.length - 1">
          <div class="delivery-meta">
            <span
              >{{ newsTime('created' in item ? item.created : item.scheduled_at) }} ·
              {{ item.label }}</span
            >
            <VarChip size="small" :type="item.status === 'failed' ? 'danger' : 'default'">{{
              reminderState(item)
            }}</VarChip>
          </div>
          <a
            v-if="target(item).params.id"
            :id="'delivery-' + item.id"
            :href="router.resolve(target(item)).href"
            class="delivery-title"
            @click.left.exact.prevent="openRecord(item, $event)"
            >{{ item.title }}</a
          >
          <strong v-else class="delivery-title"
            >{{ item.title }} · {{ reports ? '原报道已按保留期清理' : '原事件已移除' }}</strong
          >
          <p v-if="'reason' in item" class="delivery-detail">
            {{ item.reason }} · 第 {{ item.version }} 版
          </p>
          <p v-if="item.body" class="delivery-body">{{ item.body }}</p>
          <dl v-if="item.accepted_at || item.received_at || item.clicked_at" class="delivery-times">
            <template v-for="stamp in timestamps" :key="stamp.field">
              <div v-if="item[stamp.field]">
                <dt>{{ stamp.label }}</dt>
                <dd>{{ newsTime(item[stamp.field]) }}</dd>
              </div>
            </template>
          </dl>
          <p
            v-if="item.error"
            :class="item.status === 'failed' ? 'delivery-error' : 'delivery-detail'"
          >
            {{ item.error }}
          </p>
        </VarCell>
      </li>
    </ol>
  </section>
</template>
