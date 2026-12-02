<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Checkbox as VarCheckbox,
  CheckboxGroup as VarCheckboxGroup,
  Switch as VarSwitch,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import type { NewsPushData, NewsPushSettings } from '../news-push';
import NotificationSettingsLinks from './NotificationSettingsLinks.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import ReportCollapse from './ReportCollapse.vue';
import SettingsDevices from './SettingsDevices.vue';
import { useCalendarRefresh } from './use-calendar-refresh';
import { useSettingsWriteQueue } from './use-settings-write-queue';

const emit = defineEmits<{ expired: [] }>();
const data = ref<NewsPushData>();
const form = ref<NewsPushSettings>();
const saving = ref(false);
const reading = ref(false);
const readError = ref('');
const saveError = ref('');
const unconfirmed = ref(false);
const showRules = ref(false);
const router = useRouter();
const route = useRoute();
const history = router.options.history;
const topics = [
  { key: 'categories', title: '关注类别' },
  { key: 'industries', title: '关注行业' },
] as const;
const dirty = computed(() => {
  const draft = form.value;
  const saved = data.value?.settings;
  if (!draft || !saved || unconfirmed.value) return !!draft;
  return (
    draft.enabled !== saved.enabled ||
    !sameSelection(draft.categories, saved.categories) ||
    !sameSelection(draft.industries, saved.industries) ||
    !sameSelection(draft.devices, saved.devices)
  );
});
function sameSelection<T>(first: T[], second: T[]) {
  return first.length === second.length && first.every((value) => second.includes(value));
}
const needsScope = computed(
  () => !!form.value?.enabled && !form.value.categories.length && !form.value.industries.length,
);
const incomplete = computed(
  () => form.value?.enabled && (needsScope.value || !form.value.devices.length),
);
const writes = useSettingsWriteQueue(async () => {
  if (!disposed && data.value && form.value && dirty.value && !incomplete.value && !saveError.value)
    await save(form.value);
});
let revision = 0;
let disposed = false;

function rememberDraft() {
  if (history.location === route.fullPath)
    history.replace(route.fullPath, {
      pushDraft: dirty.value || saving.value ? JSON.stringify(form.value) : null,
    });
}

async function load() {
  if (saving.value) return;
  const current = ++revision;
  reading.value = true;
  try {
    const next = await api<NewsPushData>('news-push');
    if (current !== revision) return;
    const keepDraft = dirty.value;
    data.value = next;
    if (!keepDraft) form.value = structuredClone(next.settings);
    else if (form.value) form.value = withAvailableDevices(form.value);
    unconfirmed.value = false;
    readError.value = '';
    if (!dirty.value && history.state.pushDraft) {
      saveError.value = '';
      rememberDraft();
    }
    if (dirty.value && !saveError.value && !incomplete.value) writes.schedule();
    const { pushScroll } = history.state;
    if (typeof pushScroll === 'number') {
      await nextTick();
      if (disposed) return;
      const id = history.state.pushFocus;
      const link = document.getElementById(typeof id === 'string' ? id : 'link-news-notifications');
      const port = link?.closest('.reader-scroll');
      if (port && (document.activeElement === document.body || port.querySelector('h1:focus'))) {
        port.scrollTop = pushScroll;
        link?.focus({ preventScroll: true });
      }
      history.replace(route.fullPath, { pushScroll: null });
    }
  } catch (cause) {
    if (current !== revision) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else readError.value = cause instanceof Error ? cause.message : '暂时无法读取报道推送设置';
  } finally {
    if (current === revision) reading.value = false;
  }
}

async function save(submitted: NewsPushSettings) {
  saving.value = true;
  ++revision;
  reading.value = false;
  saveError.value = '';
  try {
    const saved = await api<NewsPushSettings>('news-push/settings', 'PUT', submitted);
    if (disposed || !data.value) return;
    if (form.value === submitted) form.value = structuredClone(saved);
    data.value.settings = saved;
    unconfirmed.value = false;
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      unconfirmed.value = !(cause instanceof ApiError && cause.status < 500);
      if (form.value === submitted)
        saveError.value = cause instanceof Error ? cause.message : '保存失败，请重试。';
    }
  } finally {
    saving.value = false;
    if (!disposed) rememberDraft();
  }
}

function withAvailableDevices(draft: NewsPushSettings) {
  const devices = draft.devices.filter((id) =>
    data.value?.devices.some((device) => device.id === id && (!draft.enabled || device.active)),
  );
  return devices.length === draft.devices.length ? draft : { ...draft, devices };
}

