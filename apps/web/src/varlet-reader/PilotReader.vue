<script setup lang="ts">
import {
  Button as VarButton,
  Cell as VarCell,
  Icon as VarIcon,
  List as VarList,
  Loading as VarLoading,
  PullRefresh as VarPullRefresh,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import {
  newsDetailTimes,
  newsTime,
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
const heading = ref<HTMLElement>();
const articleHeading = ref<HTMLElement>();
const items = ref<NewsEntry[]>([]);
const cursor = ref('');
const total = ref(0);
const pending = ref(false);
const refreshing = ref(false);
const restoring = ref(false);
const failed = ref<'refresh' | 'more' | ''>('');
const message = ref('');
const article = ref<NewsDetail>();
const articleTitle = computed(
  () =>
    article.value?.item.title ??
    items.value.find((item) => item.id === Number(route.params.id))?.title ??
    '报道详情',
);
const detailError = ref('');
let pages = 0;
let request = 0;
let navigation = 0;
let keyboardArticle: number | undefined;
function errorText(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '暂时无法读取报道。';
}
async function load(operation: 'refresh' | 'more') {
  const more = operation === 'more';
  if (pending.value || (more && !cursor.value)) return false;
  const current = ++request;
  pending.value = true;
  refreshing.value = !more && pages > 0;
  failed.value = '';
  try {
    const query = new URLSearchParams();
    if (more) query.set('cursor', cursor.value);
    const page = await api<NewsPage>('news?' + query.toString());
    if (current !== request) return false;
    const previous = more ? items.value : [];
    const seen = new Set(previous.map((item) => item.id));
    items.value = previous.concat(page.items.filter((item) => !seen.has(item.id)));
    total.value = page.total;
    cursor.value = page.next;
    pages = more ? pages + 1 : 1;
    return true;
  } catch (cause) {
    if (current === request) {
      failed.value = operation;
      message.value = errorText(cause);
    }
    return false;
  } finally {
    if (current === request) {
      pending.value = false;
      refreshing.value = false;
    }
  }
}
function rowId(id: number) {
  return 'report-' + id;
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
  const row = event.currentTarget as HTMLElement;
  router.options.history.replace(route.fullPath, {
    readerPosition: {
      lastSelected: item.id,
      rowTop: row.getBoundingClientRect().top,
      pages,
      scrollTop: scrollport.value?.scrollTop ?? 0,
    },
  });
  void router.push({ name: 'news-detail', params: { id: item.id } });
}
async function showRoute(returning = false) {
  const current = ++navigation;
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
  const saved = router.options.history.state.readerPosition as ReaderPosition | undefined;
  restoring.value = true;
  if (!pages) await load('refresh');
  while (current === navigation && !failed.value && cursor.value && pages < (saved?.pages ?? 1)) {
    if (!(await load('more'))) break;
  }
  await nextTick();
  if (current !== navigation) return;
  const row = saved?.lastSelected ? document.getElementById(rowId(saved.lastSelected)) : null;
  if (scrollport.value && saved) {
    scrollport.value.scrollTop = row ? (saved.scrollTop ?? 0) : 0;
    if (row && saved.rowTop !== undefined)
      scrollport.value.scrollTop += row.getBoundingClientRect().top - saved.rowTop;
  }
  if (returning && saved?.lastSelected && document.activeElement === document.body) {
    (row ?? heading.value)?.focus({ preventScroll: true });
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
onMounted(() => showRoute());
onUnmounted(() => {
  navigation++;
  request++;
});
</script>

<template>
  <main
    v-show="listing"
    ref="scrollport"
    class="reader-scroll"
    @touchstart.capture.passive="startPull"
    @touchmove.capture.passive="movePull"
  >
    <div class="reading-column">
      <VarPullRefresh
        :model-value="refreshing"
        :disabled="pending || pullBlocked || restoring"
        @refresh="refresh"
      >
        <header class="feed-heading">
          <div>
            <h1 ref="heading" tabindex="-1">全部报道</h1>
            <span v-if="pages">{{ total }} 篇</span>
          </div>
          <VarButton
            text
            round
            aria-label="刷新报道"
            :disabled="pending || restoring"
            @click="load('refresh')"
            ><VarIcon name="refresh"
          /></VarButton>
        </header>
        <VarList
          :loading="pending"
          :finished="!cursor || !listing || restoring"
          :error="!!failed"
          :immediate-check="false"
          :offset="80"
          @load="load('more')"
        >
          <a
            v-for="item in items"
            :id="rowId(item.id)"
            :key="item.id"
            class="report-link"
            :href="router.resolve({ name: 'news-detail', params: { id: item.id } }).href"
            @click="enter($event, item)"
          >
            <VarCell
              border
              ripple
              :title="item.display_title || item.title"
              :description="sourceName(item.source) + ' · ' + newsTime(item.first_seen)"
            />
          </a>
          <template #error
            ><div role="alert">
              {{ message }} <VarButton text @click.stop="failed && load(failed)">重试</VarButton>
            </div></template
          >
          <template #finished
            ><span v-if="!failed && !pending && listing && !restoring">{{
              items.length ? '已读到列表末尾' : '暂无报道'
            }}</span></template
          >
        </VarList>
      </VarPullRefresh>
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
