<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Checkbox as VarCheckbox,
  CheckboxGroup as VarCheckboxGroup,
  Input as VarInput,
  Switch as VarSwitch,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { fullMinute } from '../date-format';
import { reminderState, type ReminderData, type ReminderSettings } from '../reminders';
import { returnToLinkedItem } from '../workspace-navigation';
import NotificationSettingsLinks from './NotificationSettingsLinks.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import ReportCollapse from './ReportCollapse.vue';
import SettingsDevices from './SettingsDevices.vue';
import { useCalendarRefresh } from './use-calendar-refresh';
import { useSettingsWriteQueue } from './use-settings-write-queue';

const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
const history = router.options.history;
const root = ref<HTMLElement>();
const data = ref<ReminderData>();
const showWatches = ref(history.state.showReminderWatches === true);
function asDraft(settings: ReminderSettings) {
  return {
    ...settings,
    fund_codes: settings.fund_codes.join('、'),
    early_hours: String(settings.early_hours),
    late_minutes: String(settings.late_minutes),
  };
}
type Draft = ReturnType<typeof asDraft>;
const form = ref<Draft>();
const dirty = ref(false);
const reading = ref(false);
const saving = ref(false);
const readError = ref('');
const saveError = ref('');
let uncertain = false;
let readVersion = 0;
let disposed = false;
const kinds = [
  { value: 'macro', label: '宏观经济日历' },
  { value: 'monetary', label: '货币政策日历' },
  { value: 'other', label: '手工补录事件' },
];
const times = [
  { key: 'early_hours', label: '较早提醒（提前小时）', max: 168 },
  { key: 'late_minutes', label: '临近提醒（提前分钟）', max: 1440 },
] as const;
const dateOptions = [
  { key: 'date_previous', label: '前一天提醒' },
  { key: 'date_same', label: '当天提醒' },
  { key: 'fund_end', label: '基金开放最后一天提醒' },
] as const;
const codes = computed(() => [
  ...new Set(form.value?.fund_codes.split(/[\s,，、]+/).filter(Boolean)),
]);
const validCodes = computed(
  () => codes.value.length <= 100 && codes.value.every((code) => /^\d{6}$/.test(code)),
);
function validTime(value: string, max: number) {
  return /^\d+$/.test(value) && Number(value) <= max;
}
const recipients = computed(
  () =>
    form.value?.devices.filter((id) =>
      data.value?.devices.some(
        (device) => device.id === id && (!form.value?.enabled || device.active),
      ),
    ) ?? [],
);
const timeError = computed(() => {
  const draft = form.value;
  if (!draft) return '';
  const invalid = times.find((time) => !validTime(draft[time.key], time.max));
  return invalid ? invalid.label + '须为 0 至 ' + invalid.max + ' 之间的整数。' : '';
});
const incomplete = computed(
  () =>
    form.value?.enabled &&
    (!recipients.value.length ||
      recipients.value.length > 20 ||
      !validCodes.value ||
      timeError.value),
);

function sameSettings(a: ReminderSettings, b: ReminderSettings) {
  return (
    a.enabled === b.enabled &&
    a.early_hours === b.early_hours &&
    a.late_minutes === b.late_minutes &&
    a.date_previous === b.date_previous &&
    a.date_same === b.date_same &&
    a.fund_end === b.fund_end &&
    (['devices', 'kinds', 'fund_codes'] as const).every(
      (key) =>
        a[key].length === b[key].length && a[key].every((value, index) => value === b[key][index]),
    )
  );
}
function rememberDraft() {
  if (history.location === route.fullPath)
    history.replace(route.fullPath, {
      reminderDraft: dirty.value ? JSON.stringify(form.value) : null,
    });
}

const writes = useSettingsWriteQueue(async () => {
  const draft = form.value;
  const saved = data.value?.settings;
  if (disposed || !draft || !saved || !dirty.value || incomplete.value || saveError.value) return;
  // Pausing must still work while a number or fund code is only partly entered.
  const submitted: ReminderSettings = {
    ...draft,
    devices: recipients.value,
    fund_codes: validCodes.value ? codes.value : saved.fund_codes,
    early_hours: validTime(draft.early_hours, 168) ? Number(draft.early_hours) : saved.early_hours,
    late_minutes: validTime(draft.late_minutes, 1440)
      ? Number(draft.late_minutes)
      : saved.late_minutes,
  };
  if (!uncertain && sameSettings(saved, submitted)) {
    dirty.value = false;
    if (!draft.enabled) form.value = asDraft(saved);
    rememberDraft();
    return;
  }
  saving.value = true;
  ++readVersion;
  reading.value = false;
  try {
    const confirmed = await api<ReminderSettings>('reminders/settings', 'PUT', submitted);
    if (disposed || !data.value) return;
    uncertain = false;
    data.value.settings = confirmed;
    if (form.value === draft) {
      dirty.value = false;
      if (!draft.enabled) form.value = asDraft(confirmed);
    }
    rememberDraft();
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      uncertain = true;
      if (form.value === draft)
        saveError.value = cause instanceof Error ? cause.message : '请重试。';
    }
  } finally {
    saving.value = false;
  }
  if (!disposed && !dirty.value) void load();
});

