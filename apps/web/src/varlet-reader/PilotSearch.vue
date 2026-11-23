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
} from '../news-search';
import { returnToList } from '../workspace-navigation';
import PilotSearchSelect from './PilotSearchSelect.vue';
import RecentSearchField from './RecentSearchField.vue';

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
  if (typeof originalResults !== 'string') return returnToList(router, 'news');
  if (router.options.history.state.forward === originalResults) router.forward();
  else void router.replace(originalResults);
}
const draft = ref(readSearch(route.query));
const keyword = ref<InstanceType<typeof RecentSearchField>>();
const dateInput = ref<InstanceType<typeof VarDateInput>>();
const recent = ref(recentSearches());
const savedExpanded = router.options.history.state.filtersExpanded;
const expanded = ref(
  typeof savedExpanded === 'boolean'
    ? savedExpanded
    : Object.keys(searchLocation(draft.value)).some((key) => key !== 'q'),
);
const invalid = computed(() => dateError(draft.value));
const attempted = ref(!!invalid.value);
const range = computed(() => [draft.value.from, draft.value.to]);
const composing = ref(false);
const meta = ref<NewsMeta>();
const metaError = ref('');
const loading = ref(false);
let disposed = false;
const fields = computed(() =>
  searchFields(
    [
      { value: 'unclassified', label: '未分类' },
      ...(meta.value?.categories ?? []).map((t) => ({ value: t.id, label: t.name })),
    ],
    (meta.value?.industries ?? []).map((t) => ({ value: t.id, label: t.name })),
    (meta.value?.sources ?? []).map((s) => ({ value: s, label: sourceName(s) })),
  ).flatMap(({ key, label, options }) =>
    key === 'range' || key === 'order' ? [] : [{ key, label, options }],
  ),
);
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
function describeRange(field: HTMLElement, invalid: boolean) {
  const input = field.querySelector('input');
  if (!input) return;
  input.setAttribute('aria-label', '首次记录日期范围');
  input.setAttribute('aria-invalid', String(invalid));
  if (invalid) input.setAttribute('aria-describedby', 'search-date-error');
  else input.removeAttribute('aria-describedby');
}
const vDateRange: Directive<HTMLElement, boolean> = {
  mounted(field, { value }) {
    describeRange(field, value);
    const input = field.querySelector('input');
    if (!input || !invalid.value) return;
    // DateInput omits invalid dates when formatting its model. Keep the original URL draft editable.
    const { from, to } = draft.value;
    const text = to ? from + ' 至 ' + to : from;
    if (input.value !== text) {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  },
  updated(field, { value }) {
    describeRange(field, value);
  },
};
function setRange(from = '', to = '') {
  draft.value.from = from;
  draft.value.to = to;
}
function typeRange(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return;
  // The picker emits only valid typed ranges. Validate the visible draft even before it commits.
  const [from, ...end] = event.target.value.split('至');
  setRange(from?.trim(), end.join('至').trim());
}
async function focusError() {
  expanded.value = true;
  await nextTick();
  dateInput.value?.focus();
}
async function submit(word = draft.value.q) {
  if (composing.value) return;
  draft.value.q = word.trim();
  attempted.value = true;
  if (invalid.value) return focusError();
  if (draft.value.q) recent.value = addRecentSearch(recent.value, draft.value.q);
  const query = searchLocation(draft.value);
  // Save the submitted form in its own history entry, including after a results refresh.
  const form = router.resolve({ name: 'news-search', query });
  router.options.history.replace(form.fullPath, {
    filtersExpanded: expanded.value,
    editingResults: null,
  });
  await router.push({
    name: 'news-results',
    query,
    state: { freshResults: true },
  });
}
function clearFilters() {
  draft.value = { ...searchDefaults, q: draft.value.q };
  attempted.value = false;
}
onMounted(() => {
  viewport.addEventListener('change', resize);
  if (invalid.value) void focusError();
  // A phone's Back action should reveal the saved form without reopening the keyboard.
  else if (desktop.value || !router.options.history.state.returningToSearch) keyword.value?.focus();
});
onUnmounted(() => {
  viewport.removeEventListener('change', resize);
  disposed = true;
});
</script>

<template>
  <main class="reader-scroll search-workspace" aria-label="搜索报道">
    <div class="reading-column search-page">
      <form
        role="search"
        novalidate
        @submit.prevent="submit()"
        @compositionstart="composing = true"
        @compositionend="composing = false"
      >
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
          <RecentSearchField
            ref="keyword"
            v-model="draft.q"
            v-model:recent="recent"
            :desktop="desktop"
            @search="submit"
            @back="back"
          />
          <VarButton
            class="search-filter-toggle"
            native-type="button"
            type="primary"
            text-color="var(--color-text)"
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
          <div
            class="search-wide"
            @input="typeRange"
            @change.capture="invalid && $event.stopPropagation()"
          >
            <VarDateInput
              ref="dateInput"
              v-date-range="attempted && !!invalid"
              :model-value="range"
              range
              size="small"
              variant="filled"
              placeholder="首次记录日期范围"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
              range-separator=" 至 "
              @update:model-value="Array.isArray($event) && setRange(...$event.map(String))"
            />
          </div>
          <p v-if="attempted && invalid" id="search-date-error" role="alert">
            {{ invalid.message }}
          </p>
          <PilotSearchSelect
            v-model="draft.order"
            class="search-wide"
            label="排序"
            :options="searchOrders"
          />
        </div>
        <div v-if="expanded" class="search-submit">
          <VarButton native-type="button" text @click="clearFilters">清除筛选</VarButton>
        </div>
      </form>
    </div>
  </main>
</template>
