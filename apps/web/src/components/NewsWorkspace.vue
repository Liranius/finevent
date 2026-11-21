<script setup lang="ts">
import { mdiRefresh, mdiMagnify, mdiArrowLeft, mdiChevronLeft, mdiChevronRight } from '@mdi/js';
import { computed, nextTick, onMounted, onUnmounted, ref, watch, watchPostEffect } from 'vue';
import { onBeforeRouteUpdate, onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { useDisplay } from 'vuetify';
import { VBtn, VIcon, VTab, VTabs } from 'vuetify/components';

import { api, ApiError } from '../api';
import {
  firstSeenName,
  newsDayHeading,
  newsDetailTimes,
  newsRowTimes,
  safeNewsURL,
  sourceName,
  topicNames,
  type NewsDetail,
  type NewsMeta,
  type NewsPage,
  type NewsEntry,
} from '../news';
import { useNewsPull } from '../news-pull';
import { readSearch, feedQuery, dateError } from '../news-search';
import { workspaceScroll, type NewsNavigation, type ReaderPosition } from '../workspace-navigation';
import CalendarLinks from './CalendarLinks.vue';
import NewsAnalysis from './NewsAnalysis.vue';
import QuotedText from './QuotedText.vue';
import ReportMetadata from './ReportMetadata.vue';
import ReportSearch from './ReportSearch.vue';
import SourceLink from './SourceLink.vue';

const props = defineProps<{ navigation?: NewsNavigation }>();
const emit = defineEmits<{ expired: []; remember: [state: NewsNavigation] }>();
const route = useRoute();
const router = useRouter();
const meta = ref<NewsMeta | null>(null);
const feed = ref<NewsPage | null>(null);
const detail = ref<NewsDetail | null>(null);
const detailCategories = computed(() =>
  meta.value
    ? topicNames(detail.value?.item.classification?.categories, meta.value.categories)
    : '',
);
const sourceUrl = computed(() => safeNewsURL(detail.value?.item.url ?? null));
const detailTimes = computed(() => detail.value && newsDetailTimes(detail.value.item));
const selected = computed(() => (route.name === 'news-detail' ? Number(route.params.id) : 0));
const busy = ref(false);
const detailBusy = ref(false);
const error = ref('');
const pollError = ref('');
const changed = ref(false);
const listing = computed(() => route.name === 'news' || route.name === 'news-results');
const results = computed(() => route.name === 'news-results');
const important = computed(() => route.name === 'news' && route.query.tab === 'important');
const { width } = useDisplay();
const desktop = computed(() => width.value >= 850);
const searchEntry = ref<HTMLButtonElement>();
const searchHidden = ref(0);
const lastRead = ref(0);
let anchorId = 0;
const now = ref(Date.now());
let rowTop: number | undefined;
let pages = 0;
let anchorTime: number | undefined;
let applied = new URLSearchParams();
let feedOwner = '';
const lastFocused = ref(0);
const tabFeeds = new Map<string, { page: NewsPage; pages: number }>();
let restoredInDetail = false;
const positions: NewsNavigation = { ...props.navigation };
const canTurn = ref(false);
const currentIndex = computed(
  () => feed.value?.items.findIndex((item) => item.id === selected.value) ?? -1,
);
const byPublication = ref(false);
function queryForPath(path: string) {
  const target = router.resolve(path);
  const filters = readSearch(target.name === 'news-results' ? target.query : {});
  if (target.name === 'news' && target.query.tab === 'important') filters.importance = '3';
  return filters;
}
function snapshot(): ReaderPosition {
  return {
    lastSelected: anchorId,
    lastRead: lastRead.value,
    focusRow: !!anchorId && (anchorId === lastRead.value || anchorId === lastFocused.value),
    pages,
    rowTop,
    anchorTime,
    scrollTop: workspaceScroll().scrollTop,
  };
}
function rememberList() {
  if (!listing.value || feedOwner !== route.fullPath) return;
  const state = snapshot();
  positions[feedOwner] = state;
  if (router.options.history.state.current === route.fullPath)
    router.options.history.replace(route.fullPath, { newsReader: { ...state } });
}
function rememberViewport() {
  if (!listing.value || feedOwner !== route.fullPath) return;
  const scroll = workspaceScroll();
  const active = document.activeElement;
  const rows = [...scroll.querySelectorAll<HTMLButtonElement>('.news-title')];
  const top =
    scroll.getBoundingClientRect().top + (document.querySelector('.feed-dock')?.clientHeight ?? 0);
  const focused = rows.find((el) => el === active && el.getBoundingClientRect().bottom > top);
  const inView = (el: Element) =>
    el.getBoundingClientRect().bottom > top &&
    el.getBoundingClientRect().top < scroll.getBoundingClientRect().bottom;
  const previous = rows.find((el) => el.id === 'news-item-' + lastFocused.value && inView(el));
  const visible = focused ?? previous ?? rows.find(inView);
  const item = feed.value?.items.find((i) => visible?.id === 'news-item-' + i.id);
  if (visible && item) {
    anchorId = item.id;
    anchorTime = listTime(item);
    rowTop = visible.getBoundingClientRect().top;
  }
  rememberList();
}
onBeforeRouteUpdate((to) => {
  if (to.name !== 'news-detail') rememberViewport();
});
onBeforeRouteLeave((to) => {
  if (
    to.name === 'calendar-event' &&
    selected.value &&
    router.options.history.state.current === route.fullPath
  ) {
    const link = document.getElementById('reader-event-' + String(to.params.id));
    if (link && article.value?.contains(link)) {
      const sections = Array.from(
        article.value.querySelectorAll<HTMLDetailsElement>('details[open][data-disclosure]'),
        (el) => el.dataset.disclosure!,
      );
      router.options.history.replace(route.fullPath, {
        calendarReturn: {
          news: selected.value,
          target: link.id,
          top: link.getBoundingClientRect().top,
          sections,
        },
      });
    }
  }
  if (to.name !== 'news-detail') rememberViewport();
});
function switchTab(tab: string) {
  if (important.value === (tab === 'important')) return;
  void router.replace({
    name: 'news',
    query: tab === 'important' ? { tab } : {},
    state: { newsReader: null },
  });
}
function searchPage() {
  if (results.value)
    void router.replace({
      name: 'news-search',
      query: route.query,
      state: { editingResults: route.fullPath },
    });
  else void router.push({ name: 'news-search' });
}
function backFromResults() {
  if (router.options.history.state.back) router.back();
  else void router.replace({ name: 'news' });
}
function onScroll() {
  const bar = searchEntry.value?.getBoundingClientRect();
  searchHidden.value = bar?.height
    ? Math.min(
        1,
        Math.max(0, (workspaceScroll().getBoundingClientRect().top - bar.top) / bar.height),
      )
    : 0;
}
watchPostEffect(onScroll);
const groups = computed(() => {
  const days = new Map<string, { item: NewsEntry; times: ReturnType<typeof newsRowTimes> }[]>();
  for (const item of feed.value?.items ?? []) {
    const times = newsRowTimes(item, byPublication.value);
    const row = { item, times };
    const group = days.get(times.day);
    if (group) group.push(row);
    else days.set(times.day, [row]);
  }
  return days;
});
function listTime(item: NewsPage['items'][number]) {
  return byPublication.value ? item.published_at : item.first_seen;
}
let feedRequest = 0,
  detailRequest = 0;
let disposed = false;

let timer: ReturnType<typeof setInterval> | undefined;
let checking = false;
let detailWatermark: number | undefined;
const restoring = ref(false);
const failure = ref<'initial' | 'more' | 'refresh' | 'restore' | ''>('');
const refreshing = ref(false);
const refreshed = ref(false);
let dismissRefresh: ReturnType<typeof setTimeout> | undefined;
function clearRefreshNotice() {
  clearTimeout(dismissRefresh);
  refreshed.value = false;
}
const sentinel = ref<HTMLElement>();
let navigationRequest = 0;
function handleError(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '新闻暂时无法读取，请重试。';
}
async function load(operation: 'initial' | 'more' | 'refresh' | 'restore' = 'initial') {
  const more = operation === 'more' || operation === 'restore';
  if (more && (!feed.value?.next || busy.value)) return;
  const request = ++feedRequest;
  busy.value = true;
  refreshing.value = operation === 'refresh';
  failure.value = '';
  error.value = '';
  const query = new URLSearchParams(applied);
  if (more && feed.value?.next) query.set('cursor', feed.value.next);
  try {
    const [next, info] = await Promise.all([
      api<NewsPage>(`news?${query}`),
      more && meta.value ? meta.value : api<NewsMeta>('news/meta'),
    ]);
    if (disposed || request !== feedRequest) return;
    if (more && feed.value) {
      const existing = new Set(feed.value.items.map((item) => item.id));
      feed.value = {
        ...next,
        watermark: feed.value.watermark,
        items: [...feed.value.items, ...next.items.filter((item) => !existing.has(item.id))],
      };
      pages++;
    } else {
      feed.value = next;
      pages = 1;
      changed.value = false;
      pollError.value = '';
    }
    meta.value = info;
    return true;
  } catch (cause) {
    if (!disposed && request === feedRequest) {
      failure.value = operation;
      error.value = handleError(cause);
    }
  } finally {
    if (!disposed && request === feedRequest) {
      busy.value = false;
      refreshing.value = false;
    }
  }
}
const quote = ref('');
const article = ref<HTMLElement>();
async function cite(text: string) {
  quote.value = text;
  await nextTick();
  const el =
    article.value?.querySelector<HTMLElement>('.news-copy mark, h1 mark') ??
    document.getElementById('news-detail-heading');
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'center' });
}
// Both panels fetch independently. Restore the event row after their final heights are known.
const footerReady = new Set<'analysis' | 'links'>();
async function footerLoaded(part: 'analysis' | 'links') {
  footerReady.add(part);
  if (footerReady.size < 2) return;
  const saved = router.options.history.state.calendarReturn as
    | { news: number; target: string; top: number; sections: string[] }
    | undefined;
  if (!saved || saved.news !== selected.value) return;
  await nextTick();
  if (!article.value || saved.news !== selected.value) return;
  router.options.history.replace(route.fullPath, { calendarReturn: null });
  const target = document.getElementById(saved.target);
  if (
    !target ||
    !article.value.contains(target) ||
    (document.activeElement !== document.body &&
      document.activeElement?.id !== 'news-detail-heading')
  )
    return;
  for (const fold of article.value.querySelectorAll<HTMLDetailsElement>(
    'details[data-disclosure]',
  )) {
    fold.open = saved.sections.includes(fold.dataset.disclosure!);
  }
  workspaceScroll().scrollBy(0, target.getBoundingClientRect().top - saved.top);
  target.focus({ preventScroll: true });
}
async function loadDetail(id: number) {
  footerReady.clear();
  quote.value = '';
  const request = ++detailRequest;
  detailBusy.value = true;
  detail.value = null;
  error.value = '';
  try {
    const next = await api<NewsDetail>(`news/${id}`);
    if (disposed || request !== detailRequest) return;
    detail.value = next;
    await nextTick();
    if (!disposed && request === detailRequest) {
      workspaceScroll().scrollTo(0, 0);
      document.getElementById('news-detail-heading')?.focus({ preventScroll: true });
    }
  } catch (cause) {
    if (!disposed && request === detailRequest) error.value = handleError(cause);
  } finally {
    if (!disposed && request === detailRequest) detailBusy.value = false;
  }
}
function open(item: NewsEntry) {
  const id = item.id;
  if (listing.value) {
    anchorId = id;
    lastRead.value = id;
    anchorTime = listTime(item);
    rowTop = document.getElementById('news-item-' + id)?.getBoundingClientRect().top;
    rememberList();
  }
  void router.push({
    name: 'news-detail',
    params: { id },
    state: { readerOrigin: listing.value ? route.fullPath : null, turnPages: pages },
  });
}
// On reload new records can move the saved article past its old page.
function anchorIsBeyondPage(id: number, time: number | undefined) {
  const last = feed.value?.items.at(-1);
  if (!last || time === undefined || !id || feed.value?.items.some((item) => item.id === id))
    return false;
  const difference = listTime(last) - time || last.id - id;
  return applied.get('order') === 'discovered_asc' ? difference < 0 : difference > 0;
}
async function turn(offset: number) {
  if (!canTurn.value || busy.value || detailBusy.value || currentIndex.value < 0) return;
  const index = currentIndex.value + offset;
  const path = route.fullPath;
  if (index === feed.value?.items.length && feed.value.next) {
    if (!(await load('more')) || route.fullPath !== path) return;
  }
  const item = feed.value?.items[index];
  if (item)
    await router.replace({
      name: 'news-detail',
      params: { id: item.id },
      state: { readerOrigin: feedOwner, turnPages: pages },
    });
}
function turnKey(event: KeyboardEvent) {
  if (
    !desktop.value ||
    !selected.value ||
    event.isComposing ||
    event.repeat ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    (event.target instanceof Element &&
      event.target.closest('input,textarea,select,[contenteditable="true"]')) ||
    document.querySelector('.v-overlay--active,.q-dialog,.q-menu,dialog[open]')
  )
    return;
  const key = event.key.toLowerCase();
  if ((key === 'j' || key === 'k') && canTurn.value) {
    event.preventDefault();
    void turn(key === 'j' ? 1 : -1);
  }
}
function selectFeed(path: string) {
  if (feedOwner !== path) {
    if (feedOwner && feed.value && router.resolve(feedOwner).name === 'news')
      tabFeeds.set(feedOwner, { page: feed.value, pages });
    const cached = tabFeeds.get(path);
    feed.value = cached?.page ?? null;
    pages = cached?.pages ?? 0;
    changed.value = false;
    pollError.value = '';
  }
  feedOwner = path;
  const filters = queryForPath(path);
  applied = feedQuery(filters);
  byPublication.value = filters.order === 'published';
}
async function syncRoute() {
  if (route.meta.workspace !== 'news') return;
  const request = ++navigationRequest;
  pull.cancel();
  clearRefreshNotice();
  ++feedRequest;
  busy.value = false;
  refreshing.value = false;
  failure.value = '';
  restoring.value = listing.value;
  canTurn.value = false;
  ++detailRequest;
  detailBusy.value = false;
  error.value = '';
  if (route.name === 'news-search') {
    workspaceScroll().scrollTo(0, 0);
    if (!meta.value) {
      try {
        const info = await api<NewsMeta>('news/meta');
        if (request === navigationRequest) meta.value = info;
      } catch (cause) {
        if (request === navigationRequest) error.value = handleError(cause);
      }
    }
    return;
  }
  if (selected.value) {
    if (!meta.value) void checkChanges();
    await loadDetail(selected.value);
    if (request !== navigationRequest || !detail.value) return;
    const origin = router.options.history.state.readerOrigin;
    if (
      typeof origin === 'string' &&
      origin === router.options.history.state.back &&
      ['news', 'news-results'].includes(String(router.resolve(origin).name))
    ) {
      selectFeed(origin);
      if (!feed.value) {
        if (!(await load())) return;
        restoredInDetail = true;
      }
      while (
        request === navigationRequest &&
        currentIndex.value < 0 &&
        feed.value?.next &&
        (pages < Number(router.options.history.state.turnPages ?? 1) ||
          anchorIsBeyondPage(selected.value, listTime(detail.value.item)))
      ) {
        if (!(await load('restore'))) return;
      }
      canTurn.value = request === navigationRequest && currentIndex.value >= 0;
    }
    return;
  }
  try {
    await restoreList(request);
  } finally {
    if (request === navigationRequest) restoring.value = false;
  }
}
async function restoreList(request: number) {
  const initialFocus = document.activeElement;
  const path = route.fullPath;
  ++detailRequest;
  detail.value = null;
  detailBusy.value = false;
  error.value = '';
  const fresh = results.value && router.options.history.state.freshResults === true;
  const saved = fresh
    ? undefined
    : ((router.options.history.state.newsReader as ReaderPosition | null) ?? positions[path]);
  selectFeed(path);
  if (fresh) {
    feed.value = null;
    pages = 0;
    router.options.history.replace(path, { freshResults: false, newsReader: null });
  }
  if (restoredInDetail) {
    feed.value = null;
    pages = 0;
    restoredInDetail = false;
  }
  if (results.value && dateError(queryForPath(path))) {
    error.value = '首次记录日期范围无效，请修改搜索。';
    return;
  }
  anchorId = saved?.lastSelected ?? 0;
  lastRead.value = saved?.lastRead ?? 0;
  rowTop = saved?.rowTop;
  anchorTime = saved?.anchorTime;
  if (!feed.value) {
    if (!(await load())) return;
  }
  const current = () => !disposed && request === navigationRequest && route.fullPath === path;
  const targetPages = saved?.pages ?? 1;
  while (
    current() &&
    feed.value?.next &&
    (pages < targetPages || anchorIsBeyondPage(anchorId, anchorTime))
  ) {
    if (!(await load('restore'))) return;
  }
  await nextTick();
  if (!current()) return;
  const anchor = document.getElementById('news-item-' + anchorId);
  let target = document.getElementById('news-heading');
  if (anchor && typeof rowTop === 'number') {
    workspaceScroll().scrollBy(0, anchor.getBoundingClientRect().top - rowTop);
    // The anchor may now be at a page boundary. Load enough rows below it to
    // reach the original offset without being clamped to the document bottom.
    while (current() && feed.value?.next && anchor.getBoundingClientRect().top > rowTop + 1) {
      if (!(await load('restore'))) return;
      await nextTick();
      if (!current()) return;
      workspaceScroll().scrollBy(0, anchor.getBoundingClientRect().top - rowTop);
    }
    if (saved?.focusRow !== false) target = anchor;
  } else {
    workspaceScroll().scrollTo(0, anchorId ? 0 : (saved?.scrollTop ?? 0));
  }
  const focus = document.activeElement;
  if (focus?.getAttribute('role') !== 'tab' && (focus === initialFocus || focus === document.body))
    target?.focus({ preventScroll: true });
}
async function retry() {
  if (selected.value && failure.value === 'more') return turn(1);
  if (selected.value && (failure.value === 'restore' || failure.value === 'initial'))
    return syncRoute();
  if (failure.value === 'refresh') return refresh();
  if (selected.value) return loadDetail(selected.value);
  if (failure.value === 'more') return load('more');
  await syncRoute();
}
watch(() => (selected.value ? route.path : route.fullPath), syncRoute);
async function refresh() {
  if (busy.value || detailBusy.value || restoring.value) return;
  clearRefreshNotice();
  const id = selected.value;
  if (id) {
    const path = route.fullPath;
    const version = ++feedRequest;
    try {
      const { watermark } = await api<{ watermark: number }>('news/changes?after=0');
      if (disposed || route.fullPath !== path || version !== feedRequest) return;
      detailWatermark = watermark;
      changed.value = false;
      await loadDetail(id);
    } catch (cause) {
      if (!disposed && route.fullPath === path) error.value = handleError(cause);
    }
  } else if (await load('refresh')) {
    if (!selected.value) {
      anchorId = 0;
      lastRead.value = 0;
      rowTop = undefined;
      anchorTime = undefined;
      rememberList();
      workspaceScroll().scrollTo(0, 0);
      refreshed.value = true;
      dismissRefresh = setTimeout(clearRefreshNotice, 1800);
    }
  }
}
const pull = useNewsPull(() => listing.value && !busy.value && !restoring.value, refresh);
const pullHint = pull.hint;
watchPostEffect((cleanup) => {
  const end = sentinel.value;
  if (!end || !feed.value?.next || selected.value || busy.value || restoring.value || failure.value)
    return;
  const observer = new IntersectionObserver(
    (entries) => {
      if (
        entries.some((entry) => entry.isIntersecting) &&
        end === sentinel.value &&
        !busy.value &&
        !restoring.value &&
        !failure.value &&
        listing.value
      )
        void load('more');
    },
    { root: workspaceScroll() },
  );
  observer.observe(end);
  cleanup(() => observer.disconnect());
});
async function checkChanges() {
  if (
    (!listing.value && !selected.value) ||
    disposed ||
    busy.value ||
    checking ||
    (!feed.value && !selected.value)
  )
    return;
  checking = true;
  const request = feedRequest;
  const after = selected.value ? (detailWatermark ?? feed.value?.watermark) : feed.value?.watermark;
  try {
    const [changes, info] = await Promise.allSettled([
      api<{ watermark: number; changed: number; reset: boolean }>(
        `news/changes?after=${after ?? 0}`,
      ),
      api<NewsMeta>('news/meta'),
    ]);
    if (disposed || request !== feedRequest) return;
    if (info.status === 'fulfilled') meta.value = info.value;
    if (changes.status === 'fulfilled') {
      // A direct link starts at the current watermark, excluding older changes.
      if (after === undefined) detailWatermark = changes.value.watermark;
      else changed.value = changed.value || changes.value.reset || changes.value.changed > 0;
    }
    const failure = [changes, info].find((result) => result.status === 'rejected');
    pollError.value = failure ? handleError(failure.reason) : '';
  } finally {
    checking = false;
  }
}
function onVisible() {
  if (document.visibilityState === 'visible') {
    now.value = Date.now();
    void checkChanges();
  }
}
function labels(entry: NewsPage['items'][number]) {
  return entry.classification
    ? topicNames(entry.classification.categories, meta.value?.categories) || '未分类'
    : '分类处理中';
}
onMounted(async () => {
  workspaceScroll().addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('keydown', turnKey);
  await syncRoute();
  if (disposed) return;
  timer = setInterval(onVisible, 30000);
  document.addEventListener('visibilitychange', onVisible);
});
onUnmounted(() => {
  emit('remember', { ...positions });
  document.getElementById('workspace-scroll')?.removeEventListener('scroll', onScroll);
  window.removeEventListener('keydown', turnKey);
  disposed = true;
  ++feedRequest;
  ++detailRequest;
  clearInterval(timer);
  clearTimeout(dismissRefresh);
  document.removeEventListener('visibilitychange', onVisible);
});
</script>