function edit(patch: Partial<Draft>) {
  if (!form.value) return;
  form.value = { ...form.value, ...patch };
  dirty.value = true;
  saveError.value = '';
  rememberDraft();
  writes.schedule();
}

function follow(event: MouseEvent, target: { name: string; params?: { id: string } }) {
  const link = event.currentTarget as HTMLElement;
  history.replace(route.fullPath, {
    reminderFocus: link.id,
    showReminderWatches: showWatches.value,
    reminderScroll: link.closest('.reader-scroll')?.scrollTop ?? 0,
  });
  if (returnToLinkedItem(router, event, target)) return;
  void router.push({
    ...target,
    state: {
      linkedFrom: route.fullPath,
      reportView: history.state.reportView,
      calendarReader: history.state.calendarReader,
    },
  });
}
const eventTarget = (id: string) => ({ name: 'calendar-event', params: { id } });

async function load() {
  if (saving.value) return;
  const current = ++readVersion;
  const first = !data.value;
  reading.value = true;
  try {
    const next = await api<ReminderData>('reminders');
    if (current !== readVersion) return;
    if (
      !dirty.value &&
      (!form.value || !data.value || !sameSettings(data.value.settings, next.settings))
    )
      form.value = asDraft(next.settings);
    data.value = next;
    readError.value = '';
    if (dirty.value && !saveError.value && !incomplete.value) writes.schedule();
    await nextTick();
    if (disposed) return;
    if (first && typeof history.state.reminderFocus === 'string') {
      const target = document.getElementById(history.state.reminderFocus);
      // Varlet reveals restored collapse content after its children have registered.
      if (target && !target.getClientRects().length)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (disposed) return;
      const port = root.value?.closest('.reader-scroll');
      if (port && (document.activeElement === document.body || port.querySelector('h1:focus'))) {
        port.scrollTop = Number(history.state.reminderScroll) || 0;
        (target ?? root.value?.querySelector<HTMLElement>('[role="switch"] [tabindex="0"]'))?.focus(
          { preventScroll: true },
        );
      }
    }
  } catch (cause) {
    if (current !== readVersion) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else readError.value = cause instanceof Error ? cause.message : '暂时无法读取日历提醒设置。';
  } finally {
    if (current === readVersion) reading.value = false;
  }
}
function retry() {
  saveError.value = '';
  writes.retry();
}
onMounted(() => {
  if (typeof history.state.reminderDraft === 'string') {
    form.value = JSON.parse(history.state.reminderDraft) as Draft;
    dirty.value = true;
    uncertain = true;
  }
  void load();
});
useCalendarRefresh(() => {
  if (!reading.value && !saving.value) void load();
});
onUnmounted(() => {
  disposed = true;
  ++readVersion;
});
</script>

