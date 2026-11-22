<script setup lang="ts">
import { Button as VarButton } from '@varlet/ui';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import {
  firstSeenName,
  importanceName,
  newsDetailTimes,
  newsTime,
  relationName,
  safeNewsURL,
  sourceName,
  topicNames,
  type NewsDetail,
  type NewsMeta,
} from '../news';
import { useReportPanels } from './report-panels';
import ReportPanel from './ReportPanel.vue';

const props = defineProps<{
  detail: NewsDetail;
  topics?: Pick<NewsMeta, 'categories' | 'industries'>;
}>();
const emit = defineEmits<{ keyboardOpen: [id: number] }>();
const { panel, item: selected, panelRoute, open, close, remember } = useReportPanels();
const revision = computed(() =>
  props.detail.revisions?.find((row) => String(row.version) === selected.value),
);
const item = computed(() => props.detail.item);
const rules = computed(() => item.value.classification);
const firstSeenLabel = computed(() => firstSeenName(item.value.source));
const times = computed(() => newsDetailTimes(item.value));
function rememberLink(event: MouseEvent, relatedId?: number) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  remember(event.currentTarget as HTMLElement);
  if (event.detail === 0 && relatedId !== undefined) emit('keyboardOpen', relatedId);
}
</script>

<template>
  <div class="report-times" :inert="panel === 'quote'">
    <span>{{ times.published }}</span>
    <span :title="firstSeenLabel">{{ times.recorded }}</span>
    <RouterLink
      id="open-collection"
      :to="panelRoute('record')"
      aria-current-value="false"
      aria-haspopup="dialog"
      :aria-expanded="panel === 'record' || panel === 'revision'"
      @click.capture="rememberLink($event)"
      @keydown.space.exact.prevent="open('record', $event)"
      >查看详情</RouterLink
    >
  </div>
  <ReportPanel
    v-if="panel === 'record' || panel === 'revision'"
    :title="panel === 'record' ? '收录记录' : '历史版本'"
    :step="panel"
    @back="close()"
  >
    <div v-if="panel === 'record'" class="collection-record">
      <h2>时间记录</h2>
      <dl>
        <dt>来源发布时间</dt>
        <dd>{{ newsTime(item.published_at) }}</dd>
        <dt>{{ firstSeenLabel }}</dt>
        <dd>{{ newsTime(item.first_seen) }}</dd>
        <dt>入库时间</dt>
        <dd>{{ item.ingested_at ? newsTime(item.ingested_at) : '未知 · 旧数据未记录' }}</dd>
        <dt>内容最近更新</dt>
        <dd>{{ newsTime(item.updated_at) }}</dd>
        <dt>最近采集到</dt>
        <dd>{{ newsTime(item.last_seen) }}</dd>
        <template v-if="item.source.startsWith('trendradar:')">
          <dt>上游最近记录</dt>
          <dd>{{ newsTime(item.source_observed_at) }}</dd>
        </template>
      </dl>
      <p v-if="item.source.startsWith('trendradar:')" class="byline">
        TrendRadar 约每 30 分钟采集一次。上游首次记录来自其数据库，入库时间指 finevent
        实际收到报道的时间。
      </p>
      <p v-if="item.baseline" class="byline">首次接入时的历史条目，不计入采集延迟样本。</p>
      <h2>规则依据</h2>
      <dl>
        <dt>规则分类</dt>
        <dd>
          {{ rules ? topicNames(rules.categories, topics?.categories) || '未分类' : '分类处理中' }}
        </dd>
        <dt>提及行业</dt>
        <dd>
          {{
            rules
              ? topicNames(rules.industries, topics?.industries, '、') || '未匹配提及行业'
              : '行业分类处理中'
          }}
        </dd>
        <template v-if="rules">
          <dt>规则重要性</dt>
          <dd>{{ importanceName[rules.importance] || '未知' }}</dd>
        </template>
      </dl>
      <p class="byline">主题与行业为文本匹配，不作为事实确认或投资方向判断。</p>
      <template v-if="rules">
        <ul v-if="rules.reasons?.length">
          <li v-for="reason in rules.reasons" :key="reason">{{ reason }}</li>
        </ul>
        <p v-else>尚未匹配规则。</p>
        <p v-if="rules.rule_version" class="byline">规则版本 {{ rules.rule_version }}</p>
      </template>
      <h2>跨来源报道</h2>
      <ul v-if="detail.related?.length">
        <li v-for="peer in detail.related" :key="peer.item.id">
          <RouterLink
            :id="'record-peer-' + peer.item.id"
            :to="{ name: 'news-detail', params: { id: peer.item.id } }"
            @click.capture="rememberLink($event, peer.item.id)"
            >{{ peer.item.title }}</RouterLink
          >
          <div class="byline">
            {{ sourceName(peer.item.source) }} · {{ relationName[peer.kind] || peer.kind }} ·
            {{
              peer.item.published_at ? newsTime(peer.item.published_at) + ' 发布' : '发布时间未知'
            }}
          </div>
        </li>
      </ul>
      <p v-else>当前范围未找到关联报道。</p>
      <p v-if="detail.relation_scope" class="byline">比对范围 · {{ detail.relation_scope }}</p>
      <h2>历史修订 · {{ detail.revisions?.length ?? 0 }}</h2>
      <p v-if="!detail.revisions?.length">尚无历史修订。</p>
      <div v-for="row in detail.revisions" :key="row.version">
        <VarButton
          :id="'record-version-' + row.version"
          text
          type="primary"
          @click="open('revision', $event, String(row.version))"
          >第 {{ row.version }} 版 · {{ row.title }}</VarButton
        >
        <small class="byline">归档 {{ newsTime(row.saved_at) }}</small>
      </div>
      <p v-if="detail.revision_more" class="byline">仅列最近 30 版。</p>
    </div>
    <template v-else-if="revision">
      <h3>第 {{ revision.version }} 版 · {{ revision.title }}</h3>
      <p class="byline">
        归档 {{ newsTime(revision.saved_at) }} · 当时的来源发布时间
        {{ newsTime(revision.published_at) }}
      </p>
      <p class="story-text">{{ revision.content || '该版本未提供正文。' }}</p>
      <a
        v-if="safeNewsURL(revision.url)"
        :href="safeNewsURL(revision.url)"
        target="_blank"
        rel="noopener noreferrer"
        >当时的来源原文</a
      >
      <p v-else class="byline">旧版本未记录有效原文链接。</p>
    </template>
    <p v-else>该历史版本已不在当前记录中。</p>
  </ReportPanel>
</template>
