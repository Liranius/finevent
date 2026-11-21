<script setup lang="ts">
import { Button as VarButton, Loading as VarLoading } from '@varlet/ui';
import { computed, nextTick, ref } from 'vue';

import { aiState, analysisSources, canRetry } from '../ai';
import AnalysisCallRecords from '../components/AnalysisCallRecords.vue';
import AnalysisFindings from '../components/AnalysisFindings.vue';
import { newsTime, safeNewsURL, sourceName, type NewsEntry } from '../news';
import { useReportAnalysis } from '../use-report-analysis';

const props = defineProps<{ article: NewsEntry; openSections?: string[] }>();
const emit = defineEmits<{ expired: []; cite: [quote: string]; ready: [] }>();
const { job, info, needsUpdate, loaded, error, busy, refresh, request } = useReportAnalysis(
  () => props.article.id,
  () => emit('expired'),
  () => emit('ready'),
);
const sources = computed(() => (job.value ? analysisSources(job.value, true) : []));
const snapshots = ref<HTMLDetailsElement>();
const selected = ref({ id: '', quote: '' });
function number(id: string) {
  const index = job.value?.evidence.findIndex((e) => e.id === id) ?? -1;
  return index >= 0 ? String(index + 1) : id;
}
async function cite(id: string, quote: string) {
  const source = sources.value.find((s) => s.id === id);
  if (!source) return;
  if (
    quote &&
    !job.value?.stale &&
    source.news_id === props.article.id &&
    source.version === props.article.version &&
    (props.article.content.includes(quote) || props.article.title.includes(quote))
  ) {
    emit('cite', quote);
    return;
  }
  selected.value = { id, quote };
  if (!snapshots.value) return;
  snapshots.value.open = true;
  await nextTick();
  const group = document.getElementById('source-' + id);
  (group?.querySelector<HTMLElement>('mark') ?? group)?.focus();
}
</script>
<template>
  <section aria-label="AI 解读与引用">
    <component
      :is="job?.status === 'succeeded' && job.result ? 'details' : 'div'"
      data-disclosure="analysis"
      :open="openSections?.includes('analysis')"
    >
      <summary v-if="job?.status === 'succeeded' && job.result">AI 解读与引用</summary>
      <h2 v-else>AI 解读与引用</h2>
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
          >请求解读</VarButton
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
        <p v-if="job.stale">来源已修订，本次解读基于旧版本。</p>
        <p v-if="job.error" role="status">{{ job.error }}</p>
        <AnalysisFindings v-if="job.status === 'succeeded' && job.result" :result="job.result">
          <template #citation="{ id, quote }">
            <VarButton
              size="mini"
              text
              type="primary"
              :aria-label="'查看引用 ' + number(id)"
              @click="cite(id, quote)"
              >[{{ number(id) }}]</VarButton
            >
          </template>
        </AnalysisFindings>
        <details
          v-if="sources.length"
          ref="snapshots"
          data-disclosure="snapshots"
          :open="openSections?.includes('snapshots')"
        >
          <summary>引用快照 · {{ sources.length }} 份</summary>
          <section
            v-for="source in sources"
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
            <blockquote v-for="quote in source.quotes" :key="quote">
              <mark v-if="selected.id === source.id && selected.quote === quote" tabindex="-1">{{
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
          <p class="byline">
            提示词 {{ job.prompt_version }} · 快照保留至 {{ newsTime(job.expires) }}
          </p>
        </details>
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
    </component>
  </section>
</template>
