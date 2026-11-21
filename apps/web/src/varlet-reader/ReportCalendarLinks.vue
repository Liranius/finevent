<script setup lang="ts">
import { Button as VarButton, Input as VarInput } from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import {
  beijingDay,
  eventTime,
  isISODay,
  states,
  type CalendarEvent,
  type EventDetail,
} from '../calendar';
import type { CalendarLink, CalendarLinkPage } from '../calendar-links';
import { newsTime, type NewsDetail, type NewsEntry } from '../news';
import LinkedEventInfo from './LinkedEventInfo.vue';

const props = defineProps<{ article: NewsEntry }>();
const emit = defineEmits<{ expired: []; ready: [] }>();
const route = useRoute();
const router = useRouter();
const root = ref<HTMLElement>();
const base = 'news/' + props.article.id;
const center = (props.article.published_at || Date.now() / 1000) * 1000;
const from = ref(beijingDay(new Date(center - 7 * 86400000)));
const to = ref(beijingDay(new Date(center + 7 * 86400000)));
const query = ref('');
const links = ref<CalendarLink[]>();
const problem = ref('');
const actionError = ref('');
const notice = ref('');
const phase = ref<'list' | 'search' | 'confirm' | 'remove'>('list');
const results = ref<{ items: CalendarEvent[]; more: boolean }>();
const chosen = ref<CalendarEvent>();
const editing = ref<CalendarLink>();
const basis = ref('');
const news = ref(props.article);
const saving = ref(false);
const conflict = ref(false);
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
async function search() {
  const id = ++searchId;
  results.value = undefined;
  actionError.value = '';
  searching.value = false;
  if (!isISODay(from.value) || !isISODay(to.value) || from.value > to.value) {
    actionError.value = '请填写有效日期，结束日期须在开始日期当天或之后。';
    return;
  }
  searching.value = true;
  try {
    const page = await api<{ items: CalendarEvent[]; more: boolean }>(
      'calendar-link-search?' +
        new URLSearchParams({ from: from.value, to: to.value, q: query.value.trim() }).toString(),
    );
    if (id === searchId) results.value = page;
  } catch (e) {
    if (id === searchId) actionError.value = message(e);
  } finally {
    if (id === searchId) searching.value = false;
  }
}
watch([from, to], () => {
  if (phase.value === 'search') void search();
});
function openSearch() {
  notice.value = actionError.value = '';
  phase.value = 'search';
  void search();
}
function choose(event: CalendarEvent, link?: CalendarLink, remove = false) {
  ++searchId;
  editing.value = link;
  chosen.value = event;
  news.value = props.article;
  basis.value = link?.note ?? '';
  conflict.value = false;
  actionError.value = notice.value = '';
  phase.value = remove ? 'remove' : 'confirm';
}
function cancel() {
  ++searchId;
  phase.value = phase.value === 'confirm' && !editing.value ? 'search' : 'list';
  actionError.value = '';
}
async function reread() {
  if (!chosen.value || saving.value) return;
  saving.value = true;
  try {
    const [article, detail, page] = await Promise.all([
      api<NewsDetail>(base),
      api<EventDetail>('calendar/' + encodeURIComponent(chosen.value.id)),
      api<CalendarLinkPage>(base + '/calendar-links'),
    ]);
    if (disposed) return;
    news.value = article.item;
    chosen.value = detail.event;
    links.value = page.items ?? [];
    editing.value = links.value.find((link) => link.event.id === detail.event.id);
    conflict.value = false;
    actionError.value = '';
    if (phase.value === 'remove' && !editing.value) {
      phase.value = 'list';
      notice.value = '关联已解除。';
    }
  } catch (e) {
    if (!disposed) actionError.value = message(e);
  } finally {
    saving.value = false;
  }
}
async function save() {
  const event = chosen.value;
  const remove = phase.value === 'remove';
  if (!event || saving.value || conflict.value || (remove ? !editing.value : !canSave.value))
    return;
  saving.value = true;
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
    phase.value = 'list';
    actionError.value = '';
    notice.value = remove ? '关联已解除。' : '关联已确认。';
    await load();
  } catch (e) {
    if (!disposed) {
      actionError.value = message(e);
      conflict.value = e instanceof ApiError && e.status === 409;
    }
  } finally {
    saving.value = false;
  }
}
function remember(event: MouseEvent, id: string) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const article = root.value?.closest('article');
  const expanded = Array.from(
    article?.querySelectorAll<HTMLDetailsElement>('details[open][data-disclosure]') ?? [],
    (el) => el.dataset.disclosure!,
  );
  router.options.history.replace(route.fullPath, {
    linkedReport: props.article.id,
    linkedEvent: id,
    expanded,
    linkRowTop: (event.currentTarget as HTMLElement).getBoundingClientRect().top,
    collectionExpanded:
      article
        ?.querySelector('[aria-controls="report-collection-record"]')
        ?.getAttribute('aria-expanded') === 'true',
  });
}
onMounted(async () => {
  timer = setInterval(() => {
    if (
      document.visibilityState === 'visible' &&
      phase.value === 'list' &&
      !busy.value &&
      !saving.value
    )
      void load();
  }, 30000);
  await load();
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
  <section ref="root" aria-label="关联日程">
    <h2>关联日程</h2>
    <p v-if="problem" role="alert">
      {{ problem }} <VarButton text @click="load">重试读取关联</VarButton>
    </p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="phase === 'list'">
      <p v-if="!links && busy" role="status">正在读取关联…</p>
      <p v-else-if="links && !links.length">尚无关联日程。</p>
      <div v-for="link in links" :key="link.id">
        <RouterLink
          :id="'linked-event-' + link.event.id"
          :to="{
            name: 'calendar-event',
            params: { id: link.event.id },
            state: { linkedFrom: route.fullPath },
          }"
          @click.capture="remember($event, link.event.id)"
          >{{ link.event.title }}</RouterLink
        >
        <p class="byline">{{ states[link.event.status] }} · {{ eventTime(link.event) }}</p>
        <p>{{ link.note }}</p>
        <p v-if="link.changed">报道或日程已有修订，关联待重新核对。</p>
        <VarButton text @click="choose(link.event, link)">编辑关联</VarButton>
        <VarButton text @click="choose(link.event, link, true)">解除关联</VarButton>
      </div>
      <VarButton text type="primary" :disabled="!links || saving" @click="openSearch"
        >关联已有事件</VarButton
      >
    </template>
    <p v-if="actionError" role="alert">{{ actionError }}</p>
    <div v-if="phase === 'search'">
      <form class="link-search" role="search" aria-label="查找日程" @submit.prevent="search">
        <VarInput
          v-model="query"
          placeholder="日程标题或基金代码"
          aria-label="日程标题或基金代码"
          :maxlength="100"
        />
        <p class="byline">
          {{
            article.published_at
              ? '默认查找来源发布日期前后七天。'
              : '发布时间未知，默认查找今天前后七天。'
          }}
        </p>
        <label>开始日期<input v-model="from" type="date" /></label>
        <label>结束日期<input v-model="to" type="date" /></label>
        <VarButton native-type="submit" text type="primary">搜索日程</VarButton>
        <VarButton text @click="cancel">关闭查找</VarButton>
      </form>
      <p v-if="searching" role="status">正在查询日程…</p>
      <p v-if="results && !results.items?.length">此范围没有匹配日程。</p>
      <p v-if="results?.more">仅显示前 30 项，请缩小查找范围。</p>
      <ul v-if="results?.items?.length" class="event-results">
        <li v-for="event in results.items" :key="event.id">
          <VarButton
            text
            :disabled="links?.some((l) => l.event.id === event.id)"
            @click="choose(event)"
            >{{ event.title }}</VarButton
          >
          <small>{{ states[event.status] }} · {{ eventTime(event) }}</small>
        </li>
      </ul>
    </div>
    <form v-if="phase === 'confirm' && chosen" aria-label="核对关联" @submit.prevent="save">
      <h3>{{ chosen.title }}</h3>
      <LinkedEventInfo :event="chosen" />
      <p>核对报道第 {{ news.version }} 版 · {{ news.title }}</p>
      <p v-if="news.version !== article.version" class="story-text">{{ news.content }}</p>
      <details v-if="editing">
        <summary>确认时的依据 · {{ newsTime(editing.confirmed_at) }}</summary>
        <p>报道第 {{ editing.news_snapshot.version }} 版 · {{ editing.news_snapshot.title }}</p>
        <p class="story-text">{{ editing.news_snapshot.content || '来源未提供正文' }}</p>
        <h4>{{ editing.event_snapshot.title }}</h4>
        <LinkedEventInfo :event="editing.event_snapshot" />
        <p>人工依据：{{ editing.note }}</p>
      </details>
      <VarInput
        v-model="basis"
        textarea
        placeholder="关联依据（5–1000 字）"
        aria-label="关联依据"
        :maxlength="1000"
      />
      <VarButton text :disabled="saving" @click="cancel">取消核对</VarButton>
      <VarButton native-type="submit" type="primary" :disabled="!canSave">确认关联</VarButton>
    </form>
    <div v-if="phase === 'remove' && chosen">
      <p>解除这篇报道与「{{ chosen.title }}」的关联？</p>
      <p v-if="editing">人工依据：{{ editing.note }} · {{ newsTime(editing.confirmed_at) }}</p>
      <VarButton text :disabled="saving" @click="cancel">保留关联</VarButton>
      <VarButton text type="danger" :disabled="saving || conflict" @click="save"
        >确认解除</VarButton
      >
    </div>
    <VarButton
      v-if="conflict && (phase === 'confirm' || phase === 'remove')"
      text
      :disabled="saving"
      @click="reread"
      >读取最新版本并核对</VarButton
    >
  </section>
</template>
