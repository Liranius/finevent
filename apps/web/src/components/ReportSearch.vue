<script setup lang="ts">
import { mdiArrowLeft, mdiTuneVariant, mdiClose } from '@mdi/js';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useDisplay } from 'vuetify';
import { VBtn, VIcon, VSelect, VTextField } from 'vuetify/components';

import { api, ApiError } from '../api';
import type { NewsMeta, NewsPage } from '../news';
import { sourceName } from '../news';
import {
  dateError,
  feedQuery,
  readSearch,
  searchDefaults,
  searchFields,
  searchLocation,
} from '../news-search';

const props = defineProps<{ meta: NewsMeta | null }>();
const emit = defineEmits<{ expired: [] }>();
const route = useRoute(),
  router = useRouter();
const { width } = useDisplay();
const desktop = computed(() => width.value >= 850);
const draft = ref(readSearch(route.query));
const expanded = ref(false);
const attempted = ref(false);
const composing = ref(false);
const invalid = computed(() => dateError(draft.value));
const total = ref<number>();
const countError = ref('');
const retryCount = ref(0);
const fields = computed(() =>
  searchFields(
    [
      { value: 'unclassified', label: '未分类' },
      ...(props.meta?.categories ?? []).map((t) => ({ value: t.id, label: t.name })),
    ],
    (props.meta?.industries ?? []).map((t) => ({ value: t.id, label: t.name })),
    (props.meta?.sources ?? []).map((s) => ({ value: s, label: sourceName(s) })),
  ).filter((f) => f.key !== 'range' && f.key !== 'order'),
);
const orders = [
  { value: 'discovered', label: '首次记录从新到旧' },
  { value: 'discovered_asc', label: '首次记录从旧到新' },
  { value: 'published', label: '发布时间从新到旧' },
];
const hasFilters = computed(() => Object.keys(searchLocation(draft.value)).some((k) => k !== 'q'));
const storageKey = 'finevent.recent-searches';
function recentWords(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(list)
      ? list.filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, 10)
      : [];
  } catch {
    return [];
  }
}
const recent = ref(recentWords());
function setRecent(words: string[]) {
  recent.value = words;
  try {
    localStorage.setItem(storageKey, JSON.stringify(words));
  } catch {
    /* Private browsing can still search. */
  }
}
watch(
  [() => feedQuery(draft.value).toString(), expanded, composing, retryCount],
  ([query, open, ime], _, cleanup) => {
    total.value = undefined;
    countError.value = '';
    if ((!open && !draft.value.q.trim() && !hasFilters.value) || ime || invalid.value) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const page = await api<NewsPage>(`news?${query}`);
        if (current) total.value = page.total;
      } catch (error) {
        if (!current) return;
        if (error instanceof ApiError && error.status === 401) emit('expired');
        countError.value = '暂时无法读取篇数';
      }
    }, 220);
    cleanup(() => {
      current = false;
      clearTimeout(timer);
    });
  },
  { flush: 'sync', immediate: true },
);
function back() {
  const editing = router.options.history.state.editingResults;
  if (typeof editing === 'string')
    void router.replace({
      path: router.resolve(editing).path,
      query: router.resolve(editing).query,
      state: { editingResults: null },
    });
  else if (router.options.history.state.back) router.back();
  else void router.replace({ name: 'news' });
}
async function submit(word = draft.value.q) {
  if (composing.value) return;
  draft.value.q = word.trim();
  attempted.value = true;
  if (invalid.value) {
    expanded.value = true;
    await nextTick();
    document.getElementById('report-' + invalid.value.field)?.focus();
    return;
  }
  if (draft.value.q)
    setRecent(
      [
        draft.value.q,
        ...recent.value.filter((w) => w.toLocaleLowerCase() !== draft.value.q.toLocaleLowerCase()),
      ].slice(0, 10),
    );
  await router.replace({
    name: 'news-results',
    query: searchLocation(draft.value),
    state: { editingResults: null, newsReader: null, freshResults: true },
  });
}
onMounted(async () => {
  await nextTick();
  document.getElementById('report-query')?.focus();
});
</script>
<template>
  <section aria-label="搜索报道" class="report-search-page">
    <Teleport defer to="#news-toolbar" :disabled="!desktop">
      <form class="report-search-bar" role="search" @submit.prevent="submit()" @keydown.esc="back">
        <VBtn
          v-if="!desktop"
          :icon="mdiArrowLeft"
          variant="text"
          size="44"
          aria-label="返回"
          @click="back"
        />
        <VTextField
          id="report-query"
          :model-value="draft.q"
          type="search"
          maxlength="100"
          enterkeyhint="search"
          placeholder="搜索标题或正文"
          aria-label="标题或正文"
          variant="solo-filled"
          flat
          rounded="pill"
          hide-details
          density="compact"
          clearable
          @update:model-value="draft.q = $event ?? ''"
          @click:clear="draft.q = ''"
          @compositionstart="composing = true"
          @compositionend="composing = false"
          @keydown.enter="($event.isComposing || composing) && $event.preventDefault()"
        >
          <template v-if="desktop" #prepend-inner
            ><VBtn :icon="mdiArrowLeft" variant="text" size="44" aria-label="返回" @click="back"
          /></template>
        </VTextField>
        <VBtn
          :icon="!desktop"
          :color="hasFilters ? 'primary' : undefined"
          :variant="hasFilters ? 'tonal' : 'text'"
          :aria-expanded="expanded"
          aria-controls="report-filters"
          aria-label="高级筛选"
          @click="expanded = !expanded"
          ><template v-if="desktop">筛选</template><VIcon v-else :icon="mdiTuneVariant"
        /></VBtn>
      </form>
    </Teleport>
    <form
      v-if="expanded"
      id="report-filters"
      class="report-filters"
      novalidate
      @submit.prevent="submit()"
    >
      <VSelect
        v-for="field in fields"
        :key="field.key"
        v-model="draft[field.key as keyof typeof draft]"
        :items="field.options"
        item-title="label"
        item-value="value"
        :label="field.label"
        bg-color="surface"
        variant="outlined"
        hide-details
      />
      <VTextField
        v-for="key in ['from', 'to'] as const"
        :id="'report-' + key"
        :key="key"
        v-model="draft[key]"
        type="date"
        :label="key === 'from' ? '首次记录 · 开始' : '首次记录 · 结束'"
        :error="attempted && invalid?.field === key"
        bg-color="surface"
        variant="outlined"
        hide-details
      />
      <VSelect
        v-model="draft.order"
        class="report-sort"
        :items="orders"
        item-title="label"
        item-value="value"
        label="排序"
        bg-color="surface"
        variant="outlined"
        hide-details
      />
      <p v-if="attempted && invalid" class="error" role="alert">{{ invalid.message }}</p>
      <div class="report-filter-actions">
        <VBtn
          variant="text"
          @click="
            draft = { ...searchDefaults, q: draft.q };
            attempted = false;
          "
          >清除筛选</VBtn
        >
        <VBtn type="submit" color="primary">{{
          total === undefined ? '查看结果' : '查看 ' + total + ' 篇报道'
        }}</VBtn>
      </div>
    </form>
    <VBtn
      v-if="!expanded && (draft.q || hasFilters)"
      class="report-match"
      variant="tonal"
      color="primary"
      @click="submit()"
      >{{ total === undefined ? '查看结果' : '查看 ' + total + ' 篇报道' }}</VBtn
    >
    <p v-if="countError" role="status">
      {{ countError }} <VBtn variant="text" @click="retryCount++">重试</VBtn>
    </p>
    <div v-if="recent.length" class="report-recent">
      <div>
        <h2>最近搜索</h2>
        <VBtn variant="text" @click="setRecent([])">清空</VBtn>
      </div>
      <ul>
        <li v-for="word in recent" :key="word">
          <VBtn variant="text" @click="submit(word)">{{ word }}</VBtn
          ><VBtn
            :icon="mdiClose"
            size="44"
            variant="text"
            :aria-label="'删除关键词 ' + word"
            @click="setRecent(recent.filter((w) => w !== word))"
          />
        </li>
      </ul>
    </div>
    <p v-else class="caption">暂无最近搜索</p>
  </section>
</template>
