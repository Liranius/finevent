<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Chip as VarChip,
  Divider as VarDivider,
  Ellipsis as VarEllipsis,
  Icon as VarIcon,
  List as VarList,
  Loading as VarLoading,
  PullRefresh as VarPullRefresh,
  Sticky as VarSticky,
  Tab as VarTab,
  TabItem as VarTabItem,
  Tabs as VarTabs,
  TabsItems as VarTabsItems,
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
} from '../news';
import { dateError, feedQuery, readSearch } from '../news-search';
import { returnToSearch, type ArticleSequence, type ReaderPosition } from '../workspace-navigation';
import PilotArticlePager from './PilotArticlePager.vue';
import PilotSearch from './PilotSearch.vue';
import { useReportPanels, restoreReportFocus } from './report-panels';
import ReportAnalysis from './ReportAnalysis.vue';
import ReportCalendarLinks from './ReportCalendarLinks.vue';
import ReportCollectionRecord from './ReportCollectionRecord.vue';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportSearchEntry from './ReportSearchEntry.vue';
import ReportSearchFab from './ReportSearchFab.vue';
import ReportSourceLink from './ReportSourceLink.vue';
import ReportUpdateNotice from './ReportUpdateNotice.vue';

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
const searchLabel = computed(() =>
  results.value
    ? query.value.q
      ? '修改搜索，当前关键词：' + query.value.q
      : '修改搜索条件'
    : '搜索报道标题或正文',
);
const byPublication = computed(() => results.value && query.value.order === 'published');
const scrollport = ref<HTMLElement>();
const searchEntry = ref<HTMLElement>();
const feedHeading = ref<HTMLElement>();
const compactSearch = ref(false);
const viewport = matchMedia('(width >= 850px)');
const desktop = ref(viewport.matches);
function resizeLayout() {
  desktop.value = viewport.matches;
  void nextTick(syncSearchEntry);
}
const stickyOffset = ref(0);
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
  watermark?: number;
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
const mobileSections = computed(() => route.name === 'news' && !desktop.value);
const lastRead = ref<number>();
// The list's history entry owns the scroll anchor. Only a successfully loaded
// article can advance its reading marker, including across a detail reload.
let readReceipt = '';
const receiptKey = 'finevent.reader.last-read';
try {
  readReceipt = sessionStorage.getItem(receiptKey) ?? '';
} catch {
  // The in-memory receipt still works when browser storage is unavailable.
}
function groupReports(items: NewsEntry[]) {
  const days = new Map<string, { item: NewsEntry; times: ReturnType<typeof newsRowTimes> }[]>();
  const now = Date.now();
  for (const item of items) {
    const times = newsRowTimes(item, byPublication.value);
    const day = newsDayHeading(sortTime(item), now) || times.day;
    const row = { item, times };
    const group = days.get(day);
    if (group) group.push(row);
    else days.set(day, [row]);
  }
  return days;
}
const panes = computed(() => {
  const names: Section[] = mobileSections.value ? ['all', 'important'] : [section.value];
  return names.map((name) => ({
    name,
    feed: feeds[name],
    groups: groupReports(feeds[name].items),
  }));
});
const restoring = ref(false);
const article = ref<NewsDetail>();
const sourceURL = computed(() => safeNewsURL(article.value?.item.url ?? null));
const topics = ref<Pick<NewsMeta, 'categories' | 'industries'>>();
const loadingTopics = ref(false);
const topicsFailed = ref(false);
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
  topicsFailed.value = false;
  try {
    topics.value = await api<NewsMeta>('news/meta');
  } catch (cause) {
    if (!disposed) {
      topicsFailed.value = true;
      errorText(cause);
    }
  } finally {
    loadingTopics.value = false;
  }
}
function categoryText(item: NewsEntry) {
  if (!item.classification) return '分类处理中';
  const ids = item.classification.categories;
  return ids?.length ? topics.value && topicNames(ids, topics.value.categories) : '未分类';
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
    if (!more) target.watermark = page.watermark;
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
function load(operation: Operation, name = section.value) {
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
function remember(next: Section, selected?: HTMLElement, searchFocus = false, readVisit?: string) {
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
  const key = positionKey(section.value);
  const previous = router.options.history.state[key] as ReaderPosition | undefined;
  router.options.history.replace(route.fullPath, {
    ...state,
    [key]: {
      lastSelected: anchorId,
      lastRead: lastRead.value,
      readVisit: readVisit ?? previous?.readVisit,
      anchorTime: item && sortTime(item),
      rowTop: anchor?.getBoundingClientRect().top,
      pages: feed.value.pages,
      scrollTop: port.scrollTop,
    },
  });
}
function visibleSearchControl() {
  if (desktop.value)
    return document.querySelector<HTMLButtonElement>('#reader-desktop-search .feed-search-trigger');
  return !results.value && compactSearch.value
    ? document.getElementById('reader-search-icon')
    : scrollport.value?.querySelector<HTMLButtonElement>('.feed-search-trigger');
}
function syncSearchEntry() {
  const rect = searchEntry.value?.getBoundingClientRect();
  stickyOffset.value = rect && !desktop.value ? -rect.height : 0;
  const port = scrollport.value;
  const top = port?.getBoundingClientRect().top ?? 0;
  if (port) {
    // Keep keyboard-scrolled reports below the visible toolbar.
    port.style.setProperty(
      '--feed-header-height',
      (feedHeading.value ? feedHeading.value.getBoundingClientRect().bottom - top : 0) + 'px',
    );
  }
  const previous = compactSearch.value;
  const focused = document.activeElement;
  compactSearch.value = !!rect?.height && rect.bottom <= top + 1;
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
let returningViaSearchField = false;
function openSearch() {
  if (returningViaSearchField) return;
  remember(section.value, undefined, true);
  if (results.value) {
    returningViaSearchField = true;
    returnToSearch(router);
  } else void router.push({ name: 'news-search' });
}
function changeSection(next: string | number) {
  if (route.name !== 'news' || (next !== 'all' && next !== 'important') || section.value === next)
    return;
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
  const readVisit = crypto.getRandomValues(new Uint32Array(3)).join('-');
  remember(section.value, event.currentTarget as HTMLElement, false, readVisit);
  const articleSequence: ArticleSequence = {
    readVisit,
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
    await loadArticle();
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
  lastRead.value = saved?.lastRead;
  if (saved?.readVisit && readReceipt.startsWith(saved.readVisit + ':')) {
    lastRead.value = Number(readReceipt.slice(saved.readVisit.length + 1));
    router.options.history.replace(route.fullPath, {
      [positionKey(section.value)]: { ...saved, lastRead: lastRead.value },
    });
  }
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
  // TabsItems measures its panes after mount. A zero-height pane would clamp a
  // restored scroll offset to the top when returning from search or detail.
  const pane = row?.closest<HTMLElement>('[role="tabpanel"]');
  while (mobileSections.value && pane?.isConnected && (!pane.offsetWidth || !pane.offsetHeight)) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (current !== navigation) return;
  }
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
async function loadArticle() {
  const current = navigation;
  const sequence = router.options.history.state.articleSequence as ArticleSequence | undefined;
  try {
    const detail = await api<NewsDetail>('news/' + String(route.params.id));
    if (disposed || current !== navigation) return false;
    const rules = detail.item.classification;
    if (rules?.categories?.length || rules?.industries?.length) void loadTopics();
    article.value = detail;
    detailError.value = '';
    if (sequence?.readVisit) {
      readReceipt = sequence.readVisit + ':' + detail.item.id;
      try {
        sessionStorage.setItem(receiptKey, readReceipt);
      } catch {
        // Keep the in-memory receipt for the return trip.
      }
    }
    return true;
  } catch (cause) {
    if (!disposed && current === navigation) detailError.value = errorText(cause);
    return false;
  }
}
// Both panes share the sticky header's scroller. While dragging, show the other
// column at its saved reading position until changeSection restores that position.
const previewOffset = ref(0);
const pullBlocked = ref(false);
const pulling = ref(false);
let directionChosen = false;
let startX = 0;
let startY = 0;
let tabTouch: Touch | undefined;
function startTabSwipe(event: TouchEvent) {
  const point = event.touches[0];
  tabTouch =
    mobileSections.value &&
    event.touches.length === 1 &&
    point &&
    point.clientX >= 20 &&
    point.clientX <= window.innerWidth - 20
      ? point
      : undefined;
}
function finishTabSwipe(event: TouchEvent) {
  const start = tabTouch;
  tabTouch = undefined;
  const end = event.changedTouches[0];
  if (!start || !end || end.identifier !== start.identifier) return;
  const dx = end.clientX - start.clientX;
  if (Math.abs(dx) < 48 || Math.abs(dx) < 1.5 * Math.abs(end.clientY - start.clientY)) return;
  if (event.cancelable) event.preventDefault();
  changeSection(dx < 0 ? 'important' : 'all');
}
function startPull(event: TouchEvent) {
  const point = event.touches[0];
  directionChosen = false;
  const ignoreGesture =
    !point ||
    event.touches.length !== 1 ||
    point.clientX < 20 ||
    point.clientX > window.innerWidth - 20 ||
    (event.target instanceof Element && !!event.target.closest('button,input'));
  pullBlocked.value = ignoreGesture || (scrollport.value?.scrollTop ?? 0) > 0;
  if (ignoreGesture && mobileSections.value) {
    directionChosen = true;
    event.stopPropagation();
    return;
  }
  if (point) {
    startX = point.clientX;
    startY = point.clientY;
  }
}
function movePull(event: TouchEvent) {
  const point = event.touches[0];
  if (desktop.value || !point || directionChosen) return;
  const dx = Math.abs(point.clientX - startX);
  const dy = point.clientY - startY;
  if (Math.max(dx, Math.abs(dy)) < 10) {
    event.stopPropagation();
    return;
  }
  directionChosen = true;
  if (event.touches.length !== 1 || dx > dy) {
    pullBlocked.value = true;
    if (mobileSections.value && event.touches.length === 1 && dx > Math.abs(dy)) {
      const next = point.clientX < startX ? 'important' : 'all';
      if (next !== section.value) {
        const saved = router.options.history.state[positionKey(next)] as ReaderPosition | undefined;
        previewOffset.value = (scrollport.value?.scrollTop ?? 0) - (saved?.scrollTop ?? 0);
        if (!feeds[next].pages && !feeds[next].failed) void load('refresh', next);
      }
    }
    // Let the reactive disabled prop reach PullRefresh before the next move.
    event.stopPropagation();
  }
}
async function refresh() {
  try {
    if (!desktop.value && !pullBlocked.value && !restoring.value) await load('refresh');
  } finally {
    pulling.value = false;
  }
}
watch(
  () => (route.name === 'news-detail' ? route.path : route.fullPath),
  (_current, previous) => {
    if (route.name === 'news-search') {
      // Tapping the field requests input focus. System Back just restores the form.
      router.options.history.replace(route.fullPath, {
        returningToSearch:
          !returningViaSearchField && router.resolve(previous).name === 'news-results',
      });
    }
    returningViaSearchField = false;
    void showRoute(true);
  },
);
function rememberOnExit() {
  if (listing.value) remember(section.value);
}
onMounted(() => {
  viewport.addEventListener('change', resizeLayout);
  window.addEventListener('resize', syncSearchEntry);
  window.addEventListener('pagehide', rememberOnExit);
  const entry = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  void showRoute(entry?.type === 'back_forward');
});
onUnmounted(() => {
  viewport.removeEventListener('change', resizeLayout);
  window.removeEventListener('resize', syncSearchEntry);
  window.removeEventListener('pagehide', rememberOnExit);
  navigation++;
  disposed = true;
});
</script>

<template>
  <PilotSearch
    v-if="route.name === 'news-search'"
    :key="route.fullPath"
    :desktop="desktop"
    @expired="emit('expired')"
  />
  <main
    v-show="listing"
    ref="scrollport"
    class="reader-list reader-scroll"
    :aria-label="results ? '搜索结果' : '报道列表'"
    @scroll.passive="syncSearchEntry"
  >
    <Teleport v-if="desktop && listing" to="#reader-desktop-search">
      <ReportSearchEntry
        desktop
        :keyword="results ? query.q : ''"
        :label="searchLabel"
        @open="openSearch"
      />
    </Teleport>
    <VarSticky
      v-if="!desktop || !results"
      class="feed-toolbar"
      css-mode
      :z-index="1"
      :offset-top="stickyOffset"
    >
      <div
        v-if="route.name === 'news' && !desktop"
        ref="searchEntry"
        class="feed-search-entry"
        :inert="compactSearch"
        :aria-hidden="compactSearch"
      >
        <ReportSearchEntry label="搜索报道标题或正文" @open="openSearch" />
      </div>
      <div ref="feedHeading" class="feed-heading" :class="{ 'result-heading': results }">
        <VarTabs
          v-if="route.name === 'news'"
          role="tablist"
          aria-label="报道栏目"
          :active="section"
          @touchstart.passive="startTabSwipe"
          @touchend="finishTabSwipe"
          @touchcancel="tabTouch = undefined"
          @update:active="changeSection"
        >
          <VarTab
            v-for="(label, name) in sections"
            :id="'reader-tab-' + name"
            :key="name"
            :name="name"
            role="tab"
            :aria-selected="section === name"
            :aria-controls="mobileSections ? 'reader-pane-' + name : 'reader-feed-panel'"
            :tabindex="section === name ? 0 : -1"
            @keydown="tabKey($event, name)"
            >{{ label }}</VarTab
          >
        </VarTabs>
        <ReportSearchEntry
          v-if="results"
          :keyword="query.q"
          :label="searchLabel"
          @open="openSearch"
        />
      </div>
    </VarSticky>
    <ReportSearchFab v-if="mobileSections" :visible="compactSearch" @open="openSearch" />
    <div
      id="reader-feed-panel"
      :role="route.name === 'news' && !mobileSections ? 'tabpanel' : undefined"
      :aria-labelledby="
        route.name === 'news' && !mobileSections ? 'reader-tab-' + section : undefined
      "
      class="reading-column"
      @touchstart.capture.passive="startPull"
      @touchmove.capture.passive="movePull"
    >
      <component
        :is="mobileSections ? VarTabsItems : 'div'"
        v-bind="mobileSections ? { active: section } : {}"
        :class="{ 'report-feed-panes': mobileSections }"
        @update:active="changeSection"
      >
        <component
          :is="mobileSections ? VarTabItem : 'div'"
          v-for="pane in panes"
          :key="pane.name"
          v-bind="
            mobileSections
              ? {
                  name: pane.name,
                  id: 'reader-pane-' + pane.name,
                  role: 'tabpanel',
                  'aria-labelledby': 'reader-tab-' + pane.name,
                }
              : {}
          "
          :inert="section !== pane.name"
        >
          <div
            :style="
              section !== pane.name
                ? { position: 'relative', top: previewOffset + 'px' }
                : undefined
            "
          >
            <ReportUpdateNotice
              v-if="listing && section === pane.name && feed.pages"
              :key="section + route.fullPath"
              :watermark="feed.watermark"
              :busy="!!feed.loading || restoring"
              :refresh="() => load('refresh')"
              @expired="emit('expired')"
            />
            <p v-if="topicsFailed && section === pane.name" role="alert">
              暂时无法读取分类名称。<ReportInlineAction @activate="loadTopics"
                >重试</ReportInlineAction
              >
            </p>
            <VarPullRefresh
              :model-value="section === pane.name && pulling"
              :disabled="
                section !== pane.name || desktop || !!feed.loading || pullBlocked || restoring
              "
              @update:model-value="section === pane.name && (pulling = $event)"
              @refresh="refresh"
            >
              <VarList
                :loading="!!pane.feed.loading"
                :finished="section !== pane.name || !pane.feed.cursor || !listing || restoring"
                :finished-text="
                  pane.feed.items.length
                    ? '已读到列表末尾'
                    : results
                      ? '没有匹配的报道'
                      : '暂无报道'
                "
                :error="!!pane.feed.failed"
                :immediate-check="false"
                :offset="80"
                @load="section === pane.name && load('more')"
              >
                <section v-for="[day, rows] in pane.groups" :key="day">
                  <h2 class="feed-day">{{ day }}</h2>
                  <VarCard class="feed-day-card">
                    <template #extra>
                      <div class="feed-day-card-content">
                        <a
                          v-for="({ item, times }, index) in rows"
                          :id="section === pane.name ? rowId(item.id) : undefined"
                          :key="item.id"
                          :data-report-id="section === pane.name ? item.id : undefined"
                          class="report-link"
                          :class="{
                            'report-just-read': section === pane.name && item.id === lastRead,
                          }"
                          :href="
                            router.resolve({ name: 'news-detail', params: { id: item.id } }).href
                          "
                          @click="enter($event, item)"
                        >
                          <VarCell ripple>
                            <h3>
                              <VarChip
                                v-if="item.classification?.importance === 3"
                                class="report-importance"
                                type="primary"
                                size="small"
                                title="规则判定为重要"
                                >重要</VarChip
                              >
                              {{ item.display_title || item.title }}
                            </h3>
                            <div class="report-metadata">
                              <div>
                                {{ categoryText(item) }}
                                <span
                                  v-if="topics && item.classification?.industries?.length"
                                  class="report-industries"
                                >
                                  行业 -
                                  {{
                                    topicNames(
                                      item.classification.industries.slice(0, 2),
                                      topics.industries,
                                      '、',
                                    )
                                  }}
                                </span>
                              </div>
                              <div>
                                {{ sourceName(item.source) }}
                                <span v-if="desktop || times.earlierPublication">
                                  {{ desktop ? times.secondary : times.earlierPublication }}
                                </span>
                                {{
                                  sortTime(item)
                                    ? times.clock + (byPublication ? ' 发布' : ' 收录')
                                    : times.day
                                }}
                                <span
                                  v-if="section === pane.name && item.id === lastRead"
                                  class="report-read-marker"
                                  >刚读到这里</span
                                >
                              </div>
                            </div>
                            <VarEllipsis
                              v-if="item.excerpt"
                              class="report-excerpt"
                              :line-clamp="3"
                              :tooltip="false"
                              >{{ item.excerpt }}</VarEllipsis
                            >
                          </VarCell>
                          <VarDivider
                            v-if="index < rows.length - 1"
                            hairline
                            class="report-link-divider"
                          />
                        </a>
                      </div>
                    </template>
                  </VarCard>
                </section>
                <template #error
                  ><div role="alert">
                    {{ pane.feed.message }}
                    <VarButton text @click.stop="retryList">重试</VarButton>
                  </div></template
                >
                <template
                  v-if="
                    section !== pane.name ||
                    pane.feed.failed ||
                    pane.feed.loading ||
                    !listing ||
                    restoring
                  "
                  #finished
                ></template>
              </VarList>
            </VarPullRefresh>
          </div>
        </component>
      </component>
    </div>
    <VarButton
      class="feed-refresh"
      round
      aria-label="刷新报道"
      title="刷新报道"
      :loading="feed.loading === 'refresh' && feed.pages > 0"
      :disabled="!!feed.loading || restoring"
      @click="load('refresh')"
      ><VarIcon name="refresh" aria-hidden="true"
    /></VarButton>
  </main>
  <main v-if="route.name === 'news-detail'" :key="route.path" class="reader-detail">
    <div class="reader-scroll">
      <article ref="articleBody" class="report-page">
        <ReportUpdateNotice
          :busy="!article || !!panel"
          :refresh="loadArticle"
          @expired="emit('expired')"
        />
        <p v-if="topicsFailed" role="alert">
          暂时无法读取分类名称。<ReportInlineAction @activate="loadTopics">重试</ReportInlineAction>
        </p>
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
              :topics-failed="topicsFailed"
              @retry-topics="loadTopics"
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
        <div v-if="article" :key="article.item.version" class="report-followup">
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
      :desktop="desktop"
      :ready="!panel && (!!article || !!detailError)"
      @keyboard-turn="keyboardArticle = $event"
      @expired="emit('expired')"
    />
  </main>
</template>
