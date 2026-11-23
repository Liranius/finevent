<script setup lang="ts">
import {
  Button as VarButton,
  Cell as VarCell,
  Chip as VarChip,
  Ellipsis as VarEllipsis,
  Icon as VarIcon,
  List as VarList,
  Loading as VarLoading,
  PullRefresh as VarPullRefresh,
  Tab as VarTab,
  Tabs as VarTabs,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import {
  newsDayHeading,
  newsRowTimes,
  safeNewsURL,
  sourceName,
  topicNames,
  type NewsDetail,
  type NewsEntry,
  type NewsMeta,
  type NewsPage,
  type Topic,
} from '../news';
import { dateError, feedQuery, readSearch } from '../news-search';
import { returnToSearch, type ReaderPosition } from '../workspace-navigation';
import PilotArticlePager, { type ArticleSequence } from './PilotArticlePager.vue';
import PilotSearch from './PilotSearch.vue';
import { useReportPanels, restoreReportFocus } from './report-panels';
import ReportAnalysis from './ReportAnalysis.vue';
import ReportCalendarLinks from './ReportCalendarLinks.vue';
import ReportCollectionRecord from './ReportCollectionRecord.vue';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportSearchField from './ReportSearchField.vue';
import ReportSourceLink from './ReportSourceLink.vue';

const emit = defineEmits<{ expired: [] }>();
const router = useRouter();
const route = useRoute();
const { panel } = useReportPanels();
const articleBody = ref<HTMLElement>();
watch(panel, async (current, previous) => {
  if (current || !previous || route.name !== 'news-detail') return;
  await nextTick();
  if (articleBody.value) restoreReportFocus(articleBody.value);
});
const results = computed(() => route.name === 'news-results');
const listing = computed(() => route.name === 'news' || results.value);
const query = computed(() => readSearch(route.query));
const byPublication = computed(() => results.value && query.value.order === 'published');
const scrollport = ref<HTMLElement>();
const searchEntry = ref<HTMLElement>();
const searchTrigger = ref<HTMLButtonElement>();
const feedHeading = ref<HTMLElement>();
const searchCollapse = ref(0);
const compactSearch = computed(() => searchCollapse.value >= 0.5);
const articleHeading = ref<HTMLElement>();
const eventReturn = ref<{ id: string; top?: number; sections: string[] }>();
let footerReady = 0;
async function sectionReady() {
  const saved = eventReturn.value;
  if (++footerReady !== 2 || !saved) return;
  await nextTick();
  if (saved.sections.includes('analysis')) {
    // The AI section above the event row takes two frames to start its height transition.
    const nextFrame = () => new Promise<number>(requestAnimationFrame);
    await nextFrame();
    await nextFrame();
    await nextFrame();
    const transitions = articleBody.value
      ?.getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation instanceof CSSTransition && animation.transitionProperty === 'height',
      );
    await Promise.allSettled((transitions ?? []).map((animation) => animation.finished));
    await nextFrame();
  }
  if (eventReturn.value !== saved || document.activeElement !== document.body) return;
  const link = document.getElementById('linked-event-' + saved.id);
  const port = link?.closest('.reader-scroll');
  if (!link || !port) return;
  link.focus({ preventScroll: true });
  if (saved.top !== undefined) port.scrollTop += link.getBoundingClientRect().top - saved.top;
}
const sections = { all: '全部', important: '重要' } as const;
type Section = keyof typeof sections | 'results';
type Operation = 'refresh' | 'more';
interface Feed {
  items: NewsEntry[];
  cursor: string;
  pages: number;
  loading: Operation | '';
  failed: Operation | '';
  message: string;
}
function newFeed() {
  return reactive<Feed>({
    items: [],
    cursor: '',
    pages: 0,
    loading: '',
    failed: '',
    message: '',
  });
}
const feeds = reactive({ all: newFeed(), important: newFeed(), results: newFeed() });
let resultPath = '';
const section = ref<Section>('all');
const feed = computed(() => feeds[section.value]);
const groups = computed(() => {
  const days = new Map<string, { item: NewsEntry; clock: string }[]>();
  const now = Date.now();
  for (const item of feed.value.items) {
    const times = newsRowTimes(item, byPublication.value);
    const day = newsDayHeading(sortTime(item), now) || times.day;
    const row = { item, clock: times.clock };
    const group = days.get(day);
    if (group) group.push(row);
    else days.set(day, [row]);
  }
  return days;
});
const restoring = ref(false);
const article = ref<NewsDetail>();
const sourceURL = computed(() => safeNewsURL(article.value?.item.url ?? null));
const topics = ref<Pick<NewsMeta, 'categories' | 'industries'>>();
const loadingTopics = ref(false);
const articleTitle = computed(
  () =>
    article.value?.item.title ??
    feed.value.items.find((item) => item.id === Number(route.params.id))?.title ??
    '报道详情',
);
const detailError = ref('');
const retryText = computed(() => {
  const message = detailError.value;
  const index = message.lastIndexOf('重试');
  return index < 0
    ? { before: message.replace(/[。，！？]+$/u, '') + '，请', after: '。' }
    : { before: message.slice(0, index), after: message.slice(index + '重试'.length) };
});
const inFlight = new WeakMap<Feed, Promise<boolean>>();
let disposed = false;
let navigation = 0;
let interruptedRestore: { returning: boolean } | undefined;
let keyboardArticle: number | undefined;
function errorText(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '暂时无法读取报道。';
}
function sortTime(item: NewsEntry) {
  return byPublication.value ? item.published_at : item.first_seen;
}
async function loadTopics() {
  if (topics.value || loadingTopics.value) return;
  loadingTopics.value = true;
  try {
    topics.value = await api<NewsMeta>('news/meta');
  } catch (cause) {
    if (!disposed) errorText(cause);
  } finally {
    loadingTopics.value = false;
  }
}
function topicText(ids: string[], labels: Topic[] | undefined, separator?: string) {
  if (labels) return topicNames(ids, labels, separator);
  return loadingTopics.value ? '名称加载中…' : '名称暂不可用';
}
function categoryText(item: NewsEntry) {
  if (!item.classification) return '分类处理中';
  const ids = item.classification.categories;
  return ids?.length ? topicText(ids, topics.value?.categories) : '未分类';
}
function listParams(name: Section) {
  if (name === 'results') return feedQuery(query.value);
  return new URLSearchParams(name === 'important' ? { importance: '3' } : undefined);
}
async function fetchPage(name: Section, operation: Operation) {
  void loadTopics();
  const target = feeds[name];
  const more = operation === 'more';
  target.loading = operation;
  target.failed = '';
  try {
    const params = listParams(name);
    if (more) params.set('cursor', target.cursor);
    const page = await api<NewsPage>('news?' + params.toString());
    if (disposed) return false;
    const previous = more ? target.items : [];
    const seen = new Set(previous.map((item) => item.id));
    target.items = previous.concat(page.items.filter((item) => !seen.has(item.id)));
    target.cursor = page.next;
    target.pages = more ? target.pages + 1 : 1;
    return true;
  } catch (cause) {
    if (!disposed) {
      target.failed = operation;
      target.message = errorText(cause);
    }
    return false;
  } finally {
    target.loading = '';
    inFlight.delete(target);
  }
}
function load(operation: Operation) {
  const name = section.value;
  if (operation === 'more' && !feeds[name].cursor) return Promise.resolve(false);
  const target = feeds[name];
  const pending = inFlight.get(target);
  if (pending) return pending;
  const request = fetchPage(name, operation);
  inFlight.set(target, request);
  return request;
}
function rowId(id: number) {
  return 'report-' + id;
}
function positionKey(name: Section) {
  if (name === 'results') return 'resultPosition';
  // The all feed keeps the history key used by the first reader pilot.
  return name === 'all' ? 'readerPosition' : 'importantReaderPosition';
}
function remember(next: Section, selected?: HTMLElement, searchFocus = false) {
  const port = scrollport.value!;
  const top = feedHeading.value?.getBoundingClientRect().bottom ?? port.getBoundingClientRect().top;
  const anchor =
    selected ??
    Array.from(port.querySelectorAll<HTMLElement>('[data-report-id]')).find(
      (row) => row.getBoundingClientRect().bottom > top,
    );
  const state = { readerSection: next, searchFocus };
  if (!selected && (restoring.value || interruptedRestore || !feed.value.pages)) {
    router.options.history.replace(route.fullPath, state);
    return;
  }
  const anchorId = anchor ? Number(anchor.dataset.reportId) : undefined;
  const item = feed.value.items.find((row) => row.id === anchorId);
  router.options.history.replace(route.fullPath, {
    ...state,
    [positionKey(section.value)]: {
      lastSelected: anchorId,
      anchorTime: item && sortTime(item),
      rowTop: anchor?.getBoundingClientRect().top,
      pages: feed.value.pages,
      scrollTop: port.scrollTop,
    },
  });
}
function visibleSearchControl() {
  if (results.value) return document.getElementById('reader-edit-search');
  return compactSearch.value ? document.getElementById('reader-search-icon') : searchTrigger.value;
}
function syncSearchEntry() {
  const rect = searchEntry.value?.getBoundingClientRect();
  const port = scrollport.value;
  const top = port?.getBoundingClientRect().top ?? 0;
  if (port && feedHeading.value) {
    // Keep keyboard-scrolled reports below the visible toolbar.
    port.style.setProperty(
      '--feed-header-height',
      feedHeading.value.getBoundingClientRect().bottom - top + 'px',
    );
  }
  const previous = compactSearch.value;
  const focused = document.activeElement;
  searchCollapse.value = rect?.height
    ? Math.min(1, Math.max(0, (top - rect.top) / rect.height))
    : 0;
  if (
    previous !== compactSearch.value &&
    (searchEntry.value?.contains(focused) || focused?.id === 'reader-search-icon')
  ) {
    void nextTick(() => {
      if (document.activeElement === focused || document.activeElement === document.body)
        visibleSearchControl()?.focus({ preventScroll: true });
    });
  }
}
let editingResults: string | null = null;
function openSearch() {
  remember(section.value, undefined, true);
  if (results.value) {
    editingResults = route.fullPath;
    returnToSearch(router);
  } else void router.push({ name: 'news-search' });
}
function shortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey)
    return;
  if (
    event.key === '/' &&
    listing.value &&
    !(
      event.target instanceof Element &&
      event.target.closest('input,textarea,[contenteditable=true]')
    )
  ) {
    event.preventDefault();
    openSearch();
  }
}
function changeSection(next: string | number) {
  if ((next !== 'all' && next !== 'important') || section.value === next) return;
  remember(next);
  void showRoute();
}
function tabKey(event: KeyboardEvent, name: keyof typeof sections) {
  let next = name;
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      next = name === 'all' ? 'important' : 'all';
      break;
    case 'Home':
      next = 'all';
      break;
    case 'End':
      next = 'important';
      break;
    case 'Enter':
    case ' ':
      break;
    default:
      return;
  }
  event.preventDefault();
  changeSection(next);
  document.getElementById('reader-tab-' + next)?.focus({ preventScroll: true });
}
function retryList() {
  if (interruptedRestore) void showRoute(interruptedRestore.returning);
  else if (feed.value.failed) void load(feed.value.failed);
}
function needsSavedPage(saved?: ReaderPosition) {
  if (feed.value.pages < (saved?.pages ?? 1)) return true;
  // New reports can move an anchor past its old page on a fresh fetch.
  const tail = feed.value.items.at(-1);
  if (!tail || saved?.anchorTime === undefined || !saved.lastSelected) return false;
  if (feed.value.items.some((item) => item.id === saved.lastSelected)) return false;
  const delta = sortTime(tail) - saved.anchorTime || tail.id - saved.lastSelected;
  return results.value && query.value.order === 'discovered_asc' ? delta < 0 : delta > 0;
}
function retryDetail(event: Event) {
  if (event instanceof MouseEvent && event.detail === 0) keyboardArticle = Number(route.params.id);
  void showRoute();
}
function enter(event: MouseEvent, item: NewsEntry) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
    return;
  event.preventDefault();
  keyboardArticle = event.detail === 0 ? item.id : undefined;
  remember(section.value, event.currentTarget as HTMLElement);
  const articleSequence: ArticleSequence = {
    ids: feed.value.items.map((row) => row.id),
    cursor: feed.value.cursor,
    query: listParams(section.value).toString(),
  };
  void router.push({ name: 'news-detail', params: { id: item.id }, state: { articleSequence } });
}
async function showRoute(returning = false) {
  const current = ++navigation;
  interruptedRestore = undefined;
  if (route.name === 'news-search') return;
  if (!listing.value) {
    footerReady = 0;
    const state = router.options.history.state;
    eventReturn.value =
      state.linkedReport === Number(route.params.id) && typeof state.linkedEvent === 'string'
        ? {
            id: state.linkedEvent,
            top: typeof state.linkRowTop === 'number' ? state.linkRowTop : undefined,
            sections: Array.isArray(state.expanded)
              ? state.expanded.filter((v): v is string => typeof v === 'string')
              : [],
          }
        : undefined;
    if (eventReturn.value)
      router.options.history.replace(route.fullPath, {
        linkedReport: null,
        linkedEvent: null,
        expanded: null,
        linkRowTop: null,
      });
    restoring.value = false;
    article.value = undefined;
    detailError.value = '';
    if (keyboardArticle === Number(route.params.id)) {
      keyboardArticle = undefined;
      await nextTick();
      if (current !== navigation) return;
      articleHeading.value?.focus({ preventScroll: true });
    }
    try {
      const detail = await api<NewsDetail>('news/' + String(route.params.id));
      if (current !== navigation) return;
      const rules = detail.item.classification;
      if (rules?.categories?.length || rules?.industries?.length) void loadTopics();
      article.value = detail;
    } catch (cause) {
      if (current === navigation) detailError.value = errorText(cause);
    }
    return;
  }
  const state = router.options.history.state;
  section.value = results.value
    ? 'results'
    : state.readerSection === 'important'
      ? 'important'
      : 'all';
  if (results.value) {
    if (dateError(query.value)) {
      await router.replace({
        name: 'news-search',
        query: route.query,
        state: { editingResults: null },
      });
      return;
    }
    if (route.fullPath !== resultPath || state.freshResults) {
      feeds.results = newFeed();
      resultPath = route.fullPath;
      router.options.history.replace(resultPath, { freshResults: false });
    }
  }
  const saved = state[positionKey(section.value)] as ReaderPosition | undefined;
  restoring.value = true;
  let loaded = feed.value.pages > 0 || (await load('refresh'));
  while (current === navigation && loaded && feed.value.cursor && needsSavedPage(saved)) {
    loaded = await load('more');
  }
  await nextTick();
  if (current !== navigation) return;
  if (!loaded) {
    interruptedRestore = { returning };
    restoring.value = false;
    return;
  }
  const row = saved?.lastSelected ? document.getElementById(rowId(saved.lastSelected)) : null;
  if (scrollport.value) {
    scrollport.value.scrollTop = saved?.scrollTop ?? 0;
    if (row && saved?.rowTop !== undefined) {
      scrollport.value.scrollTop += row.getBoundingClientRect().top - saved.rowTop;
      // After new arrivals the row can be near the bottom of the loaded page.
      while (feed.value.cursor && row.getBoundingClientRect().top > saved.rowTop + 1) {
        const more = await load('more');
        await nextTick();
        if (current !== navigation) return;
        if (!more) {
          interruptedRestore = { returning };
          break;
        }
        scrollport.value.scrollTop += row.getBoundingClientRect().top - saved.rowTop;
      }
    } else if (saved?.lastSelected) scrollport.value.scrollTop = 0;
  }
  syncSearchEntry();
  await nextTick();
  if (current !== navigation) return;
  if (returning && document.activeElement === document.body) {
    const searchControl = visibleSearchControl();
    if (state.searchFocus) searchControl?.focus({ preventScroll: true });
    else if (saved?.lastSelected)
      (row ?? document.getElementById('reader-tab-' + section.value) ?? searchControl)?.focus({
        preventScroll: true,
      });
  }
  restoring.value = false;
}
// Leave edge-back and horizontal gestures to Android. Varlet handles the pull distance and feedback.
const pullBlocked = ref(false);
let directionChosen = false;
let startX = 0;
let startY = 0;
function startPull(event: TouchEvent) {
  const point = event.touches[0];
  directionChosen = false;
  pullBlocked.value =
    !point ||
    event.touches.length !== 1 ||
    point.clientX < 20 ||
    point.clientX > window.innerWidth - 20 ||
    (scrollport.value?.scrollTop ?? 0) > 0 ||
    (event.target instanceof Element && !!event.target.closest('button,input'));
  if (point) {
    startX = point.clientX;
    startY = point.clientY;
  }
}
function movePull(event: TouchEvent) {
  const point = event.touches[0];
  if (!point || directionChosen || pullBlocked.value) return;
  const dx = Math.abs(point.clientX - startX);
  const dy = point.clientY - startY;
  if (Math.max(dx, Math.abs(dy)) < 10) {
    event.stopPropagation();
    return;
  }
  directionChosen = true;
  pullBlocked.value = event.touches.length !== 1 || dx > dy;
  if (pullBlocked.value) event.stopPropagation();
}
function refresh() {
  if (!pullBlocked.value && !restoring.value) void load('refresh');
}
watch(
  () => (route.name === 'news-detail' ? route.path : route.fullPath),
  (_current, previous) => {
    if (route.name === 'news-search') {
      // Only “修改搜索” offers to discard edits and reopen the previous results.
      router.options.history.replace(route.fullPath, {
        editingResults,
        returningToSearch: !editingResults && router.resolve(previous).name === 'news-results',
      });
    }
    editingResults = null;
    void showRoute(true);
  },
);
function rememberOnExit() {
  if (listing.value) remember(section.value);
}
onMounted(() => {
  window.addEventListener('resize', syncSearchEntry);
  window.addEventListener('pagehide', rememberOnExit);
  window.addEventListener('keydown', shortcut);
  const entry = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  void showRoute(entry?.type === 'back_forward');
});
onUnmounted(() => {
  window.removeEventListener('resize', syncSearchEntry);
  window.removeEventListener('pagehide', rememberOnExit);
  window.removeEventListener('keydown', shortcut);
  navigation++;
  disposed = true;
});
</script>

