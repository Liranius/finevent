<script setup lang="ts">
import { mdiChevronRight } from '@mdi/js';
import { computed, nextTick, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { VIcon } from 'vuetify/components';

import {
  type NewsDetail,
  type NewsEntry,
  type NewsMeta,
  newsTime,
  firstSeenName,
  topicNames,
  relationName,
  safeNewsURL,
  sourceName,
  importanceName,
} from '../news';
import { useOverlayNavigation } from '../overlay-navigation';
import ReaderPanel from './ReaderPanel.vue';
import SourceLink from './SourceLink.vue';
const props = defineProps<{ detail: NewsDetail; meta: NewsMeta | null; categories: string }>();
const emit = defineEmits<{ open: [value: NewsEntry] }>();
const { panel, view, visible, item, panelRoute, show, close } = useOverlayNavigation([
  'sources',
  'revision',
]);
const revision = computed(() =>
  props.detail.revisions.find((r) => String(r.version) === item.value),
);
const versionHeading = ref<HTMLElement>();
const records = ref<HTMLElement>();
let lastVersion = '';
watch(panel, async (name, previous) => {
  const version = item.value;
  await nextTick();
  if (name === 'revision') versionHeading.value?.focus({ preventScroll: true });
  if (previous === 'revision' && name === 'sources')
    records.value
      ?.querySelector<HTMLElement>('[data-version="' + CSS.escape(lastVersion) + '"]')
      ?.focus({ preventScroll: true });
  if (name === 'revision') lastVersion = version;
});
</script>
<template>
  <RouterLink class="reader-inline-link" aria-haspopup="dialog" :to="panelRoute('sources')"
    >查看详情</RouterLink
  >
  <ReaderPanel
    :open="visible"
    :title="view === 'revision' ? '历史修订' : '收录记录'"
    @back="close()"
  >
    <div v-show="view === 'sources'" ref="records" class="reader-link-body reader-fold-body">
      <aside class="news-evidence" aria-label="分类与时间证据">
        <section>
          <h3>时间记录</h3>
          <dl class="news-times">
            <dt>来源发布时间</dt>
            <dd>{{ newsTime(detail.item.published_at) }}</dd>
            <dt>{{ firstSeenName(detail.item.source) }}</dt>
            <dd>{{ newsTime(detail.item.first_seen) }}</dd>
            <dt>入库时间</dt>
            <dd>
              {{ newsTime(detail.item.ingested_at)
              }}{{ !detail.item.ingested_at ? ' · 旧数据未记录' : '' }}
            </dd>
            <dt>内容最近更新</dt>
            <dd>{{ newsTime(detail.item.updated_at) }}</dd>
            <dt>最近采集到</dt>
            <dd>{{ newsTime(detail.item.last_seen) }}</dd>
            <template v-if="detail.item.source.startsWith('trendradar:')">
              <dt>上游最近记录</dt>
              <dd>{{ newsTime(detail.item.source_observed_at) }}</dd>
            </template>
          </dl>
          <p v-if="detail.item.baseline" class="caption">
            首次接入时的历史条目，不计入采集延迟样本。
          </p>
          <p v-if="detail.item.source.startsWith('trendradar:')" class="caption">
            TrendRadar 上游约 30 分钟采集；首次记录沿用其数据库时间，finevent
            实际入库时间另列。来源发布时间未知时，不以采集时刻替代。
          </p>
        </section>
        <section class="rule-evidence">
          <h3>规则依据</h3>
          <div class="rule-labels">
            <span>{{ categories }}</span>
            <span>
              {{
                detail.item.classification
                  ? topicNames(detail.item.classification.industries, meta?.industries) ||
                    '未匹配提及行业'
                  : '行业分类处理中'
              }}
            </span>
            <span v-if="detail.item.classification">
              {{ importanceName[detail.item.classification.importance] }} · 规则重要性
            </span>
          </div>
          <p class="caption">主题与行业为文本匹配，不作为事实确认或投资方向判断。</p>
          <template v-if="detail.item.classification">
            <ul v-if="detail.item.classification.reasons.length" class="rule-reasons">
              <li v-for="reason in detail.item.classification.reasons" :key="reason">
                {{ reason }}
              </li>
            </ul>
            <p v-else>尚未匹配规则。</p>
            <p class="caption">规则版本 {{ detail.item.classification.rule_version }}</p>
          </template>
        </section>
        <section class="news-related" aria-labelledby="news-related-heading">
          <h3 id="news-related-heading">跨来源报道</h3>

          <p v-if="!detail.related.length">当前范围未找到关联报道。</p>
          <ul v-if="detail.related.length" class="related-stories">
            <li v-for="relation in detail.related" :key="relation.item.id">
              <button
                class="reader-story-link"
                :aria-label="relation.item.title"
                @click="emit('open', relation.item)"
              >
                <span>{{ relation.item.title }}</span>
                <small
                  >{{ sourceName(relation.item.source) }} · {{ relationName[relation.kind] }} ·
                  {{ newsTime(relation.item.published_at) }}</small
                >
                <VIcon :icon="mdiChevronRight" size="18" />
              </button>
            </li>
          </ul>
          <p class="caption">比对范围 · {{ detail.relation_scope }}</p>
        </section>

        <section>
          <h3>
            历史修订 · {{ detail.revisions.length
            }}{{ detail.revision_more ? '（仅列最近 30 版）' : '' }}
          </h3>
          <p v-if="!detail.revisions.length">尚无历史修订。</p>
          <button
            v-for="record in detail.revisions"
            :key="record.version"
            :data-version="record.version"
            class="reader-story-link"
            @click="show('revision', String(record.version))"
          >
            <span>第 {{ record.version }} 版 · {{ record.title }}</span
            ><small>归档 {{ newsTime(record.saved_at) }}</small
            ><VIcon :icon="mdiChevronRight" size="18" />
          </button>
        </section>
      </aside>
    </div>
    <div
      v-if="view === 'revision'"
      ref="versionHeading"
      tabindex="-1"
      class="reader-link-body reader-fold-body"
    >
      <article v-if="revision">
        <h4>第 {{ revision.version }} 版 · {{ revision.title }}</h4>
        <p class="caption">
          归档 {{ newsTime(revision.saved_at) }} · 当时的来源发布时间
          {{ newsTime(revision.published_at) }}
        </p>
        <p class="news-copy">{{ revision.content || '未提供正文' }}</p>
        <SourceLink v-if="safeNewsURL(revision.url)" :url="revision.url">当时的原文链接</SourceLink>
        <p v-else class="caption">旧版本未记录有效原文链接。</p>
      </article>
      <p v-else>此版本已不在可查看的修订记录中。</p>
    </div>
  </ReaderPanel>
</template>
