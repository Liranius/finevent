<script setup lang="ts">
import { Cell as VarCell, Chip as VarChip, List as VarList } from '@varlet/ui';
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { newsTime, sourceName } from '../news';
import { useSourceHealth } from '../use-source-health';
import PilotSearchSelect from './PilotSearchSelect.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';

const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
const {
  health,
  error,
  pollError,
  refresh,
  history,
  historyBusy,
  historyError,
  source,
  loadHistory,
} = useSourceHealth(() => emit('expired'));
const options = computed(() => {
  const ids = new Set(health.value?.sources.map((item) => item.id));
  if (source.value) ids.add(source.value);
  return [
    { value: '', label: '全部来源' },
    ...Array.from(ids, (value) => ({ value, label: sourceName(value) })),
  ];
});

watch(
  () => route.query.source,
  (id) => {
    if (route.name !== 'source-failures') return;
    source.value = typeof id === 'string' ? id : '';
    void loadHistory();
  },
  { immediate: true },
);

function selectSource(id: string) {
  void router.replace({
    name: 'source-failures',
    query: { ...route.query, source: id || undefined },
  });
}
function loadMore() {
  if (!historyError.value && history.value?.next && !historyBusy.value) void loadHistory(true);
}
</script>

<template>
  <section aria-label="故障与恢复记录">
    <PilotSearchSelect
      class="history-filter"
      :model-value="source"
      label="故障来源"
      :options="options"
      @update:model-value="selectSource"
    />
    <ReaderRetryMessage
      v-if="error || pollError"
      :message="error || pollError"
      @retry="refresh()"
    />
    <p class="delivery-detail">
      记录保留 30 天，首次接入回读当天与前一天。<template v-if="health?.history_since"
        >当前最早轮次 {{ newsTime(health.history_since) }}。</template
      >恢复时间取异常后首次成功的轮次。
    </p>
    <VarList
      :loading="historyBusy"
      :error="!!historyError"
      :finished="!!history && !history.next"
      :finished-text="
        history?.items.length ? '已读到列表末尾' : '当前保留范围内未见该筛选的异常记录。'
      "
      :offset="80"
      loading-text="正在读取故障历史…"
      @load="loadMore"
    >
      <ol v-if="history?.items.length" class="delivery-list">
        <li v-for="(row, index) in history.items" :key="row.id">
          <VarCell :border="index < history.items.length - 1">
            <div class="delivery-meta">
              <span>{{ newsTime(row.at) }}</span>
              <VarChip size="small" :type="row.status === 'failed' ? 'danger' : 'warning'">{{
                row.status === 'failed' ? '采集失败' : '来源状态未知'
              }}</VarChip>
            </div>
            <strong class="delivery-title">{{ sourceName(row.source) }}</strong>
            <p class="delivery-detail">
              之后首次成功 · {{ row.recovered_at ? newsTime(row.recovered_at) : '尚未观察到' }}
            </p>
            <p v-if="row.corrected" class="delivery-detail">
              上游已修订或移除此轮状态，保留最初观察到的异常。
            </p>
          </VarCell>
        </li>
      </ol>
      <template #error>
        <ReaderRetryMessage :message="historyError" @retry="loadHistory(!!history?.next)" />
      </template>
    </VarList>
  </section>
</template>

<style scoped>
.history-filter {
  --field-decorator-placeholder-size: 14px;
  --select-label-font-size: 14px;
}
</style>