<template>
  <PilotSearch
    v-if="route.name === 'news-search'"
    :key="route.fullPath"
    @expired="emit('expired')"
  />
  <main
    v-show="listing"
    ref="scrollport"
    class="reader-list reader-scroll"
    :class="{ 'feed-home': route.name === 'news' }"
    :aria-label="results ? '搜索结果' : '报道列表'"
    @scroll.passive="syncSearchEntry"
  >
    <div class="feed-toolbar">
      <div
        v-if="route.name === 'news'"
        ref="searchEntry"
        class="feed-search-entry"
        :inert="compactSearch"
        :aria-hidden="compactSearch"
      >
        <ReportSearchField model-value="" inert aria-hidden="true" />
        <button
          ref="searchTrigger"
          type="button"
          class="feed-search-trigger"
          aria-label="搜索报道标题或正文"
          @click="openSearch"
        ></button>
      </div>
      <div ref="feedHeading" class="feed-heading">
        <VarTabs
          v-if="route.name === 'news'"
          role="tablist"
          aria-label="报道栏目"
          :active="section"
          @update:active="changeSection"
        >
          <VarTab
            v-for="(label, name) in sections"
            :id="'reader-tab-' + name"
            :key="name"
            :name="name"
            role="tab"
            :aria-selected="section === name"
            aria-controls="reader-feed-panel"
            :tabindex="section === name ? 0 : -1"
            @keydown="tabKey($event, name)"
            >{{ label }}</VarTab
          >
        </VarTabs>
        <strong v-else-if="results" class="result-query">{{ query.q || '全部匹配报道' }}</strong>
        <VarButton v-if="results" id="reader-edit-search" text @click="openSearch">
          <VarIcon name="magnify" aria-hidden="true" />修改搜索
        </VarButton>
        <VarButton
          v-else
          id="reader-search-icon"
          class="feed-search-icon"
          text
          round
          aria-label="搜索报道"
          :inert="!compactSearch"
          :aria-hidden="!compactSearch"
          :style="{ '--search-collapse': searchCollapse }"
          @click="openSearch"
          ><VarIcon name="magnify" />
        </VarButton>
        <VarButton
          class="feed-refresh"
          text
          round
          aria-label="刷新报道"
          :disabled="!!feed.loading || restoring"
          @click="load('refresh')"
          ><VarIcon name="refresh"
        /></VarButton>
      </div>
    </div>
    <div
      id="reader-feed-panel"
      :role="route.name === 'news' ? 'tabpanel' : undefined"
      :aria-labelledby="route.name === 'news' ? 'reader-tab-' + section : undefined"
      class="reading-column"
      @touchstart.capture.passive="startPull"
      @touchmove.capture.passive="movePull"
    >
      <VarPullRefresh
        :model-value="feed.loading === 'refresh' && feed.pages > 0"
        :disabled="!!feed.loading || pullBlocked || restoring"
        @refresh="refresh"
      >
        <VarList
          :loading="!!feed.loading"
          :finished="!feed.cursor || !listing || restoring"
          :finished-text="
            feed.items.length ? '已读到列表末尾' : results ? '没有匹配的报道' : '暂无报道'
          "
          :error="!!feed.failed"
          :immediate-check="false"
          :offset="80"
          @load="load('more')"
        >
          <section v-for="[day, rows] in groups" :key="day">
            <h2 class="feed-day">{{ day }}</h2>
            <a
              v-for="{ item, clock } in rows"
              :id="rowId(item.id)"
              :key="item.id"
              :data-report-id="item.id"
              class="report-link"
              :href="router.resolve({ name: 'news-detail', params: { id: item.id } }).href"
              @click="enter($event, item)"
            >
              <VarCell border ripple>
                <VarChip
                  v-if="item.classification?.importance === 3"
                  class="report-importance"
                  type="primary"
                  size="small"
                  title="规则判定为重要"
                  >重要</VarChip
                >
                <strong>{{ item.display_title || item.title }}</strong>
                <VarEllipsis
                  v-if="item.excerpt"
                  class="report-excerpt"
                  :line-clamp="2"
                  :tooltip="false"
                  >{{ item.excerpt }}</VarEllipsis
                >
                <template #description>
                  <div class="report-metadata">
                    <div>{{ sourceName(item.source) }} · {{ clock }}</div>
                    <div>
                      {{ categoryText(item) }}
                      <span
                        v-if="item.classification?.industries?.length"
                        class="report-industries"
                      >
                        提及：{{
                          topicText(
                            item.classification.industries.slice(0, 2),
                            topics?.industries,
                            '、',
                          )
                        }}
                      </span>
                    </div>
                  </div>
                </template>
              </VarCell>
            </a>
          </section>
          <template #error
            ><div role="alert">
              {{ feed.message }}
              <VarButton text @click.stop="retryList">重试</VarButton>
            </div></template
          >
          <template
            v-if="feed.failed || feed.loading || !listing || restoring"
            #finished
          ></template>
        </VarList>
      </VarPullRefresh>
    </div>
  </main>
  <main v-if="route.name === 'news-detail'" :key="route.path" class="reader-detail">
    <div class="reader-scroll">
      <article ref="articleBody" class="report-page">
        <header class="report-heading">
          <div
            v-if="article?.item.classification?.categories?.length && topics"
            class="report-category"
          >
            {{ topicNames(article.item.classification.categories, topics.categories) }}
          </div>
          <h1 ref="articleHeading" tabindex="-1">{{ articleTitle }}</h1>
          <template v-if="article">
            <div class="report-source">
              <strong>{{ sourceName(article.item.source) }}</strong>
              <span class="report-origin">
                <span aria-hidden="true">/</span>
                <ReportSourceLink v-if="sourceURL" :href="sourceURL">来源原文</ReportSourceLink>
                <span v-else class="report-origin-note">{{
                  article.item.url?.trim() ? '原文链接不可用' : '未提供原文链接'
                }}</span>
              </span>
            </div>
            <ReportCollectionRecord
              :detail="article"
              :topics="topics"
              @keyboard-open="keyboardArticle = $event"
            />
          </template>
        </header>
        <p v-if="article" class="story-text report-copy">
          {{ article.item.content || '来源未提供正文，仅保留标题。' }}
        </p>
        <div v-else-if="detailError" role="alert">
          {{ retryText.before }}<ReportInlineAction @activate="retryDetail">重试</ReportInlineAction
          >{{ retryText.after }}
        </div>
        <VarLoading v-else class="reader-status" aria-label="读取报道" />
        <div v-if="article" class="report-followup">
          <ReportAnalysis
            :article="article.item"
            :open-sections="eventReturn?.sections"
            @ready="sectionReady"
            @expired="emit('expired')"
          />
          <ReportCalendarLinks
            :article="article.item"
            @ready="sectionReady"
            @expired="emit('expired')"
          />
        </div>
      </article>
    </div>
    <PilotArticlePager
      :ready="!panel && (!!article || !!detailError)"
      @keyboard-turn="keyboardArticle = $event"
      @expired="emit('expired')"
    />
  </main>
</template>
