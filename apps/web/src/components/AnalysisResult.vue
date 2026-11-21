<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { VProgressCircular } from 'vuetify/components';

import { aiState, analysisSources, type AIJob } from '../ai';
import type { NewsEntry } from '../news';
import { newsTime, sourceName } from '../news';
import { useOverlayNavigation } from '../overlay-navigation';
import AnalysisCallRecords from './AnalysisCallRecords.vue';
import AnalysisCitation from './AnalysisCitation.vue';
import AnalysisFindings from './AnalysisFindings.vue';
import QuotedText from './QuotedText.vue';
import ReaderPanel from './ReaderPanel.vue';
import SourceLink from './SourceLink.vue';
const props = defineProps<{ job: AIJob; article?: NewsEntry }>();
const emit = defineEmits<{ cite: [quote: string] }>();
function citationLabel(id: string) {
  const index = props.job.evidence.findIndex((item) => item.id === id);
  return props.article && index >= 0 ? String(index + 1) : id;
}
const snapshots = ref<HTMLElement>();
const {
  view,
  visible,
  item: citationTarget,
  panelRoute,
  close,
} = useOverlayNavigation(['ai-sources', 'ai-calls']);
const sources = computed(() => analysisSources(props.job, !!props.article));
const selection = computed(() => {
  const [sourceIndex, quoteIndex] = citationTarget.value.split('.').map(Number);
  const source = sources.value[(sourceIndex ?? 0) - 1];
  return { source, quote: source?.quotes[(quoteIndex ?? 0) - 1] ?? '' };
});
const snapshotSources = computed(() =>
  selection.value.source ? [selection.value.source] : sources.value,
);
function citationRoute(id: string, quote = '') {
  const source = props.job.evidence.find((item) => item.id === id);
  if (!source) return panelRoute('ai-sources');
  const article = props.article;
  if (
    article &&
    quote &&
    source.news_id === article.id &&
    source.version === article.version &&
    !props.job.stale &&
    (article.content?.includes(quote) || article.title.includes(quote))
  ) {
    return undefined;
  }
  const index = sources.value.findIndex((entry) => entry.id === id);
  const record = sources.value[index];
  return panelRoute(
    'ai-sources',
    record ? index + 1 + '.' + (record.quotes.indexOf(quote) + 1) : undefined,
  );
}
function focusEvidence() {
  if (view.value !== 'ai-sources' || !snapshots.value) return;
  const snapshot = [...snapshots.value.querySelectorAll<HTMLElement>('[data-evidence]')].find(
    (el) => el.dataset.evidence === selection.value.source?.id,
  );
  const target = snapshot?.querySelector<HTMLElement>('mark') ?? snapshot;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'center' });
}
</script>

<template>
  <div class="ai-result">
    <p class="caption" role="status">
      <VProgressCircular
        v-if="job.status === 'running'"
        class="analysis-progress"
        indeterminate
        :size="16"
        :width="2"
        color="primary"
        aria-hidden="true"
      />
      {{ aiState[job.status] ?? job.status }} · {{ job.model }} ·
      {{ newsTime(job.completed || job.created) }}
    </p>
    <p v-if="job.stale" class="message" role="status">
      来源已修订。这份解读基于旧版本，请核对下方引用快照，或请求最新解读。
    </p>
    <p v-if="job.error" class="message error" role="status">{{ job.error }}</p>
    <AnalysisFindings v-if="job.status === 'succeeded' && job.result" :result="job.result">
      <template #citation="{ id, quote }"
        ><AnalysisCitation
          :label="citationLabel(id)"
          :to="citationRoute(id, quote)"
          @locate="emit('cite', quote)"
      /></template>
    </AnalysisFindings>
    <div class="analysis-record-links">
      <RouterLink
        v-if="sources.length"
        class="reader-inline-link"
        aria-haspopup="dialog"
        :to="panelRoute('ai-sources')"
        >{{ article ? '引用快照' : '输入快照' }} · {{ sources.length }} 份</RouterLink
      >
      <RouterLink
        v-if="job.calls.length"
        class="reader-inline-link"
        aria-haspopup="dialog"
        :to="panelRoute('ai-calls')"
        >调用与费用记录</RouterLink
      >
    </div>
    <ReaderPanel
      :open="visible"
      :title="view === 'ai-calls' ? '调用与费用记录' : article ? '引用快照' : '输入快照'"
      @back="close()"
      @entered="focusEvidence"
    >
      <div
        class="reader-link-body reader-fold-body"
        :class="{ 'snapshot-body': view === 'ai-sources' }"
      >
        <section v-if="view === 'ai-calls'" class="ai-call-records">
          <AnalysisCallRecords :calls="job.calls" />
        </section>
        <section v-else ref="snapshots" class="ai-snapshots">
          <article
            v-for="item in snapshotSources"
            :key="item.id"
            :data-evidence="item.id"
            tabindex="-1"
          >
            <h5>
              [{{ citationLabel(item.id) }}]
              <QuotedText
                v-if="!article && selection.quote && !item.text.includes(selection.quote)"
                :text="item.title"
                :quote="selection.quote"
              />
              <template v-else>{{ item.title }}</template>
            </h5>
            <p class="caption">
              {{ sourceName(item.source) }} · 第 {{ item.version }} 版 · 来源发布
              {{ newsTime(item.published_at) }}
            </p>
            <template v-if="article">
              <p v-if="!item.quotes.length" class="caption">
                这项推断引用了此来源，未指定逐字引文。
              </p>
              <blockquote
                v-for="quote in selection.quote ? [selection.quote] : item.quotes"
                :key="quote"
                class="snapshot-quote"
              >
                <mark v-if="selection.quote" tabindex="-1">{{ quote }}</mark
                ><template v-else>{{ quote }}</template>
              </blockquote>
            </template>
            <template v-else>
              <p class="news-copy">
                <QuotedText :text="item.text || item.title" :quote="selection.quote" />
              </p>
              <p v-if="item.truncated" class="news-warning">
                输入已按长度截取，解读仅覆盖这段内容。
              </p>
            </template>
            <SourceLink :url="item.url">查看引用原文</SourceLink>
          </article>
          <p class="caption">
            提示词 {{ job.prompt_version }} · 快照保留至
            {{ newsTime(job.expires) }}。缓存复用保留首次解读使用的来源版本。
          </p>
        </section>
      </div></ReaderPanel
    >
  </div>
</template>
