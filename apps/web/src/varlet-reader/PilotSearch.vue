<script setup lang="ts">
import { Button as VarButton, Input as VarInput } from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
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
import PilotSearchSelect from './PilotSearchSelect.vue';

const emit = defineEmits<{ expired: []; back: [] }>();
const route = useRoute();
const router = useRouter();
const draft = ref(readSearch(route.query));
const keyword = ref<InstanceType<typeof VarInput>>();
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
async function focusError() {
  expanded.value = true;
  await nextTick();
  if (invalid.value) document.getElementById('search-' + invalid.value.field)?.focus();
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
  if (invalid.value) void focusError();
  else keyword.value?.focus();
});
onUnmounted(() => {
  disposed = true;
});
</script>

<template>
  <main class="reader-scroll" aria-label="搜索报道">
    <div class="reading-column search-page">
      <form role="search" novalidate @submit.prevent="submit()">
        <VarInput
          ref="keyword"
          v-model="draft.q"
          placeholder="搜索标题或正文"
          aria-label="标题或正文"
          maxlength="100"
          enterkeyhint="search"
          autocomplete="off"
          @compositionstart="composing = true"
          @compositionend="composing = false"
          @keydown.esc="!$event.isComposing && !composing && emit('back')"
          @keydown.enter="($event.isComposing || composing) && $event.preventDefault()"
        />
        <VarButton
          class="search-disclosure"
          :type="hasFilters ? 'primary' : 'default'"
          text
          :aria-expanded="expanded"
          aria-controls="reader-filters"
          @click="expanded = !expanded"
          >高级筛选</VarButton
        >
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
          <label v-for="key in ['from', 'to'] as const" :key="key">
            {{ key === 'from' ? '首次记录 · 开始' : '首次记录 · 结束' }}
            <input
              :id="'search-' + key"
              v-model="draft[key]"
              type="date"
              :aria-invalid="attempted && invalid?.field === key"
              :aria-describedby="
                attempted && invalid?.field === key ? 'search-date-error' : undefined
              "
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
