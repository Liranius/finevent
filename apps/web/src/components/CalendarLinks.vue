<script setup lang="ts">
import {
  mdiCalendarMonthOutline,
  mdiChevronRight,
  mdiDotsVertical,
  mdiMagnify,
  mdiPencilOutline,
  mdiTrashCanOutline,
  mdiPlus,
} from '@mdi/js';
import {
  computed,
  watch,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
} from 'vue';
import { onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from 'vue-router';
import {
  VBtn,
  VCard,
  VCardActions,
  VCardText,
  VCardTitle,
  VDialog,
  VIcon,
  VList,
  VListItem,
  VMenu,
  VTextField,
  VTextarea,
} from 'vuetify/components';

import { api, ApiError } from '../api';
import {
  beijingDay,
  eventOrigin,
  eventTime,
  isISODay,
  states,
  type CalendarEvent,
} from '../calendar';
import type { CalendarLink, CalendarLinkPage } from '../calendar-links';
import { newsTime, sourceName, type NewsEntry } from '../news';
import { useOverlayNavigation } from '../overlay-navigation';
import CalendarLinkEvidence from './CalendarLinkEvidence.vue';
import ISODateField from './ISODateField.vue';
import ReaderPanel from './ReaderPanel.vue';
import SourceLink from './SourceLink.vue';

const props = defineProps<{ news?: NewsEntry; event?: CalendarEvent }>();
const emit = defineEmits<{ expired: []; reload: []; ready: [] }>();
const route = useRoute();
const router = useRouter();
function destination(link: CalendarLink) {
  const target = props.news
    ? { name: 'calendar-event', params: { id: link.event.id } }
    : { name: 'news-detail', params: { id: link.news.id } };
  return { ...target, state: { linkedFrom: route.fullPath } };
}
function followRelated(
  event: MouseEvent,
  link: CalendarLink,
  navigate: (event: MouseEvent) => Promise<unknown>,
) {
  const { linkedFrom, back } = router.options.history.state;
  if (
    event.button === 0 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    back === linkedFrom &&
    back === router.resolve(destination(link)).fullPath
  ) {
    event.preventDefault();
    router.back();
  } else void navigate(event);
}
const links = ref<CalendarLinkPage | null>(null);
const error = ref('');
const notice = ref('');
const loading = ref(false);
const saving = ref(false);
const searching = ref(false);
const {
  panel,
  view,
  visible,
  item: eventID,
  show,
  close,
} = useOverlayNavigation([
  'calendar-links',
  'confirm-link',
  'edit-link',
  'link-actions',
  'remove-link',
]);
const searchOpen = computed(
  () => !!props.news && String(route.params.id) === String(props.news.id) && visible.value,
);
const sheetOpen = computed(
  () => searchOpen.value && !['link-actions', 'remove-link'].includes(panel.value),
);
const picking = computed(() => view.value === 'calendar-links');
const linked = computed(() => links.value?.items.find((link) => link.event.id === eventID.value));
const sheetTitle = computed(
  () =>
    ({ 'edit-link': '编辑关联', 'confirm-link': '核对关联', 'remove-link': '解除关联' })[
      view.value
    ] || '关联已有事件',
);
onBeforeRouteUpdate(() => !(searchOpen.value && saving.value));
const query = ref('');
const pickerError = ref('');
const composing = ref(false);
function focusActions() {
  const trigger = document.getElementById('link-actions-' + eventID.value);
  (trigger ?? heading.value)?.focus({ preventScroll: true });
}
function toggleActions(open: boolean, id: string) {
  if (open) void show('link-actions', id);
  else if (panel.value === 'link-actions' && eventID.value === id) close();
}
const queryInput = ref<InstanceType<typeof VTextField>>();
let searchRequest = 0;
const day = props.news?.published_at ? new Date(props.news.published_at * 1000) : new Date();
const from = ref(beijingDay(new Date(day.getTime() - 7 * 86400000)));
const to = ref(beijingDay(new Date(day.getTime() + 7 * 86400000)));
const results = ref<{ items: CalendarEvent[]; more: boolean } | null>(null);
const chosen = ref<CalendarEvent | null>(null);
const revision = ref(0);
const note = ref('');
const resultList = ref<HTMLElement>();
let resultTop = 0;
let focusedEvent = '';
const heading = ref<HTMLElement | null>(null);
const noteInput = ref<InstanceType<typeof VTextarea>>();
let disposed = false;
let active = true;
let request = 0;
let paged = false;
let timer: ReturnType<typeof setInterval> | undefined;
function problem(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 401) emit('expired');
  return cause instanceof Error ? cause.message : '关联暂时无法读取，请重试。';
}
async function load(more = false, background = false) {
  if (!active || saving.value || loading.value) return;
  const token = ++request;
  loading.value = true;
  if (!background) error.value = '';
  const endpoint = props.news
    ? `news/${props.news.id}/calendar-links`
    : `calendar/${props.event!.id}/news-links`;
  try {
    const page = await api<CalendarLinkPage>(
      `${endpoint}?before=${more ? links.value?.next || 0 : 0}`,
    );
    if (disposed || !active || token !== request) return;
    links.value =
      more && links.value
        ? {
            ...page,
            items: [
              ...links.value.items,
              ...page.items.filter((item) => !links.value!.items.some((old) => old.id === item.id)),
            ],
          }
        : page;
    if (!background) paged = more;
  } catch (cause) {
    if (!disposed && active && token === request) error.value = problem(cause);
  } finally {
    if (token === request) loading.value = false;
  }
}
async function search() {
  if (composing.value || !searchOpen.value || !picking.value) return;
  const token = ++searchRequest;
  results.value = null;
  pickerError.value = '';
  searching.value = false;
  if (!isISODay(from.value) || !isISODay(to.value)) {
    pickerError.value = '请输入有效的起止日期，格式为 YYYY-MM-DD。';
    return;
  }
  if (from.value > to.value) {
    pickerError.value = '结束日期应在开始日期当天或之后。';
    return;
  }
  searching.value = true;
  try {
    const page = await api<{ items: CalendarEvent[]; more: boolean }>(
      `calendar-link-search?${new URLSearchParams({ from: from.value, to: to.value, q: query.value.trim() })}`,
    );
    if (token === searchRequest) results.value = page;
  } catch (cause) {
    if (token === searchRequest) pickerError.value = problem(cause);
  } finally {
    if (token === searchRequest) searching.value = false;
  }
}
watch([from, to], () => {
  if (searchOpen.value && picking.value) void search();
});
function openSearch() {
  results.value = null;
  resultTop = 0;
  focusedEvent = '';
  notice.value = '';
  void show('calendar-links');
}
function choose(event: CalendarEvent) {
  resultTop = resultList.value?.scrollTop ?? 0;
  focusedEvent = event.id;
  void show('confirm-link', event.id);
}
function focusPicker() {
  if (picking.value && focusedEvent) {
    if (resultList.value) resultList.value.scrollTop = resultTop;
    document.getElementById('pick-' + focusedEvent)?.focus({ preventScroll: true });
  } else if (picking.value) queryInput.value?.focus();
  else if (chosen.value && panel.value !== 'remove-link') noteInput.value?.focus();
}
watch(
  [panel, eventID],
  async ([name, id], [previous]) => {
    ++searchRequest;
    searching.value = false;
    pickerError.value = '';
    if (!searchOpen.value) return;
    if (picking.value) {
      if (previous !== 'confirm-link') void load();
      await nextTick();
      if (previous === 'confirm-link') focusPicker();
      return;
    }
    chosen.value = null;
    if (name === 'remove-link' || name === 'link-actions') return;
    if (name === 'edit-link' && !links.value) await load();
    const link = name === 'edit-link' ? linked.value : undefined;
    if (name === 'edit-link' && !link) {
      pickerError.value = '找不到待编辑的关联，请返回报道查看。';
      return;
    }
    let event = link?.event ?? results.value?.items.find((candidate) => candidate.id === id);
    if (!event) {
      try {
        event = (await api<{ event: CalendarEvent }>('calendar/' + encodeURIComponent(id))).event;
      } catch (cause) {
        if (panel.value === name && eventID.value === id) pickerError.value = problem(cause);
        return;
      }
    }
    if (panel.value !== name || eventID.value !== id) return;
    chosen.value = event;
    note.value = link?.note ?? '';
    revision.value = link?.id ?? 0;
    await nextTick();
    if (previous === 'calendar-links') focusPicker();
  },
  { immediate: true },
);
async function save(link?: CalendarLink) {
  const event = link?.event ?? chosen.value;
  if (!props.news || !event || saving.value) return;
  ++request;
  loading.value = false;
  saving.value = true;
  error.value = '';
  notice.value = '';
  try {
    await api(`news/${props.news.id}/calendar-links/${event.id}`, link ? 'DELETE' : 'PUT', {
      revision: link?.id ?? revision.value,
      news_version: props.news.version,
      event_version: event.version,
      note: note.value,
    });
    saving.value = false;
    close(true);
    notice.value = link ? '关联已解除。' : '关联已确认，两端详情均可查看。';
    await load();
    await nextTick();
    heading.value?.focus({ preventScroll: true });
  } catch (cause) {
    if (searchOpen.value) pickerError.value = problem(cause);
    else error.value = problem(cause);
  } finally {
    saving.value = false;
  }
}
function start() {
  clearInterval(timer);
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !searchOpen.value && !paged)
      void load(false, true);
  }, 30000);
}
onMounted(async () => {
  start();
  await load();
  if (!disposed) emit('ready');
});
onActivated(() => {
  active = true;
  start();
  void load();
});
onDeactivated(() => {
  active = false;
  ++request;
  loading.value = false;
  clearInterval(timer);
});
onUnmounted(() => {
  disposed = true;
  ++searchRequest;
  ++request;
  clearInterval(timer);
});
</script>

