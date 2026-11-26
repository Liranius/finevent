<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Cell as VarCell,
  DateInput as VarDateInput,
  Dialog,
  Divider as VarDivider,
  MenuOption as VarMenuOption,
  MenuSelect as VarMenuSelect,
  Icon as VarIcon,
  Input as VarInput,
  Snackbar,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  RouterLink,
  useRoute,
  useRouter,
} from 'vue-router';

import { api, ApiError } from '../api';
import {
  beijingDay,
  eventOrigin,
  eventTime,
  isISODay,
  states,
  type CalendarEvent,
  type EventDetail,
} from '../calendar';
import type { CalendarLink, CalendarLinkPage } from '../calendar-links';
import { newsTime, type NewsDetail, type NewsEntry } from '../news';
import LinkedEventInfo from './LinkedEventInfo.vue';
import { restoreReportFocus, useModalBackground, useReportPanels } from './report-panels';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportPanel from './ReportPanel.vue';
import ReportRecheckAlert from './ReportRecheckAlert.vue';

const VarDialog = Dialog.Component;
const VarSnackbar = Snackbar.Component;
const props = defineProps<{ article: NewsEntry }>();
const emit = defineEmits<{ expired: []; ready: [] }>();
const route = useRoute();
const router = useRouter();
const root = ref<HTMLElement>();
const base = 'news/' + props.article.id;
const center = (props.article.published_at || Date.now() / 1000) * 1000;
const dateRange = ref([
  beijingDay(new Date(center - 7 * 86400000)),
  beijingDay(new Date(center + 7 * 86400000)),
]);
const query = ref('');
const links = ref<CalendarLink[]>();
const problem = ref('');
const actionError = ref('');
const notice = ref('');
const snackbarText = ref('');
const snackbarOpen = ref(false);
function notifySaved(text: string) {
  snackbarText.value = text;
  snackbarOpen.value = true;
}
const steps = {
  'link-search': '查找日程',
  'link-confirm': '核对关联',
  'link-edit': '编辑关联',
  'link-evidence': '确认时的依据',
  'link-remove': '解除关联',
  'link-menu': '关联操作',
} as const;
const menuActions = [
  { value: 'link-edit', label: '编辑关联', icon: 'file-document-outline' },
  { value: 'link-remove', label: '解除关联', icon: 'trash-can-outline' },
] as const;
const { panel, item, open, close, show, remember: rememberFocus } = useReportPanels();
const phase = computed(() =>
  Object.hasOwn(steps, panel.value) ? (panel.value as keyof typeof steps) : undefined,
);
useModalBackground(() => phase.value === 'link-remove');
const sheetOpen = computed(
  () =>
    phase.value === 'link-search' || phase.value === 'link-confirm' || phase.value === 'link-edit',
);
const sheet = computed<keyof typeof steps>((previous) =>
  sheetOpen.value ? phase.value! : (previous ?? 'link-search'),
);
function setRange(value: unknown) {
  dateRange.value = Array.isArray(value)
    ? value.filter((day): day is string => typeof day === 'string')
    : [];
  void search(false);
}
function menuOpen(id: string) {
  return phase.value === 'link-menu' && item.value === id;
}
function focusMenu(id: string) {
  if (!menuOpen(id)) return;
  const menu = document.getElementById('link-menu-' + id);
  if (menu && !restoreReportFocus(menu))
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
}
function selectAction(action: (typeof menuActions)[number]['value'], id: string) {
  if (!menuOpen(id)) return;
  const option = document.getElementById(action + '-' + id);
  if (option) rememberFocus(option);
  void show(action, id);
}
function submitKeyword(event: KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  void search();
}
const linkedIds = computed(() => new Set(links.value?.map((link) => link.event.id)));
function eventSummary(event: CalendarEvent) {
  return [eventOrigin(event), states[event.status], eventTime(event)].join(' · ');
}
const ready = ref(false);
let afterSave = '';
const results = ref<{ items: CalendarEvent[]; more: boolean }>();
const chosen = ref<CalendarEvent>();
const editing = ref<CalendarLink>();
const basis = ref('');
const news = ref(props.article);
const writing = ref(false);
const rechecking = ref(false);
const saving = computed(() => writing.value || rechecking.value);
onBeforeRouteUpdate(() => !writing.value);
onBeforeRouteLeave(() => !writing.value);
const conflict = ref(false);
const reviewed = ref(false);
const searching = ref(false);
const busy = ref(false);
let searchId = 0;
let listId = 0;
let disposed = false;
let timer: ReturnType<typeof setInterval>;
const canSave = computed(
  () => !saving.value && !conflict.value && [...basis.value.trim()].length >= 5,
);

