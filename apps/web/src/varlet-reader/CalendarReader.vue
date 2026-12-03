<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Chip as VarChip,
  DatePicker as VarDatePicker,
  Dialog,
  Divider as VarDivider,
  Icon as VarIcon,
  Link as VarLink,
  MenuSelect as VarMenuSelect,
  MenuOption as VarMenuOption,
  Tab as VarTab,
  Tabs as VarTabs,
  TabItem as VarTabItem,
  TabsItems as VarTabsItems,
  Loading as VarLoading,
  Ripple as vRipple,
  Snackbar,
} from '@varlet/ui';
import { computed, nextTick, onUnmounted, ref, shallowReactive, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import {
  beijingDay,
  calendarEntries,
  eventDays,
  isISODay,
  monthAgenda,
  monthDays,
  officialSnapshotCount,
  states,
  type CalendarEvent,
  type CalendarData,
  type EventDetail,
} from '../calendar';
import { useOverlayNavigation } from '../overlay-navigation';
import type { CalendarNavigation } from '../workspace-navigation';
import CalendarEditPanel from './CalendarEditPanel.vue';
import CalendarEventCell from './CalendarEventCell.vue';
import FundAnnouncementPanels from './FundAnnouncementPanels.vue';
import ReportPanel from './ReportPanel.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

type CalendarView = Pick<CalendarNavigation, 'month' | 'day' | 'layout' | 'filter'> & {
  scrollTop?: number;
};
const emit = defineEmits<{ expired: []; calendarView: [CalendarView] }>();
const route = useRoute();
const router = useRouter();
const saved = router.options.history.state.calendarReader as
  | (CalendarNavigation & { scrollTop?: number })
  | undefined;
const today = ref(beijingDay(new Date()));
const month = ref(saved?.month ?? today.value.slice(0, 7));
const day = ref(saved?.day ?? today.value);
const layout = ref<CalendarNavigation['layout']>(
  saved?.layout ?? (matchMedia('(width < 850px)').matches ? 'agenda' : 'month'),
);
const lastEvent = ref(saved?.lastEvent);
let rowTop = saved?.rowTop;
let scrollTop = saved?.scrollTop;
let restoringDate = false;
const kinds: Record<string, { label: string; short: string }> = {
  macro: { label: '宏观经济', short: '宏观' },
  monetary: { label: '货币政策', short: '政策' },
  fund: { label: '基金窗口', short: '基金' },
  other: { label: '其他事件', short: '其他' },
};
const kindKeys = Object.keys(kinds);
const selectedKinds = ref(
  saved?.filter == null || saved.filter === 'all'
    ? kindKeys
    : saved.filter.split(',').filter((key) => kindKeys.includes(key)),
);
const allSelected = computed(() => selectedKinds.value.length === kindKeys.length);
function toggleKind(key: string) {
  selectedKinds.value = selectedKinds.value.includes(key)
    ? selectedKinds.value.filter((kind) => kind !== key)
    : [...selectedKinds.value, key];
}
const views = [
  { value: 'agenda' as const, label: '事件' },
  { value: 'month' as const, label: '月历' },
];
const monthPanel = useOverlayNavigation(['month-picker']);
const createPanel = useOverlayNavigation(['new-event', 'fund-entry', 'fund-review']);
const editPanel = useOverlayNavigation(['edit-event', 'delete-event']);
const deleteOpen = computed(() => editPanel.panel.value === 'delete-event');
const VarDialog = Dialog.Component;
const deleting = ref(false);
const deleteError = ref('');
onBeforeRouteLeave(() => !deleting.value);
onBeforeRouteUpdate(() => !deleting.value);
const panelOpen = computed(
  () => monthPanel.visible.value || createPanel.visible.value || editPanel.visible.value,
);
const noticeMessage = ref('');
const VarSnackbar = Snackbar.Component;
const showSnackbar = ref(false);
let created: CalendarEvent | undefined;
let focusSaved = '';
const pickerVisit = ref(0);
let pickedMonth: string | undefined;
const weekdays = [...'日一二三四五六'];
const days = computed(() => monthDays(month.value, { weekStartsOn: 0, fixedWeeks: false }));
const data = ref<CalendarData>();
function canEdit(event: CalendarEvent) {
  return ['manual', 'fund'].includes(event.source);
}
function canDelete(event: CalendarEvent) {
  return event.source === 'manual' && event.kind === 'other';
}
const editingEvent = ref<CalendarEvent>();
const editError = ref('');
const editRetry = ref(0);
let relocatedEdit: CalendarEvent | undefined;
const snapshotCount = computed(() => officialSnapshotCount(data.value?.sources ?? []));
const problem = ref('');
const ports = shallowReactive<Partial<Record<CalendarView['layout'], HTMLElement>>>({});
const port = computed(() => ports[layout.value]);
function setPort(view: CalendarView['layout'], element: unknown) {
  if (element instanceof HTMLElement) ports[view] = element;
}
function tabKey(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  layout.value =
    event.key === 'Home'
      ? 'agenda'
      : event.key === 'End'
        ? 'month'
        : layout.value === 'month'
          ? 'agenda'
          : 'month';
  document.getElementById('calendar-tab-' + layout.value)?.focus();
}
const entries = computed(() =>
  calendarEntries(
    (data.value?.events ?? []).filter((event) =>
      selectedKinds.value.includes(kinds[event.kind] ? event.kind : 'other'),
    ),
  ),
);
function eventsOn(date: string) {
  return entries.value
    .filter(({ start, end }) => start <= date && date <= end)
    .map(({ event }) => event);
}
const cells = computed(() => days.value.map((date) => ({ date, events: eventsOn(date) })));
function latestEventFirst(a: CalendarEvent, b: CalendarEvent) {
  if (a.precision !== b.precision) return a.precision === 'minute' ? -1 : 1;
  return Date.parse(b.start) - Date.parse(a.start);
}
const agenda = computed(() =>
  monthAgenda(entries.value, month.value)
    .reverse()
    .map((group) => ({
      ...group,
      events: group.events.sort(latestEventFirst),
    })),
);
const daily = computed(() => [
  { day: day.value, events: eventsOn(day.value).sort(latestEventFirst) },
]);
const snapshotState = computed(() =>
  (data.value?.sources ?? [])
    .flatMap((source) =>
      (source.snapshots ?? [])
        .filter((s) => s.format !== 'ics' && s.active_entries > 0)
        .map((s) => JSON.stringify([source.id, s.id, s.reviewed_at, s.active_entries])),
    )
    .sort()
    .join('|'),
);
const noticeKey = 'finevent.calendar.dismissedSnapshots';
function readDismissal() {
  try {
    return localStorage.getItem(noticeKey) ?? '';
  } catch {
    return '';
  }
}
const dismissed = ref(readDismissal());
function setDismissal(value: string) {
  dismissed.value = value;
  try {
    if (value) localStorage.setItem(noticeKey, value);
    else localStorage.removeItem(noticeKey);
  } catch {
    /* The dismissal still applies during this visit. */
  }
}
watch([data, snapshotState], ([loaded, state]) => {
  if (loaded && dismissed.value && dismissed.value !== state) setDismissal('');
});
const showNotice = computed(
  () => snapshotCount.value > 0 && dismissed.value !== snapshotState.value,
);

function remember(selectedDay = day.value) {
  const view = {
    month: month.value,
    day: selectedDay,
    layout: layout.value,
    filter: allSelected.value ? 'all' : selectedKinds.value.join(','),
    scrollTop,
  };
  emit('calendarView', view);
  router.options.history.replace(route.fullPath, {
    calendarReader: {
      ...view,
      lastEvent: lastEvent.value ?? null,
      rowTop: rowTop ?? null,
      scrollTop: scrollTop ?? null,
    },
  });
}
function rememberOnExit() {
  lastEvent.value = undefined;
  rowTop = undefined;
  scrollTop = port.value?.scrollTop;
  remember();
}
defineExpose({ rememberOnExit });
const sourcesRoute = { name: 'calendar-sources' };
let returningFromSources =
  router.options.history.state.forward === router.resolve(sourcesRoute).fullPath;
function openSources() {
  rememberOnExit();
  void router.push({
    ...sourcesRoute,
    state: {
      linkedFrom: route.fullPath,
      calendarReader: router.options.history.state.calendarReader,
    },
  });
}
watch(
  [month, day, layout, selectedKinds],
  () => {
    if (restoringDate) return;
    lastEvent.value = undefined;
    rowTop = undefined;
    scrollTop = undefined;
    remember();
  },
  { flush: 'sync' },
);

function selectDay(date: string) {
  day.value = date;
  month.value = date.slice(0, 7);
}
function openCalendarPanel(
  panel: 'month-picker' | 'new-event' | 'fund-entry' | 'edit-event' | 'delete-event',
  id?: string,
) {
  remember();
  const target = monthPanel.panelRoute(panel, id);
  void router.push({
    ...target,
    state: { ...target.state, calendarReader: router.options.history.state.calendarReader },
  });
}
function finishCreate(event: CalendarEvent) {
  created = event;
  noticeMessage.value = createPanel.panel.value === 'fund-review' ? '基金事件已入历' : '已补录事件';
  createPanel.close(true);
}
// A direct link to the entry panel has no calendar frame underneath it.
watch(createPanel.panel, () => {
  if (created && createPanel.visible.value) createPanel.close(true);
});
watch(createPanel.visible, async (open) => {
  if (open || route.name !== 'calendar') return;
  if (!created) {
    await nextTick();
    document.getElementById('new-calendar-event')?.focus({ preventScroll: true });
    return;
  }
  const event = created;
  created = undefined;
  showSnackbar.value = true;
  await revealSavedEvent(event);
});
async function revealSavedEvent(event: CalendarEvent) {
  const date = eventDays(event)[0];
  const changedMonth = month.value !== date.slice(0, 7);
  restoringDate = true;
  if (!selectedKinds.value.includes(event.kind))
    selectedKinds.value = [...selectedKinds.value, event.kind];
  selectDay(date);
  lastEvent.value = event.id;
  focusSaved = event.id;
  rowTop = undefined;
  scrollTop = undefined;
  restoringDate = false;
  remember();
  if (!changedMonth) await load();
}
function chooseMonth(value: unknown) {
  if (typeof value !== 'string' || !isISODay(value + '-01')) return;
  pickedMonth = value;
  monthPanel.close();
}
// Apply the choice to the calendar's own history entry after the popup pops.
watch(monthPanel.visible, async (open) => {
  if (open) {
    // Reopen at the displayed month even if the last visit browsed another year and cancelled.
    pickerVisit.value++;
    return;
  }
  if (pickedMonth && pickedMonth !== month.value) selectDay(pickedMonth + '-01');
  pickedMonth = undefined;
  await nextTick();
  document.getElementById('calendar-month-trigger')?.focus({ preventScroll: true });
});
watch(
  [day, layout, selectedKinds],
  async () => {
    if (restoringDate) return;
    await nextTick();
    if (layout.value === 'month') port.value?.scrollTo(0, 0);
    else scrollToDay();
  },
  { flush: 'sync' },
);
async function moveDay(date: string, offset: number) {
  const next = new Date(date + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + offset);
  selectDay(next.toISOString().slice(0, 10));
  await nextTick();
  document.getElementById('calendar-day-' + day.value)?.focus();
}
function moveMonth(delta: number) {
  const date = new Date(month.value + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + delta);
  selectDay(date.toISOString().slice(0, 10));
}
function scrollToDay() {
  if (layout.value !== 'agenda') return;
  const target =
    agenda.value.find((group) => group.day === day.value) ??
    (day.value === today.value ? agenda.value.find((group) => group.day < day.value) : undefined);
  if (target) document.getElementById('agenda-' + target.day)?.scrollIntoView({ block: 'start' });
  else port.value?.scrollTo(0, 0);
}
async function goToday() {
  today.value = beijingDay(new Date());
  selectDay(today.value);
  await nextTick();
  if (layout.value === 'month')
    document.getElementById('calendar-day-' + day.value)?.scrollIntoView({ block: 'nearest' });
  else scrollToDay();
}
function rememberRow(target: HTMLElement, id: string, date: string) {
  lastEvent.value = id;
  rowTop = target.getBoundingClientRect().top;
  scrollTop = port.value?.scrollTop;
  remember(date);
}
function updateListEvent(event: CalendarEvent) {
  editingEvent.value = event;
  if (data.value)
    data.value.events = data.value.events.map((item) => (item.id === event.id ? event : item));
}
function focusCancel() {
  document.querySelector<HTMLElement>('[aria-label="删除事件"] button:not([disabled])')?.focus();
}
async function deleteAction(action: string) {
  if (deleting.value || !deleteOpen.value) return;
  if (action !== 'confirm') return editPanel.close();
  const event = editingEvent.value;
  if (!event || !canDelete(event) || deleteError.value) return;
  deleting.value = true;
  try {
    await api('calendar/' + encodeURIComponent(event.id), 'DELETE', { version: event.version });
    if (data.value) data.value.events = data.value.events.filter((item) => item.id !== event.id);
    if (lastEvent.value === event.id) lastEvent.value = undefined;
    noticeMessage.value = '事件已删除';
    showSnackbar.value = true;
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else
      deleteError.value =
        cause instanceof ApiError ? cause.message : '未能确认删除结果，请返回列表刷新后核对。';
    return;
  } finally {
    deleting.value = false;
  }
  editPanel.close();
}
function finishEdit(event: CalendarEvent) {
  const dates = eventDays(event);
  const moved =
    editingEvent.value &&
    eventDays(editingEvent.value).some((date, index) => date !== dates[index]);
  if (
    moved ||
    !selectedKinds.value.includes(event.kind) ||
    !document.getElementById('calendar-more-' + event.id)
  )
    relocatedEdit = event;
  updateListEvent(event);
  noticeMessage.value = '事件已保存';
  showSnackbar.value = true;
  editPanel.close();
}
watch(
  [editPanel.visible, editPanel.item, editRetry, deleteOpen],
  async ([open, id], _, onCleanup) => {
    if (!open || route.name !== 'calendar') return;
    editError.value = '';
    deleteError.value = '';
    const permitted = deleteOpen.value ? canDelete : canEdit;
    editingEvent.value = data.value?.events.find((event) => event.id === id && permitted(event));
    if (editingEvent.value) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    try {
      const event = id && (await api<EventDetail>('calendar/' + encodeURIComponent(id))).event;
      if (!active) return;
      if (event && permitted(event)) {
        editingEvent.value = event;
        return;
      }
    } catch (cause) {
      if (!active) return;
      if (cause instanceof ApiError && cause.status === 401) {
        emit('expired');
        return;
      }
      if (!(cause instanceof ApiError && cause.status === 404)) {
        editError.value = deleteOpen.value
          ? '暂时无法读取要删除的事件。'
          : '暂时无法读取要编辑的事件。';
        return;
      }
    }
    noticeMessage.value = deleteOpen.value
      ? '找不到可删除的对应事件。'
      : '找不到可编辑的对应事件。';
    showSnackbar.value = true;
    editPanel.close();
  },
  { immediate: true },
);
watch(editPanel.visible, async (open) => {
  if (open || route.name !== 'calendar') return;
  if (relocatedEdit) {
    const event = relocatedEdit;
    relocatedEdit = undefined;
    await revealSavedEvent(event);
    return;
  }
  await nextTick();
  const trigger = document.getElementById('calendar-more-' + editPanel.item.value);
  (trigger ?? document.getElementById('calendar-tab-' + layout.value))?.focus({
    preventScroll: true,
  });
  if (data.value) void load(true);
});
function openEvent(event: MouseEvent, id: string, date: string) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  rememberRow(event.currentTarget as HTMLElement, id, date);
  void router.push({ name: 'calendar-event', params: { id } });
}