<template>
  <section class="news-workspace" :class="{ 'news-feed': !selected }" aria-label="报道工作区">
    <ReportSearch
      v-if="route.name === 'news-search'"
      :key="route.fullPath"
      :meta="meta"
      @expired="emit('expired')"
    />
    <template v-if="listing">
      <h1 id="news-heading" class="reader-visually-hidden" tabindex="-1">
        {{ results ? '搜索结果' : '报道记录' }}
      </h1>
      <template v-if="!results">
        <button
          v-if="!desktop"
          id="feed-search"
          ref="searchEntry"
          type="button"
          :inert="searchHidden === 1"
          class="feed-search-entry"
          @click="searchPage"
        >
          <VIcon :icon="mdiMagnify" size="24" />
          搜索报道
        </button>
        <div class="feed-dock">
          <VTabs
            class="report-tabs"
            aria-label="报道栏目"
            :model-value="important ? 'important' : 'all'"
            color=""
            slider-color="primary"
            slider-variant="secondary"
            @update:model-value="switchTab"
          >
            <VTab id="tab-all" value="all" aria-controls="feed-panel">全部</VTab>
            <VTab id="tab-important" value="important" aria-controls="feed-panel">重要</VTab>
          </VTabs>
          <span class="report-count" role="status">{{
            feed?.total != null ? feed.total + ' 篇' : ''
          }}</span>
          <VBtn
            v-if="!desktop"
            class="feed-search-icon"
            :style="{ '--search-progress': searchHidden }"
            :inert="searchHidden === 0"
            :tabindex="searchHidden === 1 ? 0 : -1"
            color=""
            :icon="mdiMagnify"
            variant="text"
            aria-label="搜索报道"
            @click="searchPage"
          />
        </div>
      </template>
      <Teleport v-else defer to="#news-toolbar" :disabled="!desktop">
        <div class="report-search-bar result-bar">
          <VBtn
            :icon="mdiArrowLeft"
            size="44"
            variant="text"
            aria-label="返回"
            @click="backFromResults"
          />
          <VBtn
            variant="tonal"
            rounded="pill"
            :prepend-icon="mdiMagnify"
            aria-label="修改搜索"
            @click="searchPage"
            ><span class="result-query">{{ readSearch(route.query).q || '全部报道' }}</span></VBtn
          >
        </div>
      </Teleport>
    </template>
    <div
      v-if="listing && (pullHint || refreshing || refreshed)"
      class="news-pull-hint"
      role="status"
    >
      {{ refreshing ? '正在刷新报道…' : pullHint || '报道已刷新' }}
    </div>
    <p
      v-if="error && (failure !== 'more' || selected)"
      class="message error"
      :class="{ 'news-refresh-error': failure === 'refresh' && feed }"
      role="alert"
    >
      {{ error }}
      <VBtn variant="text" :disabled="busy || detailBusy" @click="retry">重试新闻</VBtn>
    </p>
    <p v-if="pollError && (listing || selected)" class="message error" role="alert">
      自动检查更新失败：{{ pollError }}
      <VBtn variant="text" @click="checkChanges">重试更新检查</VBtn>
    </p>
    <p v-if="changed && (listing || selected)" class="message" role="status">
      有新增报道或修订。<VBtn
        variant="text"
        :disabled="busy || detailBusy || restoring"
        @click="refresh"
      >
        更新当前内容
      </VBtn>
    </p>
    <p v-if="listing && feed?.backlog" class="caption" role="status">
      {{ feed.backlog }} 条历史报道正在补齐分类，筛选结果可能暂不完整。
    </p>
    <div
      v-if="listing"
      id="feed-panel"
      :role="results ? undefined : 'tabpanel'"
      :aria-labelledby="results ? 'news-heading' : important ? 'tab-important' : 'tab-all'"
    >
      <div class="news-stream-meta">
        <template v-if="results"
          ><span>搜索结果</span
          ><span role="status">{{
            feed?.total != null ? '共 ' + feed.total + ' 篇报道' : ''
          }}</span></template
        >
        <span class="reader-visually-hidden"
          >按{{ byPublication ? '来源发布' : '首次记录' }} · 北京时间</span
        >
        <VBtn
          class="news-refresh"
          :icon="mdiRefresh"
          aria-label="刷新新闻"
          title="刷新新闻"
          variant="text"
          color="primary"
          size="large"
          :disabled="busy || restoring"
          @click="refresh"
        />
      </div>
      <p v-if="!feed && busy" role="status" class="empty">正在读取已采集报道…</p>
      <p v-else-if="feed && !feed.items.length" class="empty">
        {{ results ? '没有符合搜索条件的报道。' : '暂无报道。' }}
        <VBtn v-if="results" variant="text" @click="searchPage">调整条件</VBtn>
      </p>
      <section v-for="[day, items] in groups" :key="day" class="news-day">
        <h2>{{ newsDayHeading(listTime(items[0]!.item), now) || day }}</h2>
        <ol class="news-list" aria-label="报道列表">
          <li
            v-for="{ item, times } in items"
            :key="item.id"
            class="news-row"
            :class="{ 'news-just-read': item.id === lastRead }"
          >
            <button
              :id="'news-item-' + item.id"
              class="news-title news-record"
              :aria-label="item.display_title || item.title"
              :aria-describedby="`news-meta-${item.id} news-tags-${item.id}`"
              @focus="lastFocused = item.id"
              @click="open(item)"
            >
              <span :id="'news-meta-' + item.id" class="news-row-meta">
                <span v-if="item.classification?.importance === 3" class="news-rule-important"
                  >重要 · 规则</span
                >
                <span>{{ sourceName(item.source) }}</span>
                <span class="news-secondary-time">{{ times.secondary }}</span>
                <span v-if="times.earlierPublication" class="news-earlier-publication">{{
                  times.earlierPublication
                }}</span>
                <span v-if="item.version > 1">修订 {{ item.version }}</span>
                <span v-if="item.id === lastRead" class="news-read-marker">刚读到这里</span>
                <span class="news-clock">{{ times.clock }}</span>
              </span>
              <strong>{{ item.display_title || item.title }}</strong>
              <span v-if="item.excerpt" class="news-excerpt">{{ item.excerpt }}</span>
              <span :id="'news-tags-' + item.id" class="news-tags">
                <span>{{ labels(item) }}</span>
                <span v-if="item.classification?.industries.length" class="news-industries"
                  >提及：{{
                    topicNames(item.classification.industries.slice(0, 2), meta?.industries, '、')
                  }}</span
                >
              </span>
            </button>
          </li>
        </ol>
      </section>
      <div v-if="feed?.next" ref="sentinel" class="news-page-end">
        <p v-if="failure === 'more'" class="error" role="alert">{{ error }}</p>
        <span v-if="busy && !refreshing" role="status">正在加载更多报道…</span>
        <VBtn variant="text" :disabled="busy || restoring" @click="load('more')">
          {{ failure === 'more' ? '重试加载更多报道' : '加载更多报道' }}
        </VBtn>
      </div>
    </div>
    <template v-else-if="selected">
      <p v-if="detailBusy" class="empty" role="status">正在读取报道证据…</p>
      <div v-if="detail" class="news-detail-grid">
        <article ref="article" class="news-body">
          <header class="report-heading">
            <div v-if="detailCategories" class="report-category">{{ detailCategories }}</div>
            <h1 id="news-detail-heading" tabindex="-1">
              <QuotedText
                :text="detail.item.title"
                :quote="detail.item.content?.includes(quote) ? '' : quote"
              />
            </h1>
            <div class="report-byline">
              <strong>{{ sourceName(detail.item.source) }}</strong>
              <span v-if="sourceUrl" class="report-origin">
                <span aria-hidden="true">/</span>
                <SourceLink :url="sourceUrl">来源原文</SourceLink>
              </span>
            </div>
            <div v-if="detailTimes" class="report-timestamps">
              <span>{{ detailTimes.published }}</span>
              <span :title="firstSeenName(detail.item.source)">{{ detailTimes.recorded }}</span>
              <ReportMetadata
                :detail="detail"
                :meta="meta"
                :categories="labels(detail.item)"
                @open="open"
              />
            </div>
          </header>
          <p class="news-copy">
            <QuotedText
              :text="detail.item.content || '来源未提供正文，仅保留标题。'"
              :quote="quote"
            />
          </p>
          <NewsAnalysis
            :key="detail.item.id"
            :news-id="detail.item.id"
            :article="detail.item"
            @ready="footerLoaded('analysis')"
            @cite="cite"
            @expired="emit('expired')"
          />
          <CalendarLinks
            :key="`links-${detail.item.id}-${detail.item.version}`"
            :news="detail.item"
            @ready="footerLoaded('links')"
            @expired="emit('expired')"
            @reload="loadDetail(selected)"
          />
        </article>
        <nav class="report-turn" aria-label="报道换篇">
          <VBtn
            variant="text"
            aria-keyshortcuts="K"
            title="上一篇（K）"
            :prepend-icon="mdiChevronLeft"
            :disabled="!canTurn || currentIndex <= 0 || busy"
            @click="turn(-1)"
            >上一篇</VBtn
          >
          <VBtn
            variant="text"
            aria-keyshortcuts="J"
            title="下一篇（J）"
            :append-icon="mdiChevronRight"
            :disabled="
              !canTurn || busy || (!feed?.next && currentIndex >= (feed?.items.length ?? 0) - 1)
            "
            @click="turn(1)"
            >下一篇</VBtn
          >
        </nav>
      </div>
    </template>
  </section>
</template>