<template>
  <section
    class="calendar-links"
    :class="{ 'reader-calendar': news }"
    :aria-label="news ? '关联日程' : '相关报道'"
  >
    <div :class="news ? 'reader-related-head' : 'record-actions'">
      <h3 ref="heading" tabindex="-1">{{ news ? '关联日程' : '相关报道' }}</h3>
      <VBtn
        v-if="news"
        variant="text"
        size="small"
        :prepend-icon="mdiPlus"
        aria-haspopup="dialog"
        @click="openSearch"
        >关联已有事件</VBtn
      >
    </div>
    <p v-if="!news" class="caption">
      由你核对并确认的关联；不代表来源已独立核实，也不改变日程和提醒。
    </p>
    <p v-if="error" class="message error" role="alert">
      {{ error }}
      <VBtn variant="text" :disabled="loading || saving" @click="load()">重试读取关联</VBtn
      ><button :disabled="saving" @click="emit('reload')">重新载入详情</button>
    </p>
    <p v-if="!links" role="status">{{ loading ? '正在读取关联…' : '关联尚未读取。' }}</p>
    <p v-else-if="news && !links.items.length" class="caption">尚无关联日程。</p>
    <p v-else-if="!news && !links.items.length">尚无已确认关联。请从新闻详情查找并关联此日程。</p>
    <ul v-if="links?.items.length" :class="news ? 'reader-event-list' : 'plain-list'">
      <li v-for="link in links.items" :key="link.id">
        <div :class="{ 'reader-event-line': news }">
          <RouterLink v-slot="{ href, navigate }" custom :to="destination(link)">
            <a
              v-if="news"
              :id="'reader-event-' + link.event.id"
              class="reader-event-row"
              :aria-label="link.event.title"
              :href="href"
              @click="followRelated($event, link, navigate)"
            >
              <VIcon :icon="mdiCalendarMonthOutline" size="20" />
              <span
                ><strong>{{ link.event.title }}</strong
                ><small
                  >{{ eventOrigin(link.event) }} · {{ states[link.event.status] }} ·
                  {{ eventTime(link.event) }}</small
                >
                <span>{{ link.note }}</span></span
              >
            </a>
            <a
              v-else
              class="news-related-link"
              :href="href"
              @click="followRelated($event, link, navigate)"
            >
              {{ link.news.title }}
            </a>
          </RouterLink>
          <VMenu
            v-if="news"
            :model-value="panel === 'link-actions' && eventID === link.event.id"
            location="bottom end"
            :close-on-back="false"
            :close-on-content-click="false"
            @update:model-value="toggleActions($event, link.event.id)"
          >
            <template #activator="{ props: activator }">
              <VBtn
                v-bind="activator"
                :id="'link-actions-' + link.event.id"
                :icon="mdiDotsVertical"
                :aria-label="'更多关联操作：' + link.event.title"
                variant="text"
                color="var(--muted)"
                size="44"
              />
            </template>
            <VList role="menu" aria-label="关联操作" density="compact">
              <VListItem
                role="menuitem"
                title="编辑关联"
                :prepend-icon="mdiPencilOutline"
                min-height="44"
                @click="show('edit-link', link.event.id, true)"
              />
              <VListItem
                role="menuitem"
                title="解除关联"
                base-color="error"
                :prepend-icon="mdiTrashCanOutline"
                min-height="44"
                @click="show('remove-link', link.event.id, true)"
              />
            </VList>
          </VMenu>
        </div>
        <template v-if="!news">
          <p class="caption">
            {{ sourceName(link.news.source) }} · 来源发布 {{ newsTime(link.news.published_at) }}
          </p>
          <p>{{ link.note }}</p>
        </template>
        <p v-if="link.changed" class="news-warning">报道或日程已有修订，关联待重新核对。</p>
        <details v-if="!news">
          <summary>确认依据 · {{ newsTime(link.confirmed_at) }}</summary>
          <CalendarLinkEvidence :link="link" />
        </details>
      </li>
    </ul>
    <p v-if="notice" class="message" role="status">{{ notice }}</p>
    <button v-if="links?.next" :disabled="loading" @click="load(true)">加载更早关联</button>
    <ReaderPanel
      v-if="news"
      :open="sheetOpen"
      :title="sheetTitle"
      :busy="saving"
      @back="close()"
      @entered="focusPicker"
      @closed="view === 'edit-link' && focusActions()"
    >
      <p v-if="pickerError || error" class="message error picker-error" role="alert">
        {{ pickerError || error }}
      </p>
      <div v-show="picking" class="picker-search">
        <form aria-label="查找日程" role="search" @submit.prevent="search">
          <VTextField
            ref="queryInput"
            :model-value="query"
            type="search"
            aria-label="日程标题或基金代码"
            placeholder="搜索日程标题或基金代码"
            maxlength="100"
            enterkeyhint="search"
            variant="outlined"
            density="comfortable"
            hide-details
            @update:model-value="query = $event ?? ''"
            @compositionstart="composing = true"
            @compositionend="composing = false"
            @keydown.enter.prevent="!$event.isComposing && search()"
          >
            <template #append-inner>
              <VBtn
                type="button"
                :icon="mdiMagnify"
                variant="text"
                size="36"
                aria-label="搜索日程"
                color="var(--muted)"
                @click.stop="search()"
              />
            </template>
          </VTextField>
          <div class="picker-dates">
            <ISODateField v-model="from" label="日程开始范围" />
            <span class="date-connector" aria-hidden="true"></span>
            <ISODateField v-model="to" label="日程结束范围" />
          </div>
        </form>
        <div
          v-show="results || searching"
          ref="resultList"
          class="picker-result-scroll"
          :aria-busy="searching"
        >
          <p v-if="searching" class="caption" role="status">正在查询日程…</p>
          <p v-if="!searching && results && !results.items.length">
            此范围没有匹配日程，请调整日期或关键词。
          </p>
          <p v-if="results?.more" class="news-warning">
            仅显示前 30 项，请缩小日期范围或补充关键词。
          </p>
          <ul class="picker-results">
            <li v-for="candidate in results?.items" :key="candidate.id">
              <button
                :id="'pick-' + candidate.id"
                type="button"
                :disabled="searching || links?.items.some((item) => item.event.id === candidate.id)"
                @click="choose(candidate)"
              >
                <span
                  ><strong>{{ candidate.title }}</strong
                  ><small
                    >{{ eventOrigin(candidate) }} · {{ states[candidate.status] }} ·
                    {{ eventTime(candidate) }}</small
                  ></span
                >
                <small v-if="links?.items.some((item) => item.event.id === candidate.id)"
                  >已关联</small
                >
                <VIcon v-else :icon="mdiChevronRight" size="18" />
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div v-if="!picking" class="reader-link-body">
        <form v-if="chosen" aria-label="核对关联" @submit.prevent="save()">
          <h3>{{ chosen.title }}</h3>
          <p class="caption">
            {{ eventOrigin(chosen) }} · {{ states[chosen.status] }} · {{ eventTime(chosen) }}
          </p>
          <p class="original-text">{{ chosen.evidence }}</p>
          <p v-if="chosen.conditions" class="original-text">限制条件：{{ chosen.conditions }}</p>
          <SourceLink :url="chosen.url">核对日程原文</SourceLink>
          <p class="caption">
            关联报道第 {{ news.version }} 版。请核对国家、指标、发布月份或基金代码。
          </p>
          <section v-if="view === 'edit-link' && linked" class="confirmed-evidence">
            <h3>确认时的依据</h3>
            <p class="caption">{{ newsTime(linked.confirmed_at) }}</p>
            <CalendarLinkEvidence :link="linked" />
          </section>
          <VTextarea
            ref="noteInput"
            v-model="note"
            label="关联依据"
            minlength="5"
            maxlength="1000"
            required
            rows="3"
            variant="outlined"
            bg-color="surface"
            hide-details
            placeholder="说明报道与这次日程的对应依据"
          />
          <div class="picker-actions">
            <VBtn variant="text" :disabled="saving" @click="close()">取消核对</VBtn>
            <VBtn
              type="submit"
              variant="flat"
              color="primary"
              :disabled="saving || note.trim().length < 5"
              >确认关联</VBtn
            >
          </div>
        </form>
        <p v-else-if="!pickerError && !error" role="status">
          {{ loading ? '正在读取日程…' : '暂时无法核对这项关联。' }}
        </p>
      </div>
    </ReaderPanel>
    <VDialog
      v-if="news"
      :model-value="searchOpen && panel === 'remove-link'"
      :close-on-back="false"
      :persistent="saving"
      max-width="400"
      role="alertdialog"
      aria-labelledby="remove-link-title"
      aria-describedby="remove-link-description"
      @update:model-value="!$event && close()"
      @after-leave="focusActions"
    >
      <VCard rounded="xl" class="remove-link-confirm">
        <VCardTitle id="remove-link-title">解除关联？</VCardTitle>
        <VCardText id="remove-link-description">
          <p v-if="linked">解除这篇报道与「{{ linked.event.title }}」的关联。日程和提醒将保留。</p>
          <p v-else>{{ loading ? '正在读取关联…' : '未找到这条关联。' }}</p>
          <p v-if="pickerError || error" class="message error" role="alert">
            {{ pickerError || error }}
          </p>
        </VCardText>
        <VCardActions
          ><VBtn variant="text" :disabled="saving" @click="close()">保留关联</VBtn>
          <VBtn
            variant="text"
            color="error"
            :disabled="saving || !linked"
            @click="linked && save(linked)"
            >确认解除</VBtn
          ></VCardActions
        >
      </VCard>
    </VDialog>
  </section>
</template>