function message(e: unknown) {
  if (e instanceof ApiError && e.status === 401) emit('expired');
  return e instanceof Error ? e.message : '暂时无法读取关联。';
}
async function load() {
  const id = ++listId;
  busy.value = true;
  try {
    const page = await api<CalendarLinkPage>(base + '/calendar-links');
    if (disposed || id !== listId) return;
    links.value = page.items ?? [];
    problem.value = '';
  } catch (e) {
    if (!disposed && id === listId) problem.value = message(e);
  } finally {
    if (id === listId) busy.value = false;
  }
}
async function search(submitted = true) {
  const [from = '', to = ''] = dateRange.value;
  const id = ++searchId;
  results.value = undefined;
  actionError.value = '';
  searching.value = false;
  if (!isISODay(from) || !isISODay(to) || from > to) {
    if (submitted) actionError.value = '请填写有效日期，结束日期须在开始日期当天或之后。';
    return;
  }
  searching.value = true;
  try {
    const page = await api<{ items: CalendarEvent[]; more: boolean }>(
      'calendar-link-search?' + new URLSearchParams({ from, to, q: query.value.trim() }).toString(),
    );
    if (id === searchId) results.value = page;
  } catch (e) {
    if (id === searchId) actionError.value = message(e);
  } finally {
    if (id === searchId) searching.value = false;
  }
}
function openSearch(event: Event) {
  results.value = undefined;
  void open('link-search', event);
}
function choose(event: CalendarEvent, trigger: Event) {
  router.options.history.replace(route.fullPath, {
    searchFrom: dateRange.value[0],
    searchTo: dateRange.value[1],
    searchQuery: query.value,
  });
  void open('link-confirm', trigger, event.id);
}
watch(
  [phase, item, ready],
  async ([step, id, loaded], [previous, previousId], onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    if (!loaded) return;
    // Both panels belong to the same draft. Inspecting the frozen evidence
    // must preserve the versions under review, unsaved text and any conflict.
    if (
      id === previousId &&
      chosen.value &&
      (step === 'link-evidence' || previous === 'link-evidence') &&
      (step === 'link-edit' || step === 'link-confirm' || step === 'link-evidence')
    )
      return;
    actionError.value = '';
    conflict.value = false;
    reviewed.value = false;
    if (!step) {
      if (afterSave) {
        await nextTick();
        if (current)
          (document.getElementById(afterSave) ?? document.getElementById('link-add'))?.focus();
        afterSave = '';
      }
      return;
    }
    notice.value = '';
    if (step === 'link-search') {
      if (!results.value) {
        const state = router.options.history.state;
        if (typeof state.searchFrom === 'string' && typeof state.searchTo === 'string')
          dateRange.value = [state.searchFrom, state.searchTo];
        if (typeof state.searchQuery === 'string') query.value = state.searchQuery;
        await search();
      }
      return;
    }
    chosen.value = undefined;
    editing.value = links.value?.find((link) => link.event.id === id);
    news.value = props.article;
    basis.value = editing.value?.note ?? '';
    const event =
      editing.value?.event ??
      (step === 'link-confirm' ? results.value?.items.find((row) => row.id === id) : undefined);
    if (event) chosen.value = event;
    else if (step === 'link-confirm') {
      try {
        const detail = await api<EventDetail>('calendar/' + encodeURIComponent(id));
        if (current) chosen.value = detail.event;
      } catch (e) {
        if (current) actionError.value = message(e);
      }
    } else if (step === 'link-menu') {
      close();
      notice.value = '该关联已不存在。';
    } else actionError.value = '该关联已不存在。';
  },
  { immediate: true, flush: 'post' },
);
async function reread() {
  if (!chosen.value || saving.value) return;
  const origin = route.fullPath;
  rechecking.value = true;
  try {
    const [article, detail, page] = await Promise.all([
      api<NewsDetail>(base),
      api<EventDetail>('calendar/' + encodeURIComponent(chosen.value.id)),
      api<CalendarLinkPage>(base + '/calendar-links'),
    ]);
    if (disposed || route.fullPath !== origin) return;
    news.value = article.item;
    chosen.value = detail.event;
    links.value = page.items ?? [];
    const latest = links.value.find((link) => link.event.id === detail.event.id);
    if (latest && latest.note !== editing.value?.note) basis.value = latest.note;
    editing.value = latest;
    reviewed.value = true;
    conflict.value = false;
    actionError.value = '';
    if (phase.value === 'link-remove' && !editing.value) {
      afterSave = 'link-add';
      close(true);
      notifySaved('关联已解除。');
    }
  } catch (e) {
    if (!disposed && route.fullPath === origin) actionError.value = message(e);
  } finally {
    rechecking.value = false;
  }
}
async function save() {
  const event = chosen.value;
  const submitted = route.fullPath;
  const remove = phase.value === 'link-remove';
  if (!event || saving.value || conflict.value || (remove ? !editing.value : !canSave.value))
    return;
  writing.value = true;
  ++listId;
  try {
    const revision = editing.value?.id ?? 0;
    await api(
      base + '/calendar-links/' + encodeURIComponent(event.id),
      remove ? 'DELETE' : 'PUT',
      remove
        ? { revision }
        : {
            revision,
            news_version: news.value.version,
            event_version: event.version,
            note: basis.value.trim(),
          },
    );
    if (disposed) return;
    actionError.value = '';
    await load();
    if (!disposed && route.fullPath === submitted) {
      afterSave = remove ? 'link-add' : 'linked-event-' + event.id;
      close(true);
      notifySaved(remove ? '关联已解除。' : '关联已确认。');
    }
  } catch (e) {
    if (!disposed && route.fullPath === submitted) {
      actionError.value = message(e);
      conflict.value = e instanceof ApiError && e.status === 409;
    }
  } finally {
    writing.value = false;
  }
}
function focusRemoval() {
  if (phase.value === 'link-remove')
    document.querySelector<HTMLElement>('[role="alertdialog"] button:not([disabled])')?.focus();
}
function onRemovalAction(action: string) {
  if (saving.value || phase.value !== 'link-remove') return;
  if (action === 'confirm') void save();
  else close();
}
function remember(event: MouseEvent, id: string) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const article = root.value?.closest('article');
  const expanded = Array.from(
    article?.querySelectorAll<HTMLElement>(
      'details[open][data-disclosure], [data-disclosure][data-expanded="true"]',
    ) ?? [],
    (el) => el.dataset.disclosure!,
  );
  router.options.history.replace(route.fullPath, {
    linkedReport: props.article.id,
    linkedEvent: id,
    expanded,
    linkRowTop: (event.currentTarget as HTMLElement).getBoundingClientRect().top,
  });
}
onMounted(async () => {
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !phase.value && !busy.value && !saving.value)
      void load();
  }, 30000);
  await load();
  ready.value = true;
  await nextTick();
  if (!disposed) emit('ready');
});
onUnmounted(() => {
  disposed = true;
  ++searchId;
  clearInterval(timer);
});
</script>
<template>
  <section ref="root" aria-labelledby="report-calendar-heading">
    <header class="calendar-link-header">
      <h2 id="report-calendar-heading">关联日程</h2>
      <VarButton
        id="link-add"
        text
        size="small"
        type="primary"
        aria-haspopup="dialog"
        :disabled="!links || saving"
        @click="openSearch"
      >
        <VarIcon name="plus" aria-hidden="true" />关联已有事件
      </VarButton>
    </header>
    <VarAlert v-if="problem" type="danger" variant="tonal">
      {{ problem }} <VarButton text @click="load">重试读取关联</VarButton>
    </VarAlert>
    <p v-if="notice" role="status">{{ notice }}</p>
    <VarSnackbar v-model:show="snackbarOpen" position="bottom"
      ><span role="status">{{ snackbarText }}</span></VarSnackbar
    >

    <p v-if="!links && busy" role="status">正在读取关联…</p>
    <div v-else-if="links && !links.length" role="status" aria-label="尚无关联日程">
      <VarDivider description="（空）" margin="0" />
    </div>
    <ul v-if="links?.length" class="calendar-link-list">
      <li v-for="link in links" :key="link.event.id">
        <div class="calendar-link-row">
          <RouterLink
            :id="'linked-event-' + link.event.id"
            class="calendar-event-link"
            :aria-label="link.event.title"
            :aria-description="eventSummary(link.event) + '。' + link.note"
            :to="{
              name: 'calendar-event',
              params: { id: link.event.id },
              state: { linkedFrom: route.fullPath },
            }"
            @click.capture="remember($event, link.event.id)"
          >
            <VarCell icon="calendar-month-outline" :description="link.note" ripple>
              <strong>{{ link.event.title }}</strong>
              <div class="caption">{{ eventSummary(link.event) }}</div>
            </VarCell>
          </RouterLink>
          <VarMenuSelect
            :close-on-select="false"
            :show="menuOpen(link.event.id)"
            placement="bottom-end"
            @update:show="!$event && menuOpen(link.event.id) && close()"
            @select="selectAction($event, link.event.id)"
            @opened="focusMenu(link.event.id)"
          >
            <VarButton
              :id="'link-more-' + link.event.id"
              text
              round
              :aria-label="'更多关联操作 · ' + link.event.title"
              aria-haspopup="menu"
              :aria-expanded="menuOpen(link.event.id)"
              @click.stop="
                menuOpen(link.event.id) ? close() : open('link-menu', $event, link.event.id)
              "
              ><VarIcon name="dots-vertical" aria-hidden="true"
            /></VarButton>
            <template #options>
              <div
                :id="'link-menu-' + link.event.id"
                :inert="!menuOpen(link.event.id)"
                role="menu"
                aria-label="关联操作"
              >
                <VarMenuOption
                  v-for="action in menuActions"
                  :id="action.value + '-' + link.event.id"
                  :key="action.value"
                  role="menuitem"
                  :value="action.value"
                  :label="action.label"
                  :class="{ 'unlink-option': action.value === 'link-remove' }"
                >
                  <VarIcon class="link-action-icon" :name="action.icon" aria-hidden="true" />
                  {{ action.label }}
                </VarMenuOption>
              </div>
            </template>
          </VarMenuSelect>
        </div>
        <VarAlert
          v-if="link.changed"
          type="warning"
          variant="tonal"
          message="报道或日程已有修订，关联待重新核对。"
        />
      </li>
    </ul>
    <ReportPanel
      :show="sheetOpen"
      :title="steps[sheet]"
      :step="sheet"
      :busy="saving"
      :ready="sheet === 'link-search' ? !!results : !!chosen"
      @back="close()"
    >
      <p v-if="actionError && (sheet === 'link-search' || !chosen)" role="alert">
        {{ actionError }}
      </p>
      <p v-else-if="sheet !== 'link-search' && !chosen" role="status">正在读取日程…</p>
      <div v-if="sheet === 'link-search'">
        <form class="link-search" role="search" aria-label="查找日程" @submit.prevent="search()">
          <VarDateInput
            :model-value="dateRange"
            size="small"
            range
            variant="outlined"
            placeholder="日期范围"
            aria-label="日期范围"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            range-separator=" 至 "
            @update:model-value="setRange"
          />
          <VarInput
            v-model="query"
            size="small"
            variant="outlined"
            placeholder="日程标题或基金代码"
            aria-label="日程标题或基金代码"
            enterkeyhint="search"
            :maxlength="100"
            @keydown.enter="submitKeyword"
          >
            <template #prepend-icon>
              <VarIcon name="magnify" aria-hidden="true" />
            </template>
          </VarInput>
        </form>
        <p v-if="searching" role="status">正在查询日程…</p>
        <p v-if="results && !results.items?.length">此范围没有匹配日程。</p>
        <p v-if="results?.more">仅显示前 30 项，请缩小查找范围。</p>
        <ul v-if="results?.items?.length" class="event-results">
          <li v-for="event in results.items" :key="event.id">
            <button
              :id="'link-result-' + event.id"
              type="button"
              class="event-choice"
              :disabled="linkedIds.has(event.id)"
              @click="choose(event, $event)"
            >
              <VarCell :description="eventSummary(event)">
                <strong>{{ event.title }}</strong>
                <template #extra>
                  <small v-if="linkedIds.has(event.id)">已关联</small>
                  <VarIcon v-else name="chevron-right" aria-hidden="true" />
                </template>
              </VarCell>
            </button>
          </li>
        </ul>
      </div>
      <form
        v-if="(sheet === 'link-confirm' || sheet === 'link-edit') && chosen"
        aria-label="核对关联"
        class="link-edit collection-record"
        @submit.prevent="save"
      >
        <h3>{{ chosen.title }}</h3>
        <LinkedEventInfo :event="chosen" source-label="核对日程原文" />
        <p>核对报道第 {{ news.version }} 版 · {{ news.title }}</p>
        <p class="byline">请核对国家、指标、发布月份或基金代码。</p>
        <p v-if="news.version !== article.version" class="story-text">{{ news.content }}</p>
        <p>
          <ReportInlineAction
            v-if="editing"
            id="open-link-evidence"
            aria-haspopup="dialog"
            :disabled="saving"
            @activate="open('link-evidence', $event, editing.event.id)"
          >
            确认时的依据 · {{ newsTime(editing.confirmed_at) }}
          </ReportInlineAction>
        </p>
        <VarInput
          v-model="basis"
          variant="outlined"
          size="small"
          textarea
          placeholder="关联依据（5–1000 字）"
          aria-label="关联依据"
          :maxlength="1000"
          class="link-basis"
        />
        <ReportRecheckAlert
          v-if="conflict || (editing?.changed && !reviewed)"
          :message="actionError"
          :busy="saving"
          @refresh="reread"
        />
        <VarAlert v-else-if="actionError" type="danger" variant="tonal" role="alert">{{
          actionError
        }}</VarAlert>
        <VarButton text :disabled="saving" @click="close()">取消核对</VarButton>
        <VarButton native-type="submit" type="primary" :disabled="!canSave">确认关联</VarButton>
      </form>
    </ReportPanel>
    <ReportPanel
      :show="phase === 'link-evidence'"
      title="确认时的依据"
      step="link-evidence"
      :ready="!!editing"
      class="collection-record"
      @back="close()"
    >
      <template v-if="editing">
        <p class="byline">确认时间 · {{ newsTime(editing.confirmed_at) }}</p>
        <p class="byline">
          报道第 {{ editing.news_snapshot.version }} 版 · {{ editing.news_snapshot.title }}
        </p>
        <p class="story-text">{{ editing.news_snapshot.content || '来源未提供正文' }}</p>
        <VarDivider />
        <h3>{{ editing.event_snapshot.title }}</h3>
        <LinkedEventInfo :event="editing.event_snapshot" source-label="确认时的日程原文" />
        <p>人工依据：{{ editing.note }}</p>
      </template>
      <p v-else-if="actionError || problem" role="alert">{{ actionError || problem }}</p>
      <p v-else role="status">正在读取确认时的依据…</p>
    </ReportPanel>
    <VarDialog
      :show="phase === 'link-remove'"
      title="解除关联"
      role="alertdialog"
      aria-label="解除关联"
      cancel-button-text="保留关联"
      confirm-button-text="确认解除"
      confirm-button-text-color="var(--color-danger)"
      :confirm-button-disabled="!editing || saving || conflict"
      :cancel-button-disabled="saving"
      @opened="focusRemoval"
      @before-close="onRemovalAction"
    >
      <p v-if="chosen">解除这篇报道与「{{ chosen.title }}」的关联？日程和提醒会保留。</p>
      <p v-else-if="!actionError" role="status">正在读取关联…</p>
      <p v-if="editing">人工依据：{{ editing.note }} · {{ newsTime(editing.confirmed_at) }}</p>
      <ReportRecheckAlert v-if="conflict" :message="actionError" :busy="saving" @refresh="reread" />
      <p v-else-if="actionError" role="alert">{{ actionError }}</p>
    </VarDialog>
  </section>
</template>
