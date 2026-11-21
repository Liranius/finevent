<script setup lang="ts">
import { Button as VarButton } from '@varlet/ui';
import { computed, nextTick, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';

import {
  firstSeenName,
  newsDetailTimes,
  newsTime,
  relationName,
  safeNewsURL,
  sourceName,
  type NewsDetail,
} from '../news';

const props = defineProps<{
  detail: NewsDetail;
  initiallyOpen?: boolean;
  openSections?: string[];
}>();
const emit = defineEmits<{ keyboardOpen: [id: number] }>();
const router = useRouter();
const route = useRoute();
const item = computed(() => props.detail.item);
const rules = computed(() => item.value.classification);
const firstSeenLabel = computed(() => firstSeenName(item.value.source));
const times = computed(() => newsDetailTimes(item.value, firstSeenLabel.value));
const expanded = ref(props.initiallyOpen === true);
const record = ref<HTMLElement>();

function rememberRelated(event: MouseEvent, id: number) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  router.options.history.replace(route.fullPath, { recordArticle: item.value.id, recordPeer: id });
  if (event.detail === 0) emit('keyboardOpen', id);
}

onMounted(async () => {
  const { recordArticle, recordPeer } = router.options.history.state;
  if (recordArticle !== item.value.id || typeof recordPeer !== 'number') return;
  expanded.value = true;
  router.options.history.replace(route.fullPath, { recordArticle: null, recordPeer: null });
  await nextTick();
  if (document.activeElement === document.body) {
    record.value?.querySelector<HTMLElement>(`[data-peer="${recordPeer}"]`)?.focus();
  }
});
</script>

<template>
  <div class="byline report-times">
    <span>{{ times.published }}</span>
    <span>{{ times.recorded }}</span>
    <VarButton
      text
      type="primary"
      aria-controls="report-collection-record"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
      >收录记录</VarButton
    >
  </div>
  <section
    v-if="expanded"
    id="report-collection-record"
    ref="record"
    class="collection-record"
    aria-label="收录记录"
  >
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
    <p v-if="!rules">分类处理中</p>
    <template v-else>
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
          :to="{ name: 'news-detail', params: { id: peer.item.id } }"
          :data-peer="peer.item.id"
          @click.capture="rememberRelated($event, peer.item.id)"
          >{{ peer.item.title }}</RouterLink
        >
        <div class="byline">
          {{ sourceName(peer.item.source) }} · {{ relationName[peer.kind] || peer.kind }} ·
          {{ newsDetailTimes(peer.item).published }}
        </div>
      </li>
    </ul>
    <p v-else>当前范围未找到关联报道。</p>
    <p v-if="detail.relation_scope" class="byline">比对范围 · {{ detail.relation_scope }}</p>
    <h2>历史修订</h2>
    <p v-if="!detail.revisions?.length">尚无历史修订。</p>
    <details
      v-for="revision in detail.revisions"
      :key="revision.version"
      :data-disclosure="'revision-' + revision.version"
      :open="openSections?.includes('revision-' + revision.version)"
    >
      <summary>第 {{ revision.version }} 版 · {{ revision.title }}</summary>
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
    </details>
    <p v-if="detail.revision_more" class="byline">仅列最近 30 版。</p>
  </section>
</template>
