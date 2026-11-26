<script setup lang="ts">
import { Cell as VarCell, Divider as VarDivider, Icon as VarIcon } from '@varlet/ui';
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
import ReportInlineAction from './ReportInlineAction.vue';
import ReportPanel from './ReportPanel.vue';
import ReportRecordHelp from './ReportRecordHelp.vue';
import ReportSourceLink from './ReportSourceLink.vue';

const props = defineProps<{
  detail: NewsDetail;
  topics?: Pick<NewsMeta, 'categories' | 'industries'>;
  topicsFailed: boolean;
}>();
const emit = defineEmits<{ keyboardOpen: [id: number]; retryTopics: [] }>();
const { visible: recordVisible, panelRoute, open, close, remember } = useReportPanels(['record']);
const { visible: revisionVisible, item: selected } = useReportPanels(['revision']);
const revision = computed(() =>
  props.detail.revisions?.find((row) => String(row.version) === selected.value),
);
const revisionURL = computed(() => safeNewsURL(revision.value?.url ?? null));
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
  <div class="report-times">
    <span>{{ times.published }}</span>
    <span :title="firstSeenLabel">{{ times.recorded }}</span>
    <RouterLink
      id="open-collection"
      :to="panelRoute('record')"
      aria-current-value="false"
      aria-haspopup="dialog"
      :aria-expanded="recordVisible"
      @click.capture="rememberLink($event)"
      @keydown.space.exact.prevent="open('record', $event)"
      >查看详情</RouterLink
    >
  </div>
  <ReportPanel :show="recordVisible" title="收录记录" step="record" @back="close()">
    <div class="collection-record">
      <section>
        <h3>
          时间记录
          <ReportRecordHelp
            v-if="item.baseline || item.source.startsWith('trendradar:')"
            label="时间记录说明"
          >
            <p v-if="item.baseline">首次接入时的历史条目，不计入采集延迟样本。</p>
            <p v-if="item.source.startsWith('trendradar:')">
              TrendRadar 上游约 30 分钟采集一次。上游首次记录沿用其数据库时间，入库时间指 finevent
              实际收到报道的时间。来源发布时间未知时，不以采集时刻替代。
            </p>
          </ReportRecordHelp>
        </h3>
        <VarCell class="record-time-cell">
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
        </VarCell>
      </section>
      <VarDivider />
      <section>
        <h3>
          规则依据
          <ReportRecordHelp v-if="rules" label="规则依据说明">
            <p>主题与行业由规则按报道文字匹配。</p>
            <p v-if="rules.rule_version">规则版本 {{ rules.rule_version }}</p>
          </ReportRecordHelp>
        </h3>
        <p
          v-if="topicsFailed && (rules?.categories?.length || rules?.industries?.length)"
          role="alert"
        >
          暂时无法读取分类名称。<ReportInlineAction @activate="emit('retryTopics')"
            >重试</ReportInlineAction
          >
        </p>
        <div class="record-labels">
          <span v-if="!rules?.categories?.length || topics">
            分类：{{
              rules ? topicNames(rules.categories, topics?.categories) || '未分类' : '分类处理中'
            }}
          </span>
          <span v-if="!rules?.industries?.length || topics">
            行业：{{
              rules
                ? topicNames(rules.industries, topics?.industries, '、') || '未匹配提及行业'
                : '行业分类处理中'
            }}
          </span>
          <span v-if="rules">规则：{{ importanceName[rules.importance] || '未知' }}</span>
        </div>
        <template v-if="rules">
          <ul v-if="rules.reasons?.length" class="record-reasons">
            <li v-for="reason in rules.reasons" :key="reason">{{ reason }}</li>
          </ul>
          <p v-else>尚未匹配规则。</p>
        </template>
      </section>
      <VarDivider />
      <section>
        <h3>跨来源报道</h3>
        <ul v-if="detail.related?.length" class="record-stories">
          <li v-for="peer in detail.related" :key="peer.item.id">
            <RouterLink
              :id="'record-peer-' + peer.item.id"
              class="record-row"
              :to="{ name: 'news-detail', params: { id: peer.item.id } }"
              @click.capture="rememberLink($event, peer.item.id)"
            >
              <VarCell
                ripple
                :description="
                  [
                    sourceName(peer.item.source),
                    relationName[peer.kind] || peer.kind,
                    peer.item.published_at
                      ? newsTime(peer.item.published_at) + ' 发布'
                      : '发布时间未知',
                  ].join(' · ')
                "
              >
                {{ peer.item.title }}
                <template #extra><VarIcon name="chevron-right" aria-hidden="true" /></template>
              </VarCell>
            </RouterLink>
          </li>
        </ul>
        <p v-else>当前范围未找到关联报道。</p>
        <p v-if="detail.relation_scope" class="record-note">
          {{ detail.relation_scope }}
        </p>
      </section>
      <section>
        <h3>
          历史修订 · {{ detail.revisions?.length ?? 0
          }}{{ detail.revision_more ? '（仅列最近 30 版）' : '' }}
        </h3>
        <p v-if="!detail.revisions?.length">尚无历史修订。</p>
        <RouterLink
          v-for="row in detail.revisions"
          :id="'record-version-' + row.version"
          :key="row.version"
          class="record-row"
          :to="panelRoute('revision', String(row.version))"
          aria-current-value="false"
          aria-haspopup="dialog"
          @click.capture="rememberLink($event)"
          @keydown.space.exact.prevent="open('revision', $event, String(row.version))"
        >
          <VarCell ripple :description="'归档 ' + newsTime(row.saved_at)">
            第 {{ row.version }} 版 · {{ row.title }}
            <template #extra><VarIcon name="chevron-right" aria-hidden="true" /></template>
          </VarCell>
        </RouterLink>
      </section>
    </div>
  </ReportPanel>
  <ReportPanel :show="revisionVisible" title="历史修订" step="revision" @back="close()">
    <article v-if="revision" class="record-revision">
      <h3>第 {{ revision.version }} 版 · {{ revision.title }}</h3>
      <p class="byline">
        归档 {{ newsTime(revision.saved_at) }} · 当时的来源发布时间
        {{ newsTime(revision.published_at) }}
      </p>
      <p class="story-text">{{ revision.content || '该版本未提供正文。' }}</p>
      <p v-if="revisionURL">
        <ReportSourceLink :href="revisionURL">当时的来源原文</ReportSourceLink>
      </p>
      <p v-else class="byline">旧版本未记录有效原文链接。</p>
    </article>
    <p v-else>该历史版本已不在当前记录中。</p>
  </ReportPanel>
</template>
