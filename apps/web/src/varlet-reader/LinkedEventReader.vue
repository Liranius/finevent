<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Cell as VarCell,
  Divider as VarDivider,
  Icon as VarIcon,
  Snackbar,
} from '@varlet/ui';
import { computed, nextTick, ref, onMounted, onUnmounted, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { eventOrigin, eventTime, states, type CalendarEvent, type EventDetail } from '../calendar';
import type { CalendarLink, CalendarLinkPage } from '../calendar-links';
import { newsTime, safeNewsURL, sourceName } from '../news';
import { returnToLinkedItem } from '../workspace-navigation';
import CalendarEditPanel from './CalendarEditPanel.vue';
import CalendarSourceInfo from './CalendarSourceInfo.vue';
import EventFollow from './EventFollow.vue';
import LinkConfirmationEvidence from './LinkConfirmationEvidence.vue';
import LinkedEventInfo from './LinkedEventInfo.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { restoreReportFocus, useReportPanels } from './report-panels';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportPanel from './ReportPanel.vue';
import ReportSourceLink from './ReportSourceLink.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const router = useRouter();
const route = useRoute();
const eventId = String(route.params.id);
const path = 'calendar/' + encodeURIComponent(eventId);
const {
  visible: evidenceVisible,
  item,
  open,
  close,
  remember,
} = useReportPanels(['link-evidence']);
const { visible: historyVisible } = useReportPanels(['event-revisions']);
const editPanel = useReportPanels(['edit-event']);
const VarSnackbar = Snackbar.Component;
const savedNotice = ref(false);
const root = ref<HTMLElement>();
const detail = ref<EventDetail>();
const editable = computed(
  () => detail.value && ['manual', 'fund'].includes(detail.value.event.source),
);
const panelOpen = computed(
  () =>
    evidenceVisible.value || historyVisible.value || (editPanel.visible.value && !!editable.value),
);
function applyLatestVersion(latest: EventDetail) {
  detail.value = latest;
  clearNotice();
  updateProblem.value = '';
}
function finishEdit(event: CalendarEvent) {
  if (!detail.value) return;
  applyLatestVersion({
    event,
    revisions: [
      { event, saved_at: event.updated_at },
      ...detail.value.revisions.filter(({ event: revision }) => revision.version !== event.version),
    ],
  });
  savedNotice.value = true;
  editPanel.close();
}
const eventSource = computed(() => safeNewsURL(detail.value?.event.url ?? null));
const sourceLabel = computed(() => {
  const mode = detail.value?.event.provenance?.mode;
  if (mode === 'snapshot') return '官方发布页';
  if (mode === 'upload') return 'BLS 官方日历';
  return '事件原文';
});
const links = ref<CalendarLinkPage>();
const problem = ref('');
const pending = ref(false);
let disposed = false;
let pages = 0;
let failedMore = false;
const updateProblem = ref('');
const offeredEvent = ref<CalendarEvent>();
const notice = ref<HTMLElement>();
const heading = ref<HTMLHeadingElement>();
const applyingUpdate = ref(false);
let dismissedVersion = 0;
let checkingEvent = false;
const updateMessage = computed(() => {
  const next = offeredEvent.value;
  const current = detail.value?.event;
  if (!next || !current) return '';
  if (next.status === 'cancelled' && current.status !== 'cancelled') return '事件已取消。';
  if (
    next.start !== current.start ||
    next.end !== current.end ||
    (next.status === 'rescheduled' && current.status !== 'rescheduled')
  )
    return '事件已改期至 ' + eventTime(next) + '。';
  return '事件有新版本。';
});
function clearNotice() {
  if (notice.value?.contains(document.activeElement)) heading.value?.focus({ preventScroll: true });
  offeredEvent.value = undefined;
}
function dismissUpdate() {
  if (!offeredEvent.value || applyingUpdate.value) return;
  dismissedVersion = offeredEvent.value.version;
  updateProblem.value = '';
  clearNotice();
}
function message(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '事件读取失败。';
}
async function load(more = false, background = false) {
  if (pending.value) return;
  pending.value = true;
  problem.value = '';
  try {
    if (!detail.value) detail.value = await api<EventDetail>(path);
    if (disposed) return;
    const next = await api<CalendarLinkPage>(
      path + '/news-links?before=' + (more ? links.value?.next : 0),
    );
    if (disposed || (background && panelOpen.value)) return;
    const items = more ? (links.value?.items ?? []) : [];
    const existing = new Set(items.map((link) => link.news.id));
    links.value = {
      items: [...items, ...(next.items ?? []).filter((link) => !existing.has(link.news.id))],
      next: next.next,
    };
    pages = more ? pages + 1 : 1;
  } catch (e) {
    if (!disposed) {
      failedMore = more;
      problem.value = message(e);
    }
  } finally {
    pending.value = false;
  }
}
async function retryDetail(event: MouseEvent) {
  const opening = !detail.value;
  await load(failedMore);
  await nextTick();
  if (opening && event.detail === 0 && document.activeElement === document.body)
    heading.value?.focus({ preventScroll: true });
}
function rememberList() {
  router.options.history.replace(route.fullPath, {
    eventLinkPages: pages,
  });
}
function follow(event: MouseEvent, id: number) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (returnToLinkedItem(router, event, { name: 'news-detail', params: { id } })) return;
  remember(event.currentTarget as HTMLElement);
  rememberList();
}
function openPanel(name: 'link-evidence' | 'event-revisions', event: MouseEvent, id?: number) {
  rememberList();
  void open(name, event, id === undefined ? undefined : String(id));
}
const listed = computed(() =>
  links.value?.items.find((link) => link.news.id === Number(item.value)),
);
const fetched = ref<CalendarLink>();
const evidenceError = ref('');
const evidenceRetry = ref(0);
// A shared or reloaded evidence URL can point to a report beyond the first page.
// That report's own endpoint returns all of its event links in one request.
watch(
  [evidenceVisible, item, listed, evidenceRetry],
  async ([show, id, found], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    if (!show) return;
    fetched.value = undefined;
    evidenceError.value = '';
    if (found) return;
    if (!/^[1-9]\d*$/.test(id)) {
      evidenceError.value = '找不到这条已确认关联。';
      return;
    }
    try {
      const page = await api<CalendarLinkPage>('news/' + id + '/calendar-links');
      if (!current) return;
      fetched.value = page.items?.find((link) => link.event.id === eventId);
      if (!fetched.value) evidenceError.value = '找不到这条已确认关联。';
    } catch (cause) {
      if (current) evidenceError.value = message(cause);
    }
  },
  { immediate: true },
);
const evidence = computed(() => listed.value ?? fetched.value);
async function restorePosition() {
  const state = router.options.history.state;
  const targetPages = Number(state.eventLinkPages) || 1;
  while (!disposed && !pending.value && !problem.value && links.value?.next && pages < targetPages)
    await load(true);
  await nextTick();
  if (!disposed && !panelOpen.value && root.value) {
    if (state.reportFocus === 'edit-phone-event')
      document.getElementById('edit-phone-event')?.focus({ preventScroll: true });
    else restoreReportFocus(root.value);
  }
}
watch(
  panelOpen,
  (show) => {
    if (!show && route.name === 'calendar-event') void restorePosition();
  },
  { flush: 'post' },
);
async function refreshEvent(apply = false) {
  if (!detail.value || panelOpen.value) return;
  // An explicit refresh can use the check that's already in flight.
  if (apply) applyingUpdate.value = true;
  if (checkingEvent) return;
  checkingEvent = true;
  try {
    const next = await api<EventDetail>(path);
    if (disposed || panelOpen.value) return;
    updateProblem.value = '';
    if (
      next.event.version <= Math.max(detail.value.event.version, dismissedVersion) ||
      next.event.version < (offeredEvent.value?.version ?? 0)
    )
      return;
    if (applyingUpdate.value) {
      applyLatestVersion(next);
    } else {
      offeredEvent.value = next.event;
    }
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else updateProblem.value = '事件更新失败，已保留当前版本。';
  } finally {
    checkingEvent = false;
    applyingUpdate.value = false;
  }
}
useCalendarRefresh(() => {
  if (panelOpen.value) return;
  void refreshEvent();
  if (pages === 1 && !problem.value) void load(false, true);
});
onMounted(async () => {
  await load();
  await restorePosition();
});
onUnmounted(() => {
  disposed = true;
});
</script>
<template>
  <main ref="root" class="reader-detail" aria-label="事件详情">
    <div v-if="offeredEvent" ref="notice" class="event-update-notice">
      <VarAlert type="warning" variant="tonal" closeable @close="dismissUpdate">
        {{ updateMessage }}{{ updateProblem }}
        <ReportInlineAction :disabled="applyingUpdate" @activate="refreshEvent(true)"
          >刷新</ReportInlineAction
        >查看最新详情。
        <template #close-icon>
          <VarButton
            text
            round
            size="small"
            aria-label="关闭事件更新提示"
            :disabled="applyingUpdate"
          >
            <VarIcon name="window-close" aria-hidden="true" />
          </VarButton>
        </template>
      </VarAlert>
    </div>
    <div class="reader-scroll">
      <article class="report-page">
        <p v-if="updateProblem && !offeredEvent" role="alert">
          {{ updateProblem }} <VarButton text @click="refreshEvent()">重试更新</VarButton>
        </p>
        <ReaderRetryMessage v-if="problem" :message="problem" @retry="retryDetail" />
        <p v-if="!detail && pending" role="status">正在读取事件…</p>
        <template v-if="detail">
          <header class="report-heading">
            <div class="event-heading-row">
              <div>
                <div class="report-category">{{ states[detail.event.status] }}</div>
                <h1 ref="heading" tabindex="-1">{{ detail.event.title }}</h1>
              </div>
              <VarButton
                v-if="editable"
                id="edit-calendar-event"
                class="calendar-desktop-edit"
                text
                size="small"
                aria-haspopup="dialog"
                @click="editPanel.open('edit-event', $event)"
              >
                <VarIcon namespace="finevent" name="pencil-outline" aria-hidden="true" />
                编辑事件
              </VarButton>
            </div>
            <div class="report-source">
              <strong>{{ eventOrigin(detail.event) }}</strong>
              <span v-if="eventSource" class="report-origin"
                ><span aria-hidden="true">/</span>
                <!-- WebKit 的默认 Tab 顺序会跳过未显式设置 tabindex 的原文和发布机构链接。 -->
                <ReportSourceLink :href="eventSource" tabindex="0">{{
                  sourceLabel
                }}</ReportSourceLink>
              </span>
            </div>
            <div class="report-times">
              <span>{{ eventTime(detail.event) }}</span>
              <span>第 {{ detail.event.version }} 版</span>
              <ReportInlineAction
                v-if="detail.revisions?.length"
                id="event-history"
                aria-haspopup="dialog"
                :aria-expanded="historyVisible"
                @activate="openPanel('event-revisions', $event)"
                >历史修订</ReportInlineAction
              >
            </div>
          </header>
          <p class="story-text report-copy">{{ detail.event.evidence }}</p>
          <p v-if="detail.event.fund_code" class="byline">基金代码：{{ detail.event.fund_code }}</p>
          <p v-if="detail.event.conditions" class="byline">
            限制条件：{{ detail.event.conditions }}
          </p>
          <CalendarSourceInfo :event="detail.event" />
          <EventFollow
            :event-id="eventId"
            :cancelled="detail.event.status === 'cancelled'"
            @expired="emit('expired')"
          />
          <section class="report-followup" aria-labelledby="event-news">
            <header class="calendar-link-header">
              <h2 id="event-news">相关报道</h2>
            </header>
            <div v-if="links && !links.items.length" role="status" aria-label="尚无相关报道">
              <VarDivider description="（空）" margin="0" />
            </div>
            <ul class="calendar-link-list">
              <li v-for="link in links?.items" :key="link.news.id">
                <RouterLink
                  :id="'linked-news-' + link.news.id"
                  class="record-row"
                  :aria-label="link.news.title"
                  :to="{
                    name: 'news-detail',
                    params: { id: link.news.id },
                    state: { linkedFrom: route.fullPath },
                  }"
                  @click.capture="follow($event, link.news.id)"
                >
                  <VarCell
                    description-class="event-report-description"
                    :description="
                      sourceName(link.news.source) +
                      ' · 来源发布 ' +
                      newsTime(link.news.published_at) +
                      '\n' +
                      link.note
                    "
                    ripple
                  >
                    {{ link.news.title }}
                    <template #extra><VarIcon name="chevron-right" aria-hidden="true" /></template>
                  </VarCell>
                </RouterLink>
                <VarAlert v-if="link.changed" type="warning" variant="tonal"
                  >报道或事件已有修订，关联待重新核对。</VarAlert
                >
                <div class="report-times event-confirmed">
                  <span>人工确认于 {{ newsTime(link.confirmed_at) }}</span>
                  <ReportInlineAction
                    :id="'event-evidence-' + link.news.id"
                    aria-haspopup="dialog"
                    @activate="openPanel('link-evidence', $event, link.news.id)"
                    >确认时的依据</ReportInlineAction
                  >
                </div>
              </li>
            </ul>
            <VarButton v-if="links?.next" text :disabled="pending" @click="load(true)"
              >加载更早关联</VarButton
            >
          </section>
        </template>
      </article>
    </div>
  </main>
  <Teleport v-if="editable" to="#calendar-phone-action">
    <VarButton
      id="edit-phone-event"
      text
      round
      aria-label="编辑事件"
      aria-haspopup="dialog"
      @click="editPanel.open('edit-event', $event)"
    >
      <VarIcon namespace="finevent" name="pencil-outline" :size="24" aria-hidden="true" />
    </VarButton>
  </Teleport>
  <CalendarEditPanel
    v-if="detail && editable"
    :show="editPanel.visible.value"
    :event="detail.event"
    @back="editPanel.close()"
    @saved="finishEdit"
    @refreshed="applyLatestVersion"
    @expired="emit('expired')"
  />
  <VarSnackbar v-model:show="savedNotice" position="bottom"
    ><span role="status">事件已保存</span></VarSnackbar
  >
  <ReportPanel
    :show="evidenceVisible"
    title="确认时的依据"
    step="link-evidence"
    :ready="!!evidence || !!evidenceError"
    class="collection-record"
    @back="close()"
  >
    <LinkConfirmationEvidence v-if="evidence" :link="evidence" />
    <p v-else-if="evidenceError" role="alert">
      {{ evidenceError }} <VarButton text @click="evidenceRetry++">重试</VarButton>
    </p>
    <p v-else role="status">正在读取确认时的依据…</p>
  </ReportPanel>
  <ReportPanel
    :show="historyVisible"
    title="历史修订"
    step="event-revisions"
    :ready="!!detail || !!problem"
    @back="close()"
  >
    <template v-if="detail?.revisions?.length">
      <article
        v-for="(version, index) in detail.revisions"
        :key="version.event.version"
        class="record-revision"
      >
        <VarDivider v-if="index" />
        <h3>第 {{ version.event.version }} 版 · {{ version.event.title }}</h3>
        <p class="byline">归档 {{ newsTime(version.saved_at) }}</p>
        <LinkedEventInfo :event="version.event" />
        <CalendarSourceInfo :event="version.event" historical />
      </article>
    </template>
    <p v-else-if="detail">尚无历史修订。</p>
    <p v-else-if="problem" role="alert">
      {{ problem }} <VarButton text @click="load()">重试</VarButton>
    </p>
    <p v-else role="status">正在读取历史修订…</p>
  </ReportPanel>
</template>