function edit(patch: Partial<NewsPushSettings>) {
  if (!form.value) return;
  form.value = withAvailableDevices({ ...form.value, ...patch });
  saveError.value = '';
  rememberDraft();
  writes.schedule();
}

function retrySave() {
  saveError.value = '';
  writes.retry();
}

function follow(event: MouseEvent, target: { name: string }) {
  const link = event.currentTarget as HTMLAnchorElement;
  history.replace(route.fullPath, {
    pushFocus: link.id,
    pushScroll: link.closest('.reader-scroll')?.scrollTop ?? 0,
  });
  void router.push({
    ...target,
    state: {
      linkedFrom: route.fullPath,
      reportView: history.state.reportView,
      calendarReader: history.state.calendarReader,
    },
  });
}

onMounted(() => {
  const { pushDraft } = history.state;
  if (typeof pushDraft === 'string') form.value = JSON.parse(pushDraft) as NewsPushSettings;
  void load();
});
useCalendarRefresh(() => {
  if (!saving.value && !reading.value) void load();
});
onUnmounted(() => {
  disposed = true;
  ++revision;
});
</script>

<template>
  <ReaderRetryMessage v-if="readError" :message="readError" @retry="load" />
  <p v-if="!data && reading" role="status">正在读取报道推送设置…</p>
  <template v-if="data && form">
    <VarCard variant="filled">
      <VarCell
        title="开启报道推送"
        title-class="appearance-row-title"
        description="仅推送规则判定为重要、且命中任一关注类别或行业的报道。"
      >
        <template #extra
          ><VarSwitch
            :model-value="form.enabled"
            aria-label="开启报道推送"
            @update:model-value="edit({ enabled: $event })"
        /></template>
      </VarCell>
    </VarCard>
    <ReaderRetryMessage
      v-if="saveError"
      :message="'推送设置尚未保存。' + saveError"
      @retry="retrySave"
    />
    <template v-if="form.enabled">
      <section
        v-for="topic in topics"
        :key="topic.key"
        class="appearance-section"
        :aria-label="topic.title"
      >
        <h2>{{ topic.title }}</h2>
        <VarCard variant="filled">
          <VarCheckboxGroup
            :model-value="form[topic.key]"
            class="push-choices"
            @update:model-value="edit({ [topic.key]: $event })"
          >
            <VarCheckbox
              v-for="option in data[topic.key]"
              :key="option.id"
              :checked-value="option.id"
              >{{ option.name }}</VarCheckbox
            >
          </VarCheckboxGroup>
          <p v-if="needsScope && topic.key === 'categories'" class="settings-hint" role="status">
            在关注类别或关注行业中至少勾选一项。
          </p>
        </VarCard>
      </section>
      <SettingsDevices
        :devices="data.devices"
        :selected="form.devices"
        @update:selected="edit({ devices: $event })"
      />
      <section class="appearance-section" aria-label="推送状态">
        <h2>推送状态</h2>
        <VarCard variant="filled">
          <VarCell
            :title="data.settings.enabled ? '报道推送已开启' : '报道推送已暂停'"
            :description="`已保存 ${data.settings.categories.length} 个类别、${data.settings.industries.length} 个行业和 ${data.settings.devices.length} 台设备。`"
          >
            <template #extra
              ><VarButton
                text
                size="small"
                type="primary"
                :disabled="saving || reading"
                @click="load"
                >刷新状态</VarButton
              ></template
            >
          </VarCell>
          <p v-if="data.backlog" class="push-device-empty">
            待检查 {{ data.backlog }} 条新增或修订记录。
          </p>
          <ReportCollapse v-model="showRules" title="推送规则" icon="information-outline">
            <ul class="push-rules">
              <li>只处理近 30 分钟的新消息，入队后 15 分钟过期。</li>
              <li>24 小时内原文链接或完整正文相同的报道合并。仅标题相似的报道分别处理。</li>
              <li>同一来源的重要报道在关键数字或状态词变化时再次提醒。</li>
              <li>通知基于来源事实和规则重要性生成，来源发布时间未知时标明，不额外调用 AI。</li>
            </ul>
          </ReportCollapse>
        </VarCard>
      </section>
    </template>
    <NotificationSettingsLinks records="news-notifications" @follow="follow" />
    <footer v-if="form.enabled" class="push-footer">
      更改关注范围或接收设备后，待发送的报道通知会撤销。后续报道按新设置推送。
    </footer>
  </template>
</template>

<style scoped>
.push-rules {
  padding-inline-start: 1.25rem;
}

.push-rules li + li {
  margin-top: 6px;
}
</style>
