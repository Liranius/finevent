<script setup lang="ts">
import { Button as VarButton, DateInput as VarDateInput, Icon as VarIcon } from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Directive } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { sourceName, type NewsMeta } from '../news';
import {
  addRecentSearch,
  dateError,
  readSearch,
  recentSearches,
  searchDefaults,
  searchFields,
  searchLocation,
  searchOrders,
  writeRecentSearches,
} from '../news-search';
import { returnToList } from '../workspace-navigation';
import PilotSearchSelect from './PilotSearchSelect.vue';
import ReportSearchField from './ReportSearchField.vue';

const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
const originalResults = router.options.history.state.editingResults;
const backLabel = typeof originalResults === 'string' ? '返回搜索结果' : '返回报道列表';
const viewport = matchMedia('(width >= 850px)');
const desktop = ref(viewport.matches);
function resize() {
  desktop.value = viewport.matches;
}
function back() {
  if (typeof originalResults === 'string') void router.replace(originalResults);
  else returnToList(router, 'news');
}
const draft = ref(readSearch(route.query));
const keyword = ref<InstanceType<typeof ReportSearchField>>();
const recent = ref(recentSearches());
const hasFilters = computed(() =>
  Object.keys(searchLocation(draft.value)).some((key) => key !== 'q'),
);
const expanded = ref(hasFilters.value);
const invalid = computed(() => dateError(draft.value));
const attempted = ref(!!invalid.value);
const composing = ref(false);
const meta = ref<NewsMeta>();
const metaError = ref('');
const loading = ref(false);
let disposed = false;
const fields = computed(() => [
  ...searchFields(
    [
      { value: 'unclassified', label: '未分类' },
      ...(meta.value?.categories ?? []).map((t) => ({ value: t.id, label: t.name })),
    ],
    (meta.value?.industries ?? []).map((t) => ({ value: t.id, label: t.name })),
    (meta.value?.sources ?? []).map((s) => ({ value: s, label: sourceName(s) })),
  ).flatMap(({ key, label, options }) =>
    key === 'range' || key === 'order' ? [] : [{ key, label, options }],
  ),
  { key: 'order' as const, label: '排序', options: searchOrders },
]);
async function loadMeta() {
  if (meta.value || loading.value) return;
  metaError.value = '';
  loading.value = true;
  try {
    meta.value = await api<NewsMeta>('news/meta');
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else metaError.value = '暂时无法读取筛选选项。';
  } finally {
    loading.value = false;
  }
}
watch(
  expanded,
  (open) => {
    if (open) void loadMeta();
  },
  { immediate: true },
);
// DateInput forwards arbitrary attributes to its wrapper. Describe the editable field itself.
const vDateError: Directive<HTMLElement, boolean> = (field, { value }) => {
  const input = field.querySelector('input');
  if (!input) return;
  input.setAttribute('aria-invalid', String(value));
  if (value) input.setAttribute('aria-describedby', 'search-date-error');
  else input.removeAttribute('aria-describedby');
};
async function focusError() {
  expanded.value = true;
  await nextTick();
  if (invalid.value)
    document.querySelector<HTMLInputElement>('#search-' + invalid.value.field + ' input')?.focus();
}
async function submit(word = draft.value.q) {
  if (composing.value) return;
  draft.value.q = word.trim();
  attempted.value = true;
  if (invalid.value) return focusError();
  if (draft.value.q) recent.value = addRecentSearch(recent.value, draft.value.q);
  await router.replace({
    name: 'news-results',
    query: searchLocation(draft.value),
    state: { editingResults: null, resultPosition: null, freshResults: true, searchFocus: false },
  });
}
function clearFilters() {
  draft.value = { ...searchDefaults, q: draft.value.q };
  attempted.value = false;
}
onMounted(() => {
  viewport.addEventListener('change', resize);
  if (invalid.value) void focusError();
  else keyword.value?.focus();
});
onUnmounted(() => {
  viewport.removeEventListener('change', resize);
  disposed = true;
});
</script>

<template>
  <main class="reader-scroll search-workspace" aria-label="搜索报道">
    <div class="reading-column search-page">
      <form role="search" novalidate @submit.prevent="submit()">
        <div class="search-toolbar">
          <VarButton
            v-if="!desktop"
            native-type="button"
            text
            round
            :aria-label="backLabel"
            @click="back"
          >
            <VarIcon name="arrow-left" aria-hidden="true" />
          </VarButton>
          <ReportSearchField
            ref="keyword"
            v-model="draft.q"
            maxlength="100"
            @search="submit"
            @compositionstart="composing = true"
            @compositionend="composing = false"
            @keydown.esc="!$event.isComposing && !composing && back()"
          >
            <template v-if="desktop" #prepend-icon>
              <VarButton native-type="button" text round :aria-label="backLabel" @click.stop="back">
                <VarIcon name="arrow-left" aria-hidden="true" />
              </VarButton>
            </template>
          </ReportSearchField>
          <VarButton
            native-type="button"
            :type="hasFilters ? 'primary' : 'default'"
            :round="!desktop"
            text
            aria-label="高级筛选"
            :aria-expanded="expanded"
            aria-controls="reader-filters"
            @click="expanded = !expanded"
          >
            <template v-if="desktop">筛选</template>
            <VarIcon v-else name="format-list-checkbox" aria-hidden="true" />
          </VarButton>
        </div>
        <div v-if="expanded" id="reader-filters" class="search-fields">
          <p v-if="loading" role="status">正在读取筛选选项…</p>
          <p v-else-if="metaError" role="alert">
            {{ metaError }} <VarButton text @click="loadMeta">重试</VarButton>
          </p>
          <PilotSearchSelect
            v-for="field in fields"
            :key="field.key"
            v-model="draft[field.key]"
            :label="field.label"
            :options="field.options"
          />
          <label v-for="key in ['from', 'to'] as const" :id="'search-' + key" :key="key">
            {{ key === 'from' ? '首次记录 · 开始' : '首次记录 · 结束' }}
            <VarDateInput
              v-date-error="attempted && invalid?.field === key"
              :model-value="draft[key]"
              :hint="false"
              placeholder="YYYY-MM-DD"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
              @update:model-value="draft[key] = typeof $event === 'string' ? $event : ''"
            />
          </label>
          <p v-if="attempted && invalid" id="search-date-error" role="alert">
            {{ invalid.message }}
          </p>
        </div>
        <div class="search-submit">
          <VarButton v-if="expanded" text @click="clearFilters">清除筛选</VarButton>
          <VarButton native-type="submit" type="primary">搜索</VarButton>
        </div>
      </form>
      <section v-if="recent.length" aria-label="最近搜索">
        <div class="search-actions">
          <h2>最近搜索</h2>
          <VarButton text @click="recent = writeRecentSearches([])">清空</VarButton>
        </div>
        <ul>
          <li v-for="word in recent" :key="word">
            <VarButton text @click="submit(word)">{{ word }}</VarButton>
            <VarButton
              text
              :aria-label="'删除关键词 ' + word"
              @click="recent = writeRecentSearches(recent.filter((w) => w !== word))"
              >删除</VarButton
            >
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>
