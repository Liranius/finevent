<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { VProgressCircular } from 'vuetify/components';

import { aiState, directionName, yuan, type AIJob } from '../ai';
import type { NewsEntry } from '../news';
import { newsTime, sourceName } from '../news';
import { useOverlayNavigation } from '../overlay-navigation';
import AnalysisCitation from './AnalysisCitation.vue';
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
const sources = computed(() => {
  const quotes = new Map<string, Set<string>>();
  function collect(id: string, quote?: string) {
    const passages = quotes.get(id) ?? new Set<string>();
    if (quote) passages.add(quote);
    quotes.set(id, passages);
  }
  const result = props.job.result;
  if (result) {
    for (const fact of result.facts) collect(fact.evidence, fact.quote);
    for (const metric of result.metrics) {
      for (const value of [metric.actual, metric.expected, metric.previous]) {
        if (value) collect(value.evidence, value.quote);
      }
    }
    for (const impact of result.impacts) for (const id of impact.evidence) collect(id);
  }
  return props.job.evidence
    .filter((source) => !props.article || quotes.has(source.id))
    .map((source) => ({ ...source, quotes: [...(quotes.get(source.id) ?? [])] }));
});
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
    <template v-if="job.status === 'succeeded' && job.result">
      <h4>事实摘要 · 模型整理</h4>
      <ol class="ai-facts">
        <li v-for="(fact, index) in job.result.facts" :key="index">
          <p>
            {{ fact.text }}
            <AnalysisCitation
              :label="citationLabel(fact.evidence)"
              :to="citationRoute(fact.evidence, fact.quote)"
              @locate="emit('cite', fact.quote)"
            />
          </p>
        </li>
      </ol>
      <section class="ai-details">
        <h4>潜在影响 · 模型推断</h4>
        <article v-for="(impact, index) in job.result.impacts" :key="index" class="ai-impact">
          <div class="ai-impact-heading">
            <h5>{{ impact.target }}</h5>
            <strong>{{ directionName[impact.direction] }}</strong>
          </div>
          <p class="caption">{{ impact.market }} · {{ impact.industry }} · {{ impact.horizon }}</p>
          <p>{{ impact.path }}</p>
          <dl>
            <dt>成立条件</dt>
            <dd>{{ impact.conditions.join('；') }}</dd>
            <dt>反向因素</dt>
            <dd>{{ impact.counterfactors.join('；') }}</dd>
          </dl>
          <p class="caption impact-citations">
            依据
            <AnalysisCitation
              v-for="id in impact.evidence"
              :key="id"
              :label="citationLabel(id)"
              :to="citationRoute(id)"
            />
          </p>
        </article>
        <section v-if="job.result.metrics.length" aria-label="有来源的指标">
          <h4>指标与口径</h4>
          <article v-for="metric in job.result.metrics" :key="metric.name" class="ai-metric">
            <h5>{{ metric.name }}</h5>
            <dl>
              <template v-for="field in ['actual', 'expected', 'previous'] as const" :key="field">
                <dt>{{ { actual: '实际值', expected: '预期值', previous: '前值' }[field] }}</dt>
                <dd>
                  {{ metric[field]?.value ?? '来源未提供'
                  }}<span v-if="metric[field]" class="caption">
                    ·
                    <AnalysisCitation
                      :label="citationLabel(metric[field].evidence)"
                      :to="citationRoute(metric[field].evidence, metric[field].quote)"
                      @locate="emit('cite', metric[field].quote)"
                    />
                  </span>
                </dd>
              </template>
            </dl>
          </article>
        </section>
        <p class="message ai-uncertainty">不确定因素：{{ job.result.uncertainty }}</p>
        <p class="caption">
          引用已核对是否存在，推断仍需结合条件判断；未接入实际行情，不构成走势预测。
        </p>
      </section>
    </template>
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
          <ul class="plain-list">
            <li v-for="(call, index) in job.calls" :key="index">
              <p>{{ newsTime(call.started) }} · {{ aiState[call.status] ?? call.status }}</p>
              <p>
                {{
                  call.estimated_nano === null
                    ? `费用未结，保留预留 ${yuan(call.reserved_nano)}`
                    : `用量估算 ${yuan(call.estimated_nano)}`
                }}
              </p>
              <p class="caption">
                输入 {{ call.prompt_tokens ?? '未知' }} / 输出
                {{ call.completion_tokens ?? '未知' }} token · 价格 {{ call.price_version }}<br />{{
                  call.price_basis.startsWith('off_peak')
                    ? '按请求所在空闲时段估算'
                    : '按配置高峰价保守计入'
                }}{{
                  call.price_basis.endsWith('cache_unknown') ? '；缓存用量未知，按未命中估算' : ''
                }}
              </p>
            </li>
          </ul>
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
