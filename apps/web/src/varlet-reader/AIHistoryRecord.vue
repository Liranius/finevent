<script setup lang="ts">
import { Alert as VarAlert, Button as VarButton, Divider as VarDivider } from '@varlet/ui';
import { computed, onUnmounted, ref, watch } from 'vue';

import { aiState, analysisSources, type AIJob } from '../ai';
import { api, ApiError } from '../api';
import AnalysisCallRecords from '../components/AnalysisCallRecords.vue';
import QuotedText from '../components/QuotedText.vue';
import { newsTime, safeNewsURL, sourceName } from '../news';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { useReportPanels } from './report-panels';
import ReportAnalysisFindings from './ReportAnalysisFindings.vue';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportPanel from './ReportPanel.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const props = defineProps<{ record: string }>();
const emit = defineEmits<{ back: []; expired: [] }>();
const panels = useReportPanels(['ai-sources', 'ai-calls']);
const page = computed(() => (panels.visible.value ? panels.view.value : 'record'));
const title = computed(() =>
  page.value === 'ai-sources'
    ? '输入快照'
    : page.value === 'ai-calls'
      ? '调用与费用记录'
      : '解读详情',
);
const job = ref<AIJob>();
const busy = ref(false);
const error = ref('');
let version = 0;

async function load() {
  if (!props.record || busy.value) return;
  const request = ++version;
  busy.value = true;
  try {
    const data = await api<AIJob>('ai/analyses/' + encodeURIComponent(props.record));
    if (request !== version) return;
    job.value = data;
    error.value = '';
  } catch (cause) {
    if (request !== version) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else error.value = cause instanceof Error ? cause.message : '暂时无法读取这条解读';
  } finally {
    if (request === version) busy.value = false;
  }
}
watch(
  () => props.record,
  (id) => {
    ++version;
    busy.value = false;
    if (!id) return;
    job.value = undefined;
    error.value = '';
    void load();
  },
  { immediate: true },
);
useCalendarRefresh(() => {
  if (props.record && job.value && !error.value) void load();
});
onUnmounted(() => {
  ++version;
});

const sources = computed(() => (job.value ? analysisSources(job.value, false) : []));
const selection = computed(() => {
  const match = /^(\d+)\.(\d+)$/.exec(panels.item.value);
  const source = match ? sources.value[Number(match[1]) - 1] : undefined;
  return { source, quote: source && match ? source.quotes[Number(match[2]) - 1] || '' : '' };
});
function cite(id: string, quote: string, event: Event) {
  const index = sources.value.findIndex((source) => source.id === id);
  const source = sources.value[index];
  void panels.open(
    'ai-sources',
    event,
    source ? index + 1 + '.' + (source.quotes.indexOf(quote) + 1) : undefined,
  );
}
function back() {
  if (panels.visible.value) panels.close();
  else emit('back');
}
</script>

<template>
  <ReportPanel
    :show="!!record"
    :title="title"
    :step="[record, page, panels.item.value].join('/')"
    :ready="!!job || (!!error && !busy)"
    @back="back"
  >
    <div class="history-toolbar record-heading">
      <h2
        :data-panel-focus="job && (page !== 'ai-sources' || !selection.source) ? '' : undefined"
        tabindex="-1"
      >
        {{ page === 'record' ? job?.evidence[0]?.title || '解读详情' : title }}
      </h2>
      <VarButton text size="small" type="primary" @click="back">{{
        page === 'record' ? '关闭' : '返回解读'
      }}</VarButton>
    </div>
    <ReaderRetryMessage v-if="error" :message="error" @retry="load" />
    <p v-if="!job && !error" role="status">正在读取解读记录…</p>
    <template v-if="job">
      <div v-if="page === 'record'" class="analysis-reading">
        <p class="byline" role="status">
          {{ aiState[job.status] ?? job.status }} · {{ job.model }} ·
          {{ newsTime(job.completed || job.created) }}
        </p>
        <VarAlert
          v-if="job.stale"
          type="warning"
          variant="tonal"
          message="来源已修订。这份解读使用的是当时的输入快照。"
        />
        <VarAlert v-if="job.error" type="warning" variant="tonal" :message="job.error" />
        <ReportAnalysisFindings
          v-if="job.status === 'succeeded' && job.result"
          :result="job.result"
        >
          <template #citation="{ id, quote, anchor }">
            <button
              :id="'ai-history-cite-' + anchor"
              class="analysis-citation"
              type="button"
              aria-haspopup="dialog"
              :aria-label="'查看引用 ' + id"
              @click="cite(id, quote, $event)"
            >
              [{{ id }}]
            </button>
          </template>
          <template #uncertainty="{ text }"><VarAlert variant="tonal" :message="text" /></template>
        </ReportAnalysisFindings>
        <div class="analysis-footer">
          <ReportInlineAction
            v-if="sources.length"
            id="ai-history-input"
            aria-haspopup="dialog"
            @activate="panels.open('ai-sources', $event)"
            >输入快照 · {{ sources.length }} 份</ReportInlineAction
          >
          <ReportInlineAction
            v-if="job.calls.length"
            id="ai-history-calls"
            aria-haspopup="dialog"
            @activate="panels.open('ai-calls', $event)"
            >调用与费用记录</ReportInlineAction
          >
        </div>
      </div>
      <template v-else-if="page === 'ai-sources'">
        <div class="collection-record">
          <section
            v-for="source in sources"
            :key="source.id"
            :data-panel-quote="selection.source === source ? '' : undefined"
          >
            <h3 :data-panel-focus="selection.source === source ? '' : undefined" tabindex="-1">
              [{{ source.id }}]
              <QuotedText
                :text="source.title"
                :quote="
                  selection.source === source && !source.text.includes(selection.quote)
                    ? selection.quote
                    : ''
                "
              />
            </h3>
            <p class="byline">
              {{ sourceName(source.source) }} · 第 {{ source.version }} 版 · 来源发布
              {{ newsTime(source.published_at) }}
            </p>
            <p class="frozen-input">
              <QuotedText
                :text="source.text || source.title"
                :quote="selection.source === source ? selection.quote : ''"
              />
            </p>
            <p v-if="source.truncated" class="byline">输入已按长度截取，解读仅覆盖这段内容。</p>
            <a
              v-if="safeNewsURL(source.url)"
              :href="safeNewsURL(source.url)"
              target="_blank"
              rel="noopener noreferrer"
              >查看来源原文</a
            >
          </section>
          <p v-if="!sources.length">这条记录没有输入快照。</p>
          <p class="byline">
            提示词 {{ job.prompt_version }} · 快照保留至 {{ newsTime(job.expires) }}
          </p>
        </div>
      </template>
      <div v-else class="collection-record">
        <AnalysisCallRecords v-if="job.calls.length" :calls="job.calls" class="analysis-call-list">
          <template #divider><VarDivider /></template>
        </AnalysisCallRecords>
        <p v-else>这条解读还没有调用记录。</p>
      </div>
    </template>
  </ReportPanel>
</template>

<style scoped>
.record-heading {
  margin-bottom: 12px;
  flex-wrap: nowrap;
  align-items: baseline;
}

.record-heading button {
  flex-shrink: 0;
}

.frozen-input {
  white-space: pre-wrap;
}
</style>