let request = 0;
let pending = false;

// Only a return to the opened event follows it to its new day. A live list
// refresh keeps the date and scroll position the reader is currently using.
async function restoreEventDay(next: CalendarData, id: string, current: number) {
  let event = next.events?.find((item) => item.id === id);
  if (!event) {
    try {
      event = (await api<EventDetail>('calendar/' + encodeURIComponent(id))).event;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) throw error;
      // The event may have disappeared; the month itself is still readable.
      return;
    }
  }
  if (
    current !== request ||
    lastEvent.value !== id ||
    !selectedKinds.value.includes(kinds[event.kind] ? event.kind : 'other')
  )
    return;
  const [start, end] = eventDays(event);
  if (day.value >= start && day.value <= end) return;
  const target = day.value < start ? start : end;
  restoringDate = true;
  selectDay(target);
  restoringDate = false;
  remember();
}

function visibleAnchor() {
  if (!port.value) return;
  const top = port.value.getBoundingClientRect().top;
  const row = Array.from(port.value.querySelectorAll<HTMLElement>('.calendar-event-row')).find(
    (item) => item.getBoundingClientRect().bottom > top,
  );
  if (row) return { id: row.id, top: row.getBoundingClientRect().top };
}
async function load(background = false) {
  const current = ++request;
  const requestedMonth = month.value;
  pending = true;
  if (!background) {
    data.value = undefined;
    problem.value = '';
  }
  try {
    const next = await api<CalendarData>(`calendar?from=${days.value[0]}&to=${days.value.at(-1)}`);
    if (current !== request) return;
    if (background && panelOpen.value) return;
    if (!background && lastEvent.value) {
      await restoreEventDay(next, lastEvent.value, current);
      if (current !== request || month.value !== requestedMonth) return;
    }
    const anchor = background ? visibleAnchor() : undefined;
    const focused =
      background && port.value?.contains(document.activeElement) ? document.activeElement?.id : '';
    today.value = beijingDay(new Date());
    problem.value = '';
    data.value = next;
    await nextTick();
    if (current !== request || !port.value) return;
    if (background) {
      const row = anchor && document.getElementById(anchor.id);
      if (row && anchor) port.value.scrollBy(0, row.getBoundingClientRect().top - anchor.top);
      if (focused && document.activeElement === document.body)
        document.getElementById(focused)?.focus({ preventScroll: true });
      return;
    }
    const row = lastEvent.value && document.getElementById('calendar-event-' + lastEvent.value);
    if (row && focusSaved === lastEvent.value) {
      focusSaved = '';
      row.scrollIntoView({ block: 'nearest' });
      row.focus({ preventScroll: true });
    } else if (row && typeof rowTop === 'number') {
      port.value.scrollBy(0, row.getBoundingClientRect().top - rowTop);
      if (document.activeElement === document.body) row.focus({ preventScroll: true });
    } else if (typeof scrollTop === 'number') port.value.scrollTop = scrollTop;
    else scrollToDay();
    if (returningFromSources) {
      returningFromSources = false;
      if (document.activeElement === document.body)
        document.getElementById('calendar-sources-link')?.focus({ preventScroll: true });
    }
  } catch (cause) {
    if (current !== request) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else
      problem.value = background
        ? '日历更新失败，已保留上次读取的事件。'
        : cause instanceof Error
          ? cause.message
          : '日历读取失败。';
  } finally {
    if (current === request) pending = false;
  }
}
remember();
watch(month, () => load(), { immediate: true });
useCalendarRefresh(() => {
  if (!pending && data.value && !panelOpen.value) void load(true);
});
onUnmounted(() => {
  request++;
});
</script>

