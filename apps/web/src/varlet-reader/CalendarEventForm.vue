<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Checkbox as VarCheckbox,
  DateInput as VarDateInput,
  Form as VarForm,
  FormDetails as VarFormDetails,
  Input as VarInput,
  Option as VarOption,
  Select as VarSelect,
  SegmentedButtons as VarSegmentedButtons,
} from '@varlet/ui';
import { computed, ref, watch, type ComponentPublicInstance, type Directive } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

import { api, ApiError } from '../api';
import {
  blankEvent,
  isISODay,
  states,
  type CalendarEvent,
  type EventDetail,
  type FundDraft,
} from '../calendar';
import { fullMinute } from '../date-format';
import { safeNewsURL } from '../news';

const props = defineProps<{
  show: boolean;
  event?: CalendarEvent;
  day?: string;
  fundDraft?: FundDraft;
}>();
const emit = defineEmits<{
  back: [];
  saved: [CalendarEvent];
  refreshed: [EventDetail];
  expired: [];
}>();
const draft = ref(blankEvent());
const dates = ref({ start: '', end: '' });
const form = ref<ComponentPublicInstance>();
const typedDates = ref({ start: '', end: '' });
const busy = defineModel<boolean>('busy', { default: false });
const acknowledged = ref(false);
const conflict = ref(false);
const problem = ref('');
const visit = ref(0);
const editing = computed(() => !!props.event?.id);
const fund = computed(() => draft.value.kind === 'fund');
const minute = computed(() => draft.value.precision === 'minute');
const format = computed(() => (minute.value ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD'));
const title = computed(() =>
  props.fundDraft ? '核对基金草稿' : editing.value ? '编辑事件' : '补录事件',
);
const precisionOptions = [
  { value: 'date', label: '仅日期' },
  { value: 'minute', label: '明确时刻' },
];
const importanceOptions = [
  { value: 1, label: '一般' },
  { value: 2, label: '关注' },
  { value: 3, label: '重要' },
];
const edges = ['start', 'end'] as const;
const statusOptions = computed(() =>
  Object.entries(states).filter(
    ([key]) => editing.value || key === 'scheduled' || key === 'confirmed',
  ),
);

// DateInput labels its wrapper. Name the editable input for focus and error recovery.
const vDateLabel: Directive<HTMLElement, string> = (el, { value }) =>
  el.querySelector('input')?.setAttribute('aria-label', value);
function displayDate(value: string, precision: CalendarEvent['precision']) {
  return precision === 'minute' ? fullMinute.format(new Date(value)) : value;
}
function reset(event?: CalendarEvent) {
  draft.value = event ? { ...event } : blankEvent();
  for (const edge of edges)
    dates.value[edge] = event ? displayDate(event[edge], event.precision) : (props.day ?? '');
  typedDates.value = { ...dates.value };
  problem.value = '';
  conflict.value = false;
  acknowledged.value = false;
  visit.value++;
}
watch(
  () => props.show,
  (open) => {
    if (open) reset(props.fundDraft?.event ?? props.event);
  },
  { immediate: true },
);
onBeforeRouteLeave(() => !busy.value);
onBeforeRouteUpdate(() => !busy.value);
function precisionChanged(value: string | number) {
  if (value !== 'minute' && value !== 'date') return;
  draft.value.precision = value;
  for (const edge of edges) {
    const day = dates.value[edge].slice(0, 10);
    setDate(edge, value === 'date' && isISODay(day) ? day : '');
  }
}
function validDateText(value: string) {
  return (
    isISODay(value.slice(0, 10)) &&
    (minute.value ? /^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d$/.test(value) : value.length === 10)
  );
}
function keepIncompleteDate(event: Event) {
  // DateInput otherwise restores its last valid value on blur, silently undoing a partial edit.
  if (event.target instanceof HTMLInputElement && !validDateText(event.target.value))
    event.stopPropagation();
}
function saveError(error: unknown) {
  if (error instanceof ApiError && error.status === 401) emit('expired');
  problem.value = error instanceof Error ? error.message : '保存失败，请重试。';
}
async function reloadVersion() {
  if (busy.value || !draft.value.id) return;
  busy.value = true;
  try {
    const latest = await api<EventDetail>('calendar/' + encodeURIComponent(draft.value.id));
    reset(latest.event);
    emit('refreshed', latest);
  } catch (error) {
    saveError(error);
  } finally {
    busy.value = false;
  }
}
function setDate(edge: 'start' | 'end', value: unknown) {
  dates.value[edge] = typeof value === 'string' ? value : '';
  typedDates.value[edge] = dates.value[edge];
}
function typeDate(edge: 'start' | 'end', event: Event) {
  if (event.target instanceof HTMLInputElement) typedDates.value[edge] = event.target.value;
}
function dateRule(edge: 'start' | 'end') {
  const label = (edge === 'start' ? '开始' : '结束') + (minute.value ? '时间' : '日期');
  if (!validDateText(typedDates.value[edge]))
    return '请填写有效的' + label + '（' + format.value + '）。';
  if (
    edge === 'end' &&
    validDateText(typedDates.value.start) &&
    typedDates.value.end < typedDates.value.start
  )
    return label + '不能早于' + (minute.value ? '开始时间' : '开始日期') + '。';
  return true;
}
async function submit(valid: boolean) {
  if (busy.value || conflict.value || (props.fundDraft && !acknowledged.value)) return;
  if (!valid) {
    const root = form.value?.$el as HTMLFormElement | undefined;
    const field = Array.from(root?.querySelectorAll<HTMLElement>('[data-editor-field]') ?? []).find(
      (el) => el.querySelector('.var-form-details__error-message')?.textContent?.trim(),
    );
    field?.querySelector<HTMLElement>('input, textarea')?.focus();
    return;
  }
  const event = { ...draft.value, title: draft.value.title.trim() };
  for (const edge of edges) {
    const value = typedDates.value[edge];
    event[edge] = minute.value ? value.replace(' ', 'T') + ':00+08:00' : value;
  }
  if (minute.value) {
    // A note-only edit preserves the exact source instants and their original timezone.
    const old = props.event;
    if (
      old?.precision === 'minute' &&
      edges.every((edge) => displayDate(old[edge], 'minute') === displayDate(event[edge], 'minute'))
    ) {
      event.start = old.start;
      event.end = old.end;
    } else event.timezone = 'Asia/Shanghai';
  }
  problem.value = '';
  busy.value = true;
  try {
    const saved = props.fundDraft
      ? await api<CalendarEvent>(
          'fund-drafts/' + encodeURIComponent(props.fundDraft.id) + '/confirm',
          'POST',
          { event, acknowledged: acknowledged.value },
        )
      : await api<CalendarEvent>(
          event.id ? 'calendar/' + encodeURIComponent(event.id) : 'calendar',
          event.id ? 'PUT' : 'POST',
          event,
        );
    busy.value = false;
    emit('saved', saved);
  } catch (error) {
    saveError(error);
    conflict.value = editing.value && error instanceof ApiError && error.status === 409;
    if (conflict.value) problem.value = '事件已被修改。载入最新版本后，请重新核对并编辑。';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <VarForm
    :key="visit"
    ref="form"
    class="calendar-edit-form"
    :aria-label="title"
    :disabled="busy"
    @submit="submit"
  >
    <VarInput
      v-model="draft.title"
      size="small"
      data-editor-field
      :rules="[(value: string) => !!value.trim() || '请填写事件名称。']"
      variant="outlined"
      aria-label="事件名称"
      placeholder="事件名称"
      maxlength="160"
    />
    <VarInput
      v-if="fund"
      v-model="draft.fund_code"
      size="small"
      data-editor-field
      :rules="[(value: string) => /^\d{6}$/.test(value) || '请填写六位基金代码。']"
      aria-label="基金代码"
      placeholder="基金代码"
      variant="outlined"
      maxlength="6"
      inputmode="numeric"
    />
    <div>
      <VarSegmentedButtons
        v-if="!fund"
        size="small"
        :checkmark="false"
        :model-value="draft.precision"
        aria-label="时间精度"
        :options="precisionOptions"
        @update:model-value="precisionChanged"
      />
      <VarFormDetails
        :extra-message="
          fundDraft
            ? '开放窗口按北京时间记录，包含开始和结束日期'
            : minute
              ? '开始和结束时间均为北京时间'
              : '单日填同一天，日期区间包含结束日'
        "
      />
    </div>
    <div class="calendar-edit-dates" @change.capture="keepIncompleteDate">
      <div v-for="edge in edges" :key="edge" data-editor-field @input="typeDate(edge, $event)">
        <VarDateInput
          v-date-label="(edge === 'start' ? '开始' : '结束') + (minute ? '时间' : '日期')"
          size="small"
          :rules="[() => dateRule(edge)]"
          :model-value="dates[edge]"
          :type="minute ? 'datetime' : 'date'"
          :format="format"
          :value-format="format"
          :use-seconds="false"
          variant="outlined"
          :placeholder="(edge === 'start' ? '开始' : '结束') + (minute ? '时间' : '日期')"
          @update:model-value="setDate(edge, $event)"
        />
      </div>
    </div>
    <div class="calendar-edit-dates">
      <VarSelect
        v-model="draft.importance"
        size="small"
        variant="outlined"
        placeholder="重要性"
        role="button"
        aria-label="重要性"
      >
        <VarOption
          v-for="option in importanceOptions"
          :key="option.value"
          :value="option.value"
          :label="option.label"
        />
      </VarSelect>
      <VarSelect
        v-if="!fundDraft"
        v-model="draft.status"
        size="small"
        variant="outlined"
        placeholder="确定程度"
        role="button"
        aria-label="确定程度"
      >
        <VarOption v-for="[key, label] in statusOptions" :key="key" :label="label" :value="key" />
      </VarSelect>
    </div>
    <template v-if="!editing && !fundDraft">
      <VarInput
        v-model="draft.url"
        size="small"
        data-editor-field
        :rules="[
          (value: string) => !!safeNewsURL(value) || '请填写有效的 HTTP 或 HTTPS 原文链接。',
        ]"
        variant="outlined"
        aria-label="官方原文链接"
        placeholder="官方原文链接"
        inputmode="url"
        maxlength="2048"
      />
      <VarInput
        v-model="draft.evidence"
        size="small"
        data-editor-field
        :rules="[(value: string) => !!value.trim() || '请填写支持该事件的原文依据。']"
        variant="outlined"
        aria-label="原文依据"
        placeholder="原文依据"
        textarea
        rows="5"
        maxlength="3000"
      />
    </template>
    <VarInput
      v-model="draft.conditions"
      size="small"
      data-editor-field
      :rules="[(value: string) => !fund || !!value.trim() || '请核对并填写开放业务及限制条件。']"
      variant="outlined"
      :aria-label="fund ? '开放业务及限制条件' : '备注与成立条件'"
      :placeholder="fund ? '开放业务及限制条件' : '备注与成立条件'"
      textarea
      rows="5"
      maxlength="3000"
    />
    <VarAlert v-if="problem" type="warning" variant="tonal" role="alert">
      {{ problem }}
      <VarButton v-if="conflict" text size="small" :disabled="busy" @click="reloadVersion"
        >载入最新版本</VarButton
      >
    </VarAlert>
    <VarCheckbox v-if="fundDraft" v-model="acknowledged" :disabled="busy"
      >我已对照公告原文核对以上信息</VarCheckbox
    >
    <div class="calendar-edit-actions">
      <VarButton
        type="primary"
        native-type="submit"
        :loading="busy"
        :disabled="conflict || busy || (!!fundDraft && !acknowledged)"
        >{{ fundDraft ? '确认入历' : '保存事件' }}</VarButton
      >
      <VarButton text :disabled="busy" @click="emit('back')">{{
        fundDraft ? '返回' : '取消编辑'
      }}</VarButton>
    </div>
  </VarForm>
</template>
<style scoped>
.calendar-edit-form {
  --form-details-extra-message-color: var(--color-on-surface-variant);

  display: grid;
  gap: 1rem;
}

.calendar-edit-form p {
  margin: 0;
}

.calendar-edit-form :deep(.var-checkbox) {
  font-size: 14px;
}

.calendar-edit-dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 1rem;
}

.calendar-edit-actions {
  display: flex;
  gap: 0.5rem;
}
</style>
