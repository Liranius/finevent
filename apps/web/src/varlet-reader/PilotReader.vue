<script setup lang="ts">
import {
  Button as VarButton,
  ButtonGroup as VarButtonGroup,
  Cell as VarCell,
  Ellipsis as VarEllipsis,
  Icon as VarIcon,
  List as VarList,
  Loading as VarLoading,
  PullRefresh as VarPullRefresh,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import {
  newsDayHeading,
  newsDetailTimes,
  newsRowTimes,
  safeNewsURL,
  sourceName,
  type NewsDetail,
  type NewsEntry,
  type NewsPage,
} from '../news';
import type { ReaderPosition } from '../workspace-navigation';

const emit = defineEmits<{ expired: [] }>();
const router = useRouter();
const route = useRoute();
const listing = computed(() => route.name === 'news');
const scrollport = ref<HTMLElement>();
const sectionControls = ref<HTMLElement>();
const articleHeading = ref<HTMLElement>();
const sections = { all: '全部', important: '重要' } as const;
type Section = keyof typeof sections;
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
const feeds = { all: newFeed(), important: newFeed() };
const section = ref<Section>('all');
const feed = computed(() => feeds[section.value]);
const groups = computed(() => {
  const days = new Map<string, { item: NewsEntry; clock: string }[]>();
  const now = Date.now();
  for (const item of feed.value.items) {
    const times = newsRowTimes(item, false);
    const day = newsDayHeading(item.first_seen, now) || times.day;
    const row = { item, clock: times.clock };
    const group = days.get(day);
    if (group) group.push(row);
    else days.set(day, [row]);
  }
  return days;
});
const restoring = ref(false);
const article = ref<NewsDetail>();
const articleTitle = computed(
  () =>
    article.value?.item.title ??
    feed.value.items.find((item) => item.id === Number(route.params.id))?.title ??
    '报道详情',
);
const detailError = ref('');
const inFlight: Partial<Record<Section, Promise<boolean>>> = {};
let disposed = false;
let navigation = 0;
let interruptedRestore: { returning: boolean } | undefined;
let keyboardArticle: number | undefined;
function errorText(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '暂时无法读取报道。';
}
async function fetchPage(name: Section, operation: Operation) {
  const target = feeds[name];
  const more = operation === 'more';
  target.loading = operation;
  target.failed = '';
  try {
    const query = new URLSearchParams();
    if (name === 'important') query.set('importance', '3');
    if (more) query.set('cursor', target.cursor);
    const page = await api<NewsPage>('news?' + query.toString());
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
    delete inFlight[name];
  }
}
function load(operation: Operation) {
  const name = section.value;
  if (operation === 'more' && !feeds[name].cursor) return Promise.resolve(false);
  return (inFlight[name] ??= fetchPage(name, operation));
}
function rowId(id: number) {
  return 'report-' + id;
}
function positionKey(name: Section) {
  // The all feed keeps the history key used by the first reader pilot.
  return name === 'all' ? 'readerPosition' : 'importantReaderPosition';
}
function remember(next: Section, selected?: HTMLElement) {
  const port = scrollport.value!;
  const top = port.getBoundingClientRect().top;
  const anchor =
    selected ??
    Array.from(port.querySelectorAll<HTMLElement>('[data-report-id]')).find(
      (row) => row.getBoundingClientRect().bottom > top,
    );
  const state = { readerSection: next };
  if (!selected && (restoring.value || interruptedRestore || !feed.value.pages)) {
    router.options.history.replace(route.fullPath, state);
    return;
  }
  const anchorId = anchor ? Number(anchor.dataset.reportId) : undefined;
  router.options.history.replace(route.fullPath, {
    ...state,
    [positionKey(section.value)]: {
      lastSelected: anchorId,
      anchorTime: feed.value.items.find((item) => item.id === anchorId)?.first_seen,
      rowTop: anchor?.getBoundingClientRect().top,
      pages: feed.value.pages,
      scrollTop: port.scrollTop,
    },
  });
}
function changeSection(next: Section) {
  if (section.value === next) return;
  remember(next);
  void showRoute();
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
  return (
    tail.first_seen > saved.anchorTime ||
    (tail.first_seen === saved.anchorTime && tail.id > saved.lastSelected)
  );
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
  void router.push({ name: 'news-detail', params: { id: item.id } });
}
async function showRoute(returning = false) {
  const current = ++navigation;
  interruptedRestore = undefined;
  if (!listing.value) {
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
      article.value = detail;
    } catch (cause) {
      if (current === navigation) detailError.value = errorText(cause);
    }
    return;
  }
  const state = router.options.history.state;
  section.value = state.readerSection === 'important' ? 'important' : 'all';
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
  if (returning && saved?.lastSelected && document.activeElement === document.body) {
    (row ?? sectionControls.value)?.focus({ preventScroll: true });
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
  () => route.fullPath,
  () => showRoute(true),
);
function rememberOnExit() {
  if (listing.value) remember(section.value);
}
onMounted(() => {
  window.addEventListener('pagehide', rememberOnExit);
  const entry = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  void showRoute(entry?.type === 'back_forward');
});
onUnmounted(() => {
  window.removeEventListener('pagehide', rememberOnExit);
  navigation++;
  disposed = true;
});
</script>

<template>
  <main v-show="listing" class="reader-list" aria-label="报道列表">
    <div class="feed-heading">
      <div ref="sectionControls" role="group" aria-label="报道栏目" tabindex="-1">
        <VarButtonGroup>
          <VarButton
            v-for="(label, name) in sections"
            :key="name"
            :type="section === name ? 'primary' : 'default'"
            :aria-pressed="section === name"
            @click="changeSection(name)"
            >{{ label }}</VarButton
          >
        </VarButtonGroup>
      </div>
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
    <div
      ref="scrollport"
      class="reader-scroll"
      @touchstart.capture.passive="startPull"
      @touchmove.capture.passive="movePull"
    >
      <div class="reading-column">
        <VarPullRefresh
          :model-value="feed.loading === 'refresh' && feed.pages > 0"
          :disabled="!!feed.loading || pullBlocked || restoring"
          @refresh="refresh"
        >
          <VarList
            :loading="!!feed.loading"
            :finished="!feed.cursor || !listing || restoring"
            :finished-text="feed.items.length ? '已读到列表末尾' : '暂无报道'"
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
                <VarCell border ripple :description="sourceName(item.source) + ' · ' + clock">
                  <strong>{{ item.display_title || item.title }}</strong>
                  <VarEllipsis
                    v-if="item.excerpt"
                    class="report-excerpt"
                    :line-clamp="2"
                    :tooltip="false"
                    >{{ item.excerpt }}</VarEllipsis
                  >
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
    </div>
  </main>
  <main v-if="!listing" :key="route.fullPath" class="reader-scroll">
    <article class="reading-column report-body">
      <h1 ref="articleHeading" tabindex="-1">{{ articleTitle }}</h1>
      <template v-if="article">
        <p class="byline">
          {{ sourceName(article.item.source) }} · {{ newsDetailTimes(article.item).published }}
        </p>
        <p class="story-text">{{ article.item.content }}</p>
        <a
          v-if="safeNewsURL(article.item.url)"
          :href="safeNewsURL(article.item.url)"
          target="_blank"
          rel="noopener noreferrer"
          >来源原文</a
        >
      </template>
      <div v-else-if="detailError" role="alert">
        {{ detailError }} <VarButton text @click="retryDetail">重试</VarButton>
      </div>
      <VarLoading v-else class="reader-status" aria-label="读取报道" />
    </article>
  </main>
</template>