<template>
  <div ref="root">
    <ReaderRetryMessage v-if="readError" :message="readError" @retry="load" />
    <p v-if="!data && reading" role="status">正在读取日历提醒设置…</p>
    <template v-if="form && data">
      <VarCard variant="filled">
        <VarCell
          title="开启日历自动提醒"
          title-class="appearance-row-title"
          description="按已入历的事件发送提醒。事件改期或取消后，待发送计划会重新计算。"
        >
          <template #extra>
            <VarSwitch
              aria-label="开启日历自动提醒"
              :model-value="form.enabled"
              @update:model-value="edit({ enabled: $event })"
            />
          </template>
        </VarCell>
      </VarCard>
      <ReaderRetryMessage
        v-if="saveError"
        :message="'提醒设置尚未保存。' + saveError"
        @retry="retry"
      />
      <template v-if="form.enabled">
        <SettingsDevices
          :devices="data.devices"
          :selected="recipients"
          :limit="20"
          @update:selected="edit({ devices: $event })"
        />
        <section class="appearance-section" aria-label="关注范围">
          <h2>关注范围</h2>
          <VarCard variant="filled">
            <VarCheckboxGroup
              class="push-choices"
              :model-value="form.kinds"
              @update:model-value="edit({ kinds: $event })"
            >
              <VarCheckbox v-for="kind in kinds" :key="kind.value" :checked-value="kind.value">
                {{ kind.label }}
              </VarCheckbox>
            </VarCheckboxGroup>
            <div class="reminder-fields">
              <VarInput
                variant="outlined"
                size="small"
                placeholder="关注基金代码"
                aria-label="关注基金代码"
                :model-value="form.fund_codes"
                @update:model-value="edit({ fund_codes: $event })"
              />
              <p v-if="!validCodes" role="status">
                请填写六位基金代码，用逗号或空格分隔，最多 100 个。
              </p>
              <p v-else>
                多个六位代码用逗号或空格分隔。仅提醒已确认入历的基金公告，也可在事件详情中单独关注。
              </p>
            </div>
          </VarCard>
        </section>
        <section class="appearance-section" aria-label="有具体时刻的事件">
          <h2>有具体时刻的事件</h2>
          <VarCard variant="filled">
            <div class="reminder-fields">
              <div class="reminder-times">
                <VarInput
                  v-for="time in times"
                  :key="time.key"
                  size="small"
                  variant="outlined"
                  inputmode="numeric"
                  :placeholder="time.label"
                  :aria-label="time.label"
                  :model-value="form[time.key]"
                  @update:model-value="edit({ [time.key]: $event })"
                />
              </div>
              <p v-if="timeError" role="status">{{ timeError }}</p>
              <p v-else>默认提前 24 小时和 30 分钟。填 0 关闭对应提醒，时点重合时只发送一次。</p>
            </div>
          </VarCard>
        </section>
        <section class="appearance-section" aria-label="只有日期的事件">
          <h2>只有日期的事件</h2>
          <VarCard variant="filled">
            <VarCell
              v-for="option in dateOptions"
              :key="option.key"
              :title="option.label"
              title-class="appearance-row-title"
              :description="option.key === 'fund_end' ? '基金实际受理时间以公告为准。' : undefined"
            >
              <template #extra>
                <VarSwitch
                  :aria-label="option.label"
                  :model-value="form[option.key]"
                  @update:model-value="edit({ [option.key]: $event })"
                />
              </template>
            </VarCell>
            <p class="settings-hint">按勾选的日期，在北京时间 09:00 提醒。</p>
          </VarCard>
        </section>
        <section class="appearance-section" aria-label="待发送计划">
          <div class="reminder-plan-heading">
            <h2>待发送计划</h2>
            <VarButton text size="small" type="primary" :disabled="reading || saving" @click="load"
              >刷新计划</VarButton
            >
          </div>
          <VarCard variant="filled">
            <p v-if="!data.upcoming.length" class="reminder-note">
              暂无待发送提醒。选好接收设备并关注未来事件后，计划会显示在这里。
            </p>
            <ol v-else class="planned-list">
              <li v-for="(item, index) in data.upcoming" :key="item.id">
                <VarCell :border="index < data.upcoming.length - 1">
                  <div class="delivery-meta">
                    {{ fullMinute.format(item.scheduled_at * 1000) }} · {{ item.label }} ·
                    {{ reminderState(item) }}
                  </div>
                  <a
                    :id="'reminder-plan-' + item.id"
                    class="delivery-title"
                    :href="router.resolve(eventTarget(item.event_id)).href"
                    @click.left.exact.prevent="follow($event, eventTarget(item.event_id))"
                  >
                    {{ item.title }}
                  </a>
                  <div v-if="item.body" class="delivery-detail">{{ item.body }}</div>
                  <div v-if="item.error" class="delivery-error">
                    {{ item.error }} · 将按有效期重试
                  </div>
                </VarCell>
              </li>
            </ol>
          </VarCard>
        </section>
        <section
          v-if="data.watches.length"
          class="appearance-section"
          aria-label="单独调整关注的事件"
        >
          <VarCard variant="filled">
            <ReportCollapse
              v-model="showWatches"
              :title="'单独调整关注的事件 · ' + data.watches.length"
              icon="calendar-month-outline"
            >
              <p class="reminder-note">
                在事件详情中单独关注或取消关注后，该事件优先使用这里的选择。可进入详情恢复默认关注规则。
              </p>
              <ul class="planned-list">
                <li v-for="(watch, index) in data.watches" :key="watch.event_id">
                  <VarCell :border="index < data.watches.length - 1">
                    <a
                      :id="'reminder-watch-' + watch.event_id"
                      class="delivery-title"
                      :href="router.resolve(eventTarget(watch.event_id)).href"
                      @click.left.exact.prevent="follow($event, eventTarget(watch.event_id))"
                    >
                      {{ watch.title }}
                    </a>
                    <div class="delivery-detail">
                      {{ watch.enabled ? '单独关注' : '单独关闭' }}
                    </div>
                  </VarCell>
                </li>
              </ul>
            </ReportCollapse>
          </VarCard>
        </section>
      </template>
      <NotificationSettingsLinks records="reminder-history" @follow="follow" />
      <footer v-if="form.enabled" class="push-footer">
        计划按北京时间列出最近 30 条。发送有效期最长 10
        分钟，有具体时刻的事件最迟在开始时截止。已过的提醒时点不会补发。
      </footer>
    </template>
  </div>
</template>

<style scoped>
.reminder-fields {
  --input-input-font-size: 14px;
  --field-decorator-placeholder-size: 14px;
}

.reminder-plan-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.reminder-fields,
.reminder-note {
  padding: 12px 18px;
}

.reminder-fields p,
.reminder-note {
  margin: 8px 0;
  color: var(--color-on-surface-variant);
  font-size: 14px;
  line-height: 1.5;
}

.reminder-times {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: 12px;
}

.planned-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