<template>
  <main class="calendar-browser reader-list" aria-label="财经日历">
    <div class="calendar-controls">
      <div class="calendar-month-bar">
        <VarButton text round aria-label="上个月" @click="moveMonth(-1)"
          ><VarIcon name="chevron-left"
        /></VarButton>
        <VarButton
          id="calendar-month-trigger"
          tonal
          :aria-label="'选择月份，' + month"
          aria-haspopup="dialog"
          :aria-expanded="monthPanel.visible.value"
          @click="openCalendarPanel('month-picker')"
          >{{ month }}</VarButton
        >
        <VarButton text round aria-label="下个月" @click="moveMonth(1)"
          ><VarIcon name="chevron-right"
        /></VarButton>
        <VarButton class="calendar-today" text round aria-label="今天" @click="goToday"
          ><VarIcon name="home-outline" aria-hidden="true"
        /></VarButton>
        <VarMenuSelect placement="bottom-end" @select="openCalendarPanel($event)">
          <VarButton
            id="new-calendar-event"
            text
            round
            aria-label="添加事件或基金公告"
            aria-haspopup="menu"
          >
            <VarIcon name="plus" aria-hidden="true" />
          </VarButton>
          <template #options>
            <div role="menu" aria-label="添加事件或基金公告">
              <VarMenuOption role="menuitem" value="new-event" label="补录事件" />
              <VarMenuOption role="menuitem" value="fund-entry" label="基金公告" />
            </div>
          </template>
        </VarMenuSelect>
      </div>
      <div class="calendar-kinds" role="group" aria-label="事件类别">
        <button
          type="button"
          data-kind="all"
          :aria-pressed="allSelected"
          @click="selectedKinds = allSelected ? [] : kindKeys"
        >
          <VarChip
            round
            size="small"
            :plain="!allSelected"
            color="var(--event-color)"
            :text-color="allSelected ? 'var(--color-body)' : undefined"
            >全部</VarChip
          >
        </button>
        <button
          v-for="(kind, key) in kinds"
          :key="key"
          type="button"
          :data-kind="key"
          :aria-label="kind.label"
          :aria-pressed="selectedKinds.includes(key)"
          @click="toggleKind(key)"
        >
          <VarChip
            round
            size="small"
            :plain="!selectedKinds.includes(key)"
            color="var(--event-color)"
            :text-color="selectedKinds.includes(key) ? 'var(--color-body)' : undefined"
            ><span class="calendar-kind-label">{{ kind.label }}</span>
            <span class="calendar-kind-short">{{ kind.short }}</span></VarChip
          >
        </button>
      </div>
      <VarTabs v-model:active="layout" class="calendar-tabs" role="tablist" aria-label="日历视图">
        <VarTab
          v-for="view in views"
          :id="'calendar-tab-' + view.value"
          :key="view.value"
          :name="view.value"
          role="tab"
          :aria-controls="'calendar-panel-' + view.value"
          :aria-selected="layout === view.value"
          :tabindex="layout === view.value ? 0 : -1"
          @keydown="tabKey"
          >{{ view.label }}</VarTab
        >
      </VarTabs>
      <VarAlert
        v-if="showNotice"
        :key="snapshotState"
        type="warning"
        variant="tonal"
        closeable
        style="margin-top: 12px"
        @close="setDismissal(snapshotState)"
      >
        全部来源中有 {{ snapshotCount }} 项事件沿用已核对的官方快照，后续改期尚未自动核对。
        <VarLink
          id="calendar-sources-link"
          type="primary"
          underline="none"
          :href="router.resolve(sourcesRoute).href"
          @click.left.exact.prevent="openSources"
          >查看官方来源与核对时间</VarLink
        >
        <template #close-icon
          ><VarButton text round size="small" aria-label="关闭快照提示"
            ><VarIcon name="window-close" aria-hidden="true" /></VarButton
        ></template>
      </VarAlert>
    </div>
    <VarTabsItems v-model:active="layout" class="calendar-panes">
      <VarTabItem
        v-for="view in views"
        :id="'calendar-panel-' + view.value"
        :key="view.value"
        class="calendar-view"
        :name="view.value"
        role="tabpanel"
        :aria-labelledby="'calendar-tab-' + view.value"
        :inert="layout !== view.value"
        :aria-hidden="layout !== view.value"
      >
        <div class="calendar-pane">
          <div
            v-if="view.value === 'month'"
            class="calendar-grid-wrap calendar-controls"
            role="group"
            aria-label="月历选日"
          >
            <div class="calendar-weekdays">
              <span v-for="weekday in weekdays" :key="weekday">周{{ weekday }}</span>
            </div>
            <div class="calendar-month-grid">
              <button
                v-for="cell in cells"
                :id="'calendar-day-' + cell.date"
                :key="cell.date"
                v-ripple
                type="button"
                class="calendar-day"
                :class="{ 'calendar-adjacent': !cell.date.startsWith(month) }"
                :aria-pressed="day === cell.date"
                :aria-current="cell.date === today ? 'date' : undefined"
                :aria-label="data ? cell.date + '，' + cell.events.length + ' 个事件' : cell.date"
                :tabindex="day === cell.date ? 0 : -1"
                @click="selectDay(cell.date)"
                @keydown.left.prevent="moveDay(cell.date, -1)"
                @keydown.right.prevent="moveDay(cell.date, 1)"
                @keydown.up.prevent="moveDay(cell.date, -7)"
                @keydown.down.prevent="moveDay(cell.date, 7)"
              >
                <time :datetime="cell.date">{{ Number(cell.date.slice(-2)) }}</time>
                <span
                  v-for="event in cell.events.slice(0, 2)"
                  :key="event.id"
                  class="calendar-preview"
                  :data-kind="event.kind"
                  :title="
                    [
                      kinds[event.kind]?.label ?? event.kind,
                      event.title,
                      states[event.status],
                    ].join(' · ')
                  "
                >
                  <span :class="{ 'calendar-cancelled': event.status === 'cancelled' }">{{
                    event.title
                  }}</span>
                </span>
                <small v-if="cell.events.length > 2" class="calendar-overflow"
                  >+{{ cell.events.length - 2 }}</small
                >
              </button>
            </div>
          </div>
          <div :ref="(el) => setPort(view.value, el)" class="reader-scroll calendar-scroll">
            <div class="calendar-content">
              <VarAlert v-if="problem" type="warning" :title="problem" role="alert"
                ><VarButton text @click="load(!!data)">重试</VarButton></VarAlert
              >
              <VarLoading v-if="!data && !problem" aria-label="正在读取日历" />
              <template v-if="data">
                <VarDivider
                  v-if="view.value === 'agenda' && !agenda.length"
                  description="（空）"
                  margin="0"
                />
                <section
                  v-for="group in view.value === 'agenda' ? agenda : daily"
                  :key="group.day"
                  :aria-label="group.day + ' 事件'"
                >
                  <h2 v-if="view.value === 'agenda'" :id="'agenda-' + group.day" class="feed-day">
                    <VarChip v-if="group.day === today" class="calendar-today-date"
                      ><time :datetime="group.day" aria-current="date">{{
                        group.day
                      }}</time></VarChip
                    >
                    <time v-else :datetime="group.day">{{ group.day }}</time>
                  </h2>
                  <VarDivider v-if="!group.events.length" description="（空）" margin="0" />
                  <ul v-if="group.events.length" class="calendar-events">
                    <li v-for="event in group.events" :key="event.id">
                      <a
                        :id="layout === view.value ? 'calendar-event-' + event.id : undefined"
                        class="calendar-event-link calendar-event-row"
                        :href="
                          router.resolve({ name: 'calendar-event', params: { id: event.id } }).href
                        "
                        @click="openEvent($event, event.id, group.day)"
                      >
                        <CalendarEventCell
                          :event="event"
                          :important="event.importance === 3"
                          :description="
                            [
                              kinds[event.kind]?.label ?? event.kind,
                              event.fund_code ? '基金 ' + event.fund_code : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          "
                        />
                      </a>
                      <VarMenuSelect
                        v-if="canEdit(event)"
                        placement="bottom-end"
                        @select="
                          openCalendarPanel(
                            $event === 'delete' ? 'delete-event' : 'edit-event',
                            event.id,
                          )
                        "
                      >
                        <VarButton
                          :id="layout === view.value ? 'calendar-more-' + event.id : undefined"
                          text
                          round
                          :aria-label="'更多操作 · ' + event.title"
                          aria-haspopup="menu"
                          ><VarIcon name="dots-vertical" aria-hidden="true"
                        /></VarButton>
                        <template #options>
                          <div role="menu" aria-label="事件操作">
                            <VarMenuOption role="menuitem" value="edit" label="编辑">
                              <VarIcon
                                class="link-action-icon"
                                namespace="finevent"
                                name="pencil-outline"
                                aria-hidden="true"
                              />
                              编辑
                            </VarMenuOption>
                            <VarMenuOption
                              v-if="canDelete(event)"
                              class="delete-event-option"
                              role="menuitem"
                              value="delete"
                              label="删除"
                            >
                              <VarIcon
                                class="link-action-icon"
                                name="trash-can-outline"
                                aria-hidden="true"
                              />
                              删除
                            </VarMenuOption>
                          </div>
                        </template>
                      </VarMenuSelect>
                    </li>
                  </ul>
                </section>
              </template>
            </div>
          </div>
        </div></VarTabItem
      >
    </VarTabsItems>
    <CalendarEditPanel
      :show="createPanel.panel.value === 'new-event'"
      :day="day"
      @back="createPanel.close()"
      @saved="finishCreate"
      @expired="emit('expired')"
    />
    <FundAnnouncementPanels @saved="finishCreate" @expired="emit('expired')" />
    <CalendarEditPanel
      :key="editPanel.item.value"
      edit
      :show="editPanel.panel.value === 'edit-event'"
      :event="editingEvent"
      :read-error="editError"
      @retry="editRetry++"
      @back="editPanel.close()"
      @saved="finishEdit"
      @refreshed="updateListEvent($event.event)"
      @expired="emit('expired')"
    />
    <VarDialog
      :show="deleteOpen"
      role="alertdialog"
      aria-label="删除事件"
      title="删除事件"
      cancel-button-text="返回"
      confirm-button-text="确认删除"
      confirm-button-text-color="var(--color-danger)"
      :confirm-button-disabled="!editingEvent || deleting || !!deleteError"
      :cancel-button-disabled="deleting"
      @opened="focusCancel"
      @before-close="deleteAction"
      @keydown.esc.stop.prevent="deleteAction('cancel')"
    >
      <p v-if="editingEvent">
        删除「{{ editingEvent.title }}」（{{
          eventDays(editingEvent)[0]
        }}）？待发提醒将停止，已发送的记录会保留。此操作无法撤销。
      </p>
      <p v-else-if="!editError" role="status">正在读取事件…</p>
      <p v-if="editError || deleteError" role="alert">{{ editError || deleteError }}</p>
    </VarDialog>
    <VarSnackbar v-model:show="showSnackbar" position="bottom"
      ><span role="status">{{ noticeMessage }}</span></VarSnackbar
    >
    <ReportPanel
      :show="monthPanel.visible.value"
      title="选择月份"
      step="month-picker"
      @back="monthPanel.close()"
    >
      <VarDatePicker
        :key="pickerVisit"
        :model-value="month"
        type="month"
        :show-title="false"
        style="width: calc(100% + 32px); margin: -16px"
        @update:model-value="chooseMonth"
      />
    </ReportPanel>
  </main>
</template>
