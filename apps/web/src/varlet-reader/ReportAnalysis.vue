<script setup lang="ts">
import { Alert as VarAlert, Button as VarButton, Icon as VarIcon } from '@varlet/ui';
import { computed, ref, watch } from 'vue';

import { aiState, analysisSources } from '../ai';
import AnalysisCallRecords from '../components/AnalysisCallRecords.vue';
import AnalysisFindings from '../components/AnalysisFindings.vue';
import { newsTime, safeNewsURL, sourceName, type NewsEntry } from '../news';
import { useReportAnalysis } from '../use-report-analysis';
import { useReportPanels } from './report-panels';
import ReportAnalysisStatus from './ReportAnalysisStatus.vue';
import ReportCollapse from './ReportCollapse.vue';
import ReportInlineAction from './ReportInlineAction.vue';
import ReportPanel from './ReportPanel.vue';

const props = defineProps<{ article: NewsEntry; openSections?: string[] }>();
const emit = defineEmits<{ expired: []; ready: [] }>();
const { job, info, needsUpdate, loaded, error, busy, refresh, request } = useReportAnalysis(
  () => props.article.id,
  () => emit('expired'),
  () => emit('ready'),
);
const sources = computed(() => (job.value ? analysisSources(job.value, true) : []));
const expanded = ref(props.openSections?.includes('analysis'));
const result = computed(() => (job.value?.status === 'succeeded' ? job.value.result : null));
const isExpanded = computed(() => !!result.value && !!expanded.value);
watch(loaded, () => {
  expanded.value ??= !result.value;
});
// Existing quote URLs address the same frozen passage as snapshot URLs.
const { visible, view, item, open, close } = useReportPanels(['snapshot', 'quote', 'calls']);
const selected = computed(() => {
  const split = item.value.lastIndexOf(':');
  const source = sources.value.find(
    (s) => job.value?.id + ':' + s.id === item.value.slice(0, split),
  );
  if (!source) return null;
  const index = item.value.slice(split + 1);
  if (index === '-1') return { source, quote: '' };
  const quote = /^\d+$/.test(index) ? source.quotes[Number(index)] : undefined;
  return quote ? { source, quote } : null;
});
function number(id: string) {
  const index = job.value?.evidence.findIndex((e) => e.id === id) ?? -1;
  return index >= 0 ? String(index + 1) : id;
}
function cite(id: string, quote: string, event: Event) {
  const source = sources.value.find((s) => s.id === id);
  if (source)
    void open('snapshot', event, job.value?.id + ':' + id + ':' + source.quotes.indexOf(quote));
}
watch(
  visible,
  (shown) => {
    if (shown) expanded.value = true;
  },
  { immediate: true },
);
</script>
<template>
  <section aria-label="AI解读" data-disclosure="analysis" :data-expanded="isExpanded">
    <VarAlert v-if="error" variant="tonal" type="danger">
      {{ error }} <VarButton text size="small" @click="refresh(true)">重新读取解读</VarButton>
    </VarAlert>
    <ReportAnalysisStatus
      v-if="!result && (loaded || !error)"
      :job="job"
      :loaded="loaded"
      :configured="info?.configured"
      :enabled="info?.settings.enabled"
      :busy="busy"
      :needs-update="needsUpdate"
      @request="request"
      @calls="open('calls', $event)"
    />
    <ReportCollapse
      v-if="job && result"
      title="AI解读"
      icon="view-outline"
      :model-value="isExpanded"
      @update:model-value="expanded = $event"
    >
      <div class="analysis-reading">
        <p class="byline" role="status">
          {{ aiState[job.status] ?? job.status }} · {{ job.model }} ·
          {{ newsTime(job.completed || job.created) }}
        </p>
        <p v-if="job.stale" role="status">
          来源已修订。这份解读基于旧版本，请核对下方引用快照，或请求最新解读。
        </p>
        <p v-if="job.error" role="status">{{ job.error }}</p>
        <AnalysisFindings :result="result" show-empty-metrics>
          <template #citation="{ id, quote, anchor }">
            <button
              :id="'report-cite-' + anchor"
              type="button"
              class="analysis-citation"
              aria-haspopup="dialog"
              :aria-label="'查看引用 ' + number(id)"
              @click="cite(id, quote, $event)"
            >
              [{{ number(id) }}]
            </button>
          </template>
          <template #uncertainty="{ text }">
            <VarAlert variant="tonal" :message="text">
              <template #icon><VarIcon name="alert-circle-outline" aria-hidden="true" /></template>
            </VarAlert>
          </template>
        </AnalysisFindings>
        <VarButton
          v-if="sources.length"
          id="open-snapshots"
          aria-haspopup="dialog"
          size="small"
          text
          type="primary"
          @click="open('snapshot', $event)"
          >引用快照 · {{ sources.length }} 份</VarButton
        >
        <ReportInlineAction
          v-if="job.calls?.length"
          id="open-analysis-calls"
          aria-haspopup="dialog"
          @activate="open('calls', $event)"
          >调用与费用记录</ReportInlineAction
        >
        <VarButton
          v-if="info?.configured && info.settings.enabled && needsUpdate"
          text
          type="primary"
          :disabled="busy"
          @click="request"
          >解读最新版本</VarButton
        >
      </div>
    </ReportCollapse>
    <ReportPanel
      :show="visible"
      :title="view === 'calls' ? '调用与费用记录' : '引用快照'"
      :step="view + item"
      :ready="loaded || !!error"
      @back="close()"
    >
      <p v-if="error" role="alert">
        {{ error }} <VarButton text @click="refresh(true)">重新读取解读</VarButton>
      </p>
      <template v-if="view === 'calls'">
        <p v-if="!loaded && !error">正在读取调用记录…</p>
        <AnalysisCallRecords v-if="job?.calls?.length" :calls="job.calls" />
        <p v-else-if="loaded && !error">这份解读还没有调用记录。</p>
      </template>
      <template v-else>
        <p v-if="!loaded && !error">正在读取引用…</p>
        <p v-else-if="!error && (!sources.length || (item && !selected))">
          当前解读中找不到这份引用。
        </p>
        <section v-for="source in sources" :key="source.id">
          <h3
            :data-panel-focus="selected?.source === source && !selected.quote ? '' : undefined"
            tabindex="-1"
          >
            [{{ number(source.id) }}] {{ source.title }}
          </h3>
          <p class="byline">
            {{ sourceName(source.source) }} · 第 {{ source.version }} 版 · 来源发布
            {{ newsTime(source.published_at) }}
          </p>
          <p v-if="!source.quotes.length">此来源用于模型推断，未指定逐字引文。</p>
          <blockquote v-for="quote in source.quotes" :key="quote">
            <mark
              v-if="selected?.source === source && selected.quote === quote"
              data-panel-focus
              tabindex="-1"
              >{{ quote }}</mark
            ><template v-else>{{ quote }}</template>
          </blockquote>
          <a
            v-if="safeNewsURL(source.url)"
            :href="safeNewsURL(source.url)"
            target="_blank"
            rel="noopener noreferrer"
            >查看引用原文</a
          >
        </section>
        <p v-if="job" class="byline">
          提示词 {{ job.prompt_version }} · 快照保留至
          {{ newsTime(job.expires) }}。缓存复用保留首次解读使用的来源版本。
        </p>
      </template>
    </ReportPanel>
  </section>
</template>
