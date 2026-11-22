<script setup lang="ts">
import {
  Button as VarButton,
  Collapse as VarCollapse,
  CollapseItem as VarCollapseItem,
  Icon as VarIcon,
  Loading as VarLoading,
} from '@varlet/ui';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { aiState, analysisSources, canRetry } from '../ai';
import AnalysisCallRecords from '../components/AnalysisCallRecords.vue';
import AnalysisFindings from '../components/AnalysisFindings.vue';
import { newsTime, safeNewsURL, sourceName, type NewsEntry } from '../news';
import { useReportAnalysis } from '../use-report-analysis';
import { useReportPanels } from './report-panels';
import ReportPanel from './ReportPanel.vue';

const props = defineProps<{ article: NewsEntry; openSections?: string[] }>();
const emit = defineEmits<{ expired: []; cite: [quote: string]; ready: [] }>();
const root = ref<HTMLElement>();
async function analysisReady() {
  if (props.openSections?.includes('analysis')) {
    // Varlet opens across two animation frames and releases the measured height on transitionend.
    // Restore the calendar link only after the article has its intrinsic height again.
    const nextFrame = () => new Promise<number>(requestAnimationFrame);
    await nextTick();
    await nextFrame();
    await nextFrame();
    await nextFrame();
    const transitions = root.value
      ?.getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation instanceof CSSTransition && animation.transitionProperty === 'height',
      );
    await Promise.allSettled((transitions ?? []).map((animation) => animation.finished));
    await nextFrame();
  }
  if (root.value) emit('ready');
}
const { job, info, needsUpdate, loaded, error, busy, refresh, request } = useReportAnalysis(
  () => props.article.id,
  () => emit('expired'),
  () => void analysisReady(),
);
const sources = computed(() => (job.value ? analysisSources(job.value, true) : []));
const title = ref<HTMLElement>();
const expanded = ref(props.openSections?.includes('analysis'));
const isExpanded = computed(() => expanded.value ?? true);
watch(loaded, () => {
  expanded.value ??= !(job.value?.status === 'succeeded' && job.value.result);
});
// Varlet handles clicks and aria-expanded on the header. Add native button keyboard behavior.
onMounted(() => {
  const header = title.value?.closest<HTMLElement>('[role="button"][aria-expanded]');
  if (!header || !title.value) return;
  header.setAttribute('aria-labelledby', title.value.id);
  header.tabIndex = 0;
  header.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) header.click();
  });
});
const { panel, item, open, close } = useReportPanels(['quote', 'snapshot']);
const router = useRouter();
const route = useRoute();
const selected = computed(() => {
  const split = item.value.lastIndexOf(':');
  const source = sources.value.find(
    (s) => job.value?.id + ':' + s.id === item.value.slice(0, split),
  );
  return { source, quote: source?.quotes[Number(item.value.slice(split + 1))] ?? '' };
});
const visibleSources = computed(() =>
  item.value ? sources.value.filter((s) => s === selected.value.source) : sources.value,
);
function number(id: string) {
  const index = job.value?.evidence.findIndex((e) => e.id === id) ?? -1;
  return index >= 0 ? String(index + 1) : id;
}
function inArticle(source: (typeof sources.value)[number], quote: string) {
  return (
    quote &&
    !job.value?.stale &&
    source.news_id === props.article.id &&
    source.version === props.article.version &&
    (props.article.content.includes(quote) || props.article.title.includes(quote))
  );
}
function cite(id: string, quote: string, event: Event) {
  const source = sources.value.find((s) => s.id === id);
  if (source)
    void open(
      inArticle(source, quote) ? 'quote' : 'snapshot',
      event,
      job.value?.id + ':' + id + ':' + source.quotes.indexOf(quote),
    );
}
watch(
  [panel, item, loaded, () => job.value?.id, () => job.value?.stale],
  async () => {
    if (!loaded.value || !['quote', 'snapshot'].includes(panel.value)) return;
    expanded.value = true;
    await nextTick();
    const { source, quote } = selected.value;
    if (panel.value === 'quote') {
      if (source && inArticle(source, quote)) emit('cite', quote);
      else void router.replace({ query: { ...route.query, panel: 'snapshot' } });
    }
  },
  { immediate: true, flush: 'post' },
);
</script>
<template>
  <section
    ref="root"
    :aria-labelledby="'analysis-title-' + article.id"
    data-disclosure="analysis"
    :data-expanded="isExpanded"
  >
    <VarCollapse
      :model-value="isExpanded ? ['analysis'] : []"
      :offset="false"
      :elevation="false"
      @update:model-value="expanded = Array.isArray($event) && $event.includes('analysis')"
    >
      <VarCollapseItem name="analysis">
        <template #title>
          <span :id="'analysis-title-' + article.id" ref="title" class="analysis-title">
            <VarIcon name="view-outline" aria-hidden="true" />AI解读
          </span>
        </template>
        <div class="analysis-reading" :inert="!isExpanded">
          <p v-if="error" role="alert">
            {{ error }} <VarButton text @click="refresh(true)">重新读取解读</VarButton>
          </p>
          <p v-if="!loaded && !error" role="status">正在读取解读状态…</p>
          <p v-if="loaded && !job">
            这篇报道尚无 AI 解读。
            <VarButton
              v-if="info?.configured && info.settings.enabled"
              text
              type="primary"
              :disabled="busy"
              @click="request"
              >{{ busy ? '正在安排…' : '请求解读' }}</VarButton
            >
            <span v-else>{{
              info?.configured ? 'AI 解读尚未启用。' : '服务端 AI 配置尚未就绪。'
            }}</span>
          </p>
          <template v-if="job">
            <p class="byline" role="status">
              <VarLoading
                v-if="job.status === 'running'"
                class="analysis-progress"
                size="small"
                aria-hidden="true"
              />
              {{ aiState[job.status] ?? job.status }} · {{ job.model }} ·
              {{ newsTime(job.completed || job.created) }}
            </p>
            <p v-if="job.stale" role="status">
              来源已修订。这份解读基于旧版本，请核对下方引用快照，或请求最新解读。
            </p>
            <p v-if="job.error" role="status">{{ job.error }}</p>
            <AnalysisFindings
              v-if="job.status === 'succeeded' && job.result"
              :result="job.result"
              show-empty-metrics
            >
              <template #citation="{ id, quote, anchor }">
                <button
                  :id="'report-cite-' + anchor"
                  type="button"
                  class="analysis-citation"
                  :aria-label="'查看引用 ' + number(id)"
                  @click="cite(id, quote, $event)"
                >
                  [{{ number(id) }}]
                </button>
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
            <details
              v-if="job.calls?.length"
              data-disclosure="calls"
              :open="openSections?.includes('calls')"
            >
              <summary>调用与费用记录</summary>
              <AnalysisCallRecords :calls="job.calls" />
            </details>
            <template
              v-if="info?.configured && info.settings.enabled && (needsUpdate || canRetry(job))"
            >
              <p v-if="!needsUpdate" class="byline">
                重试可能产生新费用，原调用的未结预留仍计入预算。每份内容最多尝试 3 次。
              </p>
              <VarButton text type="primary" :disabled="busy" @click="request">{{
                needsUpdate ? '解读最新版本' : '重试解读'
              }}</VarButton>
            </template>
          </template>
        </div>
      </VarCollapseItem>
    </VarCollapse>
    <ReportPanel
      :show="panel === 'snapshot'"
      hide-header
      title="引用快照"
      :step="panel"
      :ready="loaded"
      @back="close()"
    >
      <p v-if="error" role="alert">
        {{ error }} <VarButton text @click="refresh(true)">重新读取解读</VarButton>
      </p>
      <p v-else-if="!loaded">正在读取引用…</p>
      <p v-else-if="!visibleSources.length">当前解读中找不到这份引用。</p>
      <section
        v-for="source in visibleSources"
        :id="'source-' + source.id"
        :key="source.id"
        tabindex="-1"
      >
        <h3>[{{ number(source.id) }}] {{ source.title }}</h3>
        <p class="byline">
          {{ sourceName(source.source) }} · 第 {{ source.version }} 版 · 来源发布
          {{ newsTime(source.published_at) }}
        </p>
        <p v-if="!source.quotes.length">此来源用于模型推断，未指定逐字引文。</p>
        <blockquote v-for="quote in selected.quote ? [selected.quote] : source.quotes" :key="quote">
          <mark v-if="selected.source === source && selected.quote === quote" tabindex="-1">{{
            quote
          }}</mark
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
    </ReportPanel>
  </section>
</template>
