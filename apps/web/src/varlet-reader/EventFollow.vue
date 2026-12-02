<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Cell as VarCell,
  Icon as VarIcon,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { fullMinute } from '../date-format';
import type { EventReminder } from '../reminders';
import { returnToLinkedItem } from '../workspace-navigation';
import { useCalendarRefresh } from './use-calendar-refresh';

const router = useRouter();
const route = useRoute();
const settings = { name: 'reminders' };
function openSettings(event: MouseEvent) {
  if (returnToLinkedItem(router, event, settings)) return;
  const link = event.currentTarget as HTMLElement;
  const history = router.options.history;
  history.replace(route.fullPath, {
    reportFocus: link.id,
    reportTop: link.getBoundingClientRect().top,
  });
  void router.push({
    ...settings,
    state: {
      linkedFrom: route.fullPath,
      calendarReader: history.state.calendarReader,
      reportView: history.state.reportView,
    },
  });
}
const props = defineProps<{ eventId: string; cancelled: boolean }>();
const emit = defineEmits<{ expired: [] }>();
const state = ref<EventReminder>();
const phase = ref<'idle' | 'read' | 'save'>('idle');
const error = ref('');
const controls = ref<HTMLElement>();
let request = 0;
const hasOverride = computed(() => !!state.value && state.value.override !== null && !error.value);
const rule = computed(() => {
  if (!state.value) return '';
  if (state.value.override === null)
    return state.value.followed ? '按默认规则关注' : '按默认规则未关注';
  return state.value.followed ? '已单独关注' : '已单独取消关注';
});
const reason = computed(() => {
  if (!state.value) return '';
  if (props.cancelled) return '事件已取消，尚未发送的提醒将撤销。';
  if (!state.value.enabled) return '自动提醒已暂停，关注设置仍会保留。';
  if (!state.value.active_devices) return '没有可用的接收设备，暂时无法发送提醒。';
  if (!state.value.followed) return '此事件未关注，不安排提醒。';
  if (!state.value.upcoming.length) return '暂无待发送提醒，已过的提醒时点不补发。';
  return '';
});

// GET reads the effective rule and the resulting schedule after a write. An older poll must
// never replace that response, including when it finishes after the user leaves the event.
async function update(override?: boolean | null) {
  const writing = override !== undefined;
  if (override === null && (!hasOverride.value || phase.value !== 'idle')) return;
  if (phase.value === 'save' || (!writing && phase.value === 'read')) return;
  const current = ++request;
  const path = 'reminders/events/' + encodeURIComponent(props.eventId);
  phase.value = writing ? 'save' : 'read';
  const restoreFocus = override === null && document.activeElement?.id === 'restore-event-rule';
  let saved = false;
  try {
    if (writing) {
      if (override === null) await api(path, 'DELETE');
      else await api(path, 'PUT', { enabled: override });
      if (current !== request) return;
      saved = true;
    }
    const next = await api<EventReminder>(path);
    if (current !== request) return;
    state.value = next;
    error.value = '';
  } catch (cause) {
    if (current !== request) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else if (saved) error.value = '关注设置已保存，暂时无法读取最新状态。';
    else
      error.value = writing
        ? '未能确认保存结果，请重新读取关注状态。'
        : '暂时无法读取关注与提醒状态。';
  } finally {
    if (current === request) phase.value = 'idle';
  }
  if (restoreFocus && !error.value) {
    await nextTick();
    if (document.activeElement === document.body)
      controls.value?.querySelector('button')?.focus({ preventScroll: true });
  }
}
onMounted(() => void update());
onUnmounted(() => request++);
useCalendarRefresh(() => {
  if (!error.value) void update();
}, 10_000);
onBeforeRouteUpdate(() => phase.value !== 'save');
onBeforeRouteLeave(() => phase.value !== 'save');
</script>

<template>
  <section class="report-followup" aria-labelledby="event-reminders">
    <header ref="controls" class="calendar-link-header">
      <h2 id="event-reminders">事件提醒</h2>
      <div>
        <VarButton
          v-if="hasOverride"
          id="restore-event-rule"
          text
          type="warning"
          size="small"
          :disabled="phase !== 'idle'"
          @click="update(null)"
        >
          <VarIcon name="share-outline" aria-hidden="true" style="transform: scaleX(-1)" />
          恢复默认关注规则
        </VarButton>
        <VarButton
          v-if="state"
          size="small"
          text
          type="primary"
          :aria-pressed="state.followed"
          :disabled="phase === 'save' || !!error"
          @click="update(!state.followed)"
        >
          <VarIcon name="bell-outline" aria-hidden="true" />
          {{ state.followed ? '取消关注此事件' : '关注此事件' }}
        </VarButton>
      </div>
    </header>
    <VarAlert v-if="error" type="warning" variant="tonal" role="alert">
      {{ error }}
      <VarButton text size="small" :disabled="phase !== 'idle'" @click="update()">重试</VarButton>
    </VarAlert>
    <template v-else-if="state">
      <div class="byline">
        <span role="status">{{ rule }}</span>
      </div>
      <VarAlert v-if="reason" variant="tonal" type="info" role="status" style="margin-top: 8px">{{
        reason
      }}</VarAlert>
      <ul v-else class="calendar-link-list" aria-label="待发送提醒">
        <li v-for="item in state.upcoming" :key="item.id">
          <VarCell :description="item.label">
            <span v-if="item.scheduled_at === state.upcoming[0]?.scheduled_at">下一次提醒 · </span>
            <time :datetime="new Date(item.scheduled_at * 1000).toISOString()">{{
              fullMinute.format(item.scheduled_at * 1000)
            }}</time>
            （北京时间）
          </VarCell>
        </li>
      </ul>
    </template>
    <p v-else role="status" class="caption">正在读取关注与提醒状态…</p>
    <a
      id="event-reminder-settings"
      class="delivery-title"
      :href="router.resolve(settings).href"
      @click.left.exact.prevent="openSettings"
      >日历提醒设置</a
    >
  </section>
</template>
