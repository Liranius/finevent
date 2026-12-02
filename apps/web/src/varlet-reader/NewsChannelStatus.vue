<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  CollapseItem as VarCollapseItem,
  Icon as VarIcon,
} from '@varlet/ui';
import { onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import { newsTime, sourceName, type NewsMeta } from '../news';
import { sourceStateName } from '../source-health';
import { useSourceHealth } from '../use-source-health';
import { vCollapseHeader } from './collapse-header';
import SettingsSourceList from './SettingsSourceList.vue';

const emit = defineEmits<{ expired: [] }>();
const meta = ref<NewsMeta>();
const metaBusy = ref(false);
const metaError = ref('');
const metaPollError = ref('');
let disposed = false;
onUnmounted(() => {
  disposed = true;
});
async function readChannels(manual: boolean) {
  if (metaBusy.value) return;
  metaBusy.value = true;
  if (manual) metaError.value = '';
  try {
    const result = await api<NewsMeta>('news/meta');
    if (!disposed) {
      meta.value = result;
      metaPollError.value = '';
    }
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    (manual ? metaError : metaPollError).value =
      cause instanceof Error ? cause.message : '采集通道读取失败';
  } finally {
    if (!disposed) metaBusy.value = false;
  }
}
const { health, busy, error, pollError, summary, latestSources, refresh } = useSourceHealth(
  () => emit('expired'),
  readChannels,
);
const router = useRouter();
const route = useRoute();
const navigation = router.options.history;
const previous = navigation.state.channelExpanded;
const expanded = ref<string[]>(
  Array.isArray(previous) ? previous.filter((id): id is string => typeof id === 'string') : [],
);
const sourcesSection = ref<HTMLElement>();
const restoringPanels = ref(expanded.value.length > 0);
let restoreObserver: ResizeObserver | undefined;
onUnmounted(() => restoreObserver?.disconnect());

function showHistory(id: string, event: Event) {
  const button = event.currentTarget as HTMLElement;
  navigation.replace(route.fullPath, {
    channelExpanded: [...expanded.value],
    channelFocus: id,
    channelButtonTop: button.getBoundingClientRect().top,
  });
  void router.push({
    name: 'source-failures',
    query: { source: id },
    state: { linkedFrom: route.fullPath },
  });
}
const { channelFocus, channelButtonTop } = navigation.state;
const stopRestoring = watch(
  [health, meta, metaError],
  () => {
    if (!health.value || (!meta.value && !metaError.value)) return;
    stopRestoring();
    const section = sourcesSection.value;
    const port = section?.closest('.reader-scroll');
    if (!section || !port || typeof channelFocus !== 'string') return;
    const button = document.getElementById('source-history-' + channelFocus);
    if (!button) return;
    // Varlet opens restored panels after mount. Their final heights set the return position.
    restoreObserver = new ResizeObserver(() => {
      const openPanels = section.querySelectorAll<HTMLElement>('.evidence:not([inert])');
      for (const panel of openPanels) {
        const viewport = panel.closest<HTMLElement>('.var-collapse-item__content');
        if (!viewport?.clientHeight || viewport.clientHeight < panel.offsetHeight) return;
      }
      restoreObserver?.disconnect();
      if (document.activeElement !== document.body && !port.querySelector('h1:focus')) return;
      if (typeof channelButtonTop === 'number')
        port.scrollTop += button.getBoundingClientRect().top - channelButtonTop;
      button.focus({ preventScroll: true });
    });
    restoreObserver.observe(section);
  },
  { flush: 'post' },
);
</script>

<template>
  <section class="appearance-section" aria-label="采集通道">
    <div class="status-heading">
      <h2>采集通道</h2>
      <VarButton size="small" type="primary" text :loading="busy || metaBusy" @click="refresh()"
        ><VarIcon name="refresh" aria-hidden="true" />刷新状态</VarButton
      >
    </div>
    <p v-if="metaError || metaPollError" class="settings-hint problem" role="alert">
      {{ metaError || metaPollError }}<template v-if="meta"> · 显示上次读取的通道记录</template>
    </p>
    <p v-if="!meta && metaBusy" class="settings-hint" role="status">正在读取采集通道…</p>
    <template v-if="meta">
      <VarAlert type="info" variant="tonal" role="note">
        <template v-if="!meta.collection_enabled">自动采集已关闭，以下为历史记录。</template>
        <template v-else-if="!meta.trendradar_enabled">TrendRadar 导入未启用。</template>
        华尔街见闻快讯约每 2 分钟采集。TrendRadar 约每分钟检查数据库，上游约每 30 分钟采集。
      </VarAlert>
      <VarCard variant="filled" class="channel-card">
        <p v-if="!meta.channels?.length" class="settings-hint">尚无采集通道记录。</p>
        <VarCell
          v-for="(channel, index) in meta.channels"
          :key="channel.id"
          :border="index < meta.channels.length - 1"
          :title="channel.id === 'trendradar' ? 'TrendRadar 数据库导入' : sourceName(channel.id)"
          title-class="settings-entry-title"
        >
          <template #description>
            <div class="channel-times">
              <span>最近尝试 {{ newsTime(channel.last_attempt) }}</span>
              <span>最近成功 {{ newsTime(channel.last_success) }}</span>
            </div>
            <div v-if="channel.error" class="problem">{{ channel.error }}</div>
            <div
              v-else-if="channel.last_attempt && meta.server_time - channel.last_attempt > 600"
              class="caution"
            >
              超过 10 分钟没有新的通道记录。
            </div>
            <div v-else-if="!channel.last_attempt">尚无采集记录。</div>
            <div v-if="channel.gap" class="caution">
              历史缺口 · {{ newsTime(channel.gap_at) }} ·
              {{ channel.gap }}。后续成功无法确认该缺口是否补齐。
            </div>
          </template>
        </VarCell>
      </VarCard>
    </template>
  </section>
  <section ref="sourcesSection" class="appearance-section" aria-label="TrendRadar 来源健康">
    <h2>TrendRadar 来源健康</h2>
    <VarCard variant="filled">
      <p v-if="error || pollError" class="settings-hint problem" role="alert">
        {{ error || pollError }}<template v-if="health"> · 显示上次读取的来源记录</template>
      </p>
      <p v-if="!health && busy" class="settings-hint" role="status">正在读取来源记录…</p>
      <template v-if="health">
        <VarCell :title="summary" title-class="settings-entry-title">
          <template #description>
            <div>最新采集轮次 {{ newsTime(health.latest_cycle) }}</div>
            <div>状态读取成功 {{ newsTime(health.read_success) }}</div>
          </template>
        </VarCell>
        <p v-if="health.config_error" class="settings-hint problem" role="alert">
          {{ health.config_error }}
        </p>
        <p v-if="!health.collection_enabled || !health.trendradar_enabled" class="settings-hint">
          来源状态采样未启用，以下为历史记录。
        </p>
        <p v-if="health.read_error" class="settings-hint problem">
          {{ health.read_error }} · 当前健康无法确认
        </p>
        <p v-else-if="health.read_stale && health.read_attempt" class="settings-hint caution">
          状态读取已超过 3 分钟未成功，当前健康需核查。
        </p>
        <p v-for="warning in health.warnings" :key="warning" class="settings-hint caution">
          {{ warning }}
        </p>
        <p v-if="health.config_known && health.latest_cycle" class="settings-hint">
          本轮记录 · {{ latestSources }}
        </p>
        <p v-if="!health.sources.length" class="settings-hint">
          等待含来源明细的采集轮次，当前缺少判断依据。
        </p>
        <SettingsSourceList
          v-if="health.sources.length"
          v-model="expanded"
          @update:model-value="restoringPanels = false"
        >
          <VarCollapseItem
            v-for="item in health.sources"
            :key="item.id"
            :name="item.id"
            :class="{ 'restored-source': restoringPanels && expanded.includes(item.id) }"
          >
            <template #title>
              <VarCell
                :id="'source-summary-' + item.id"
                v-collapse-header="'source-evidence-' + item.id"
                class="source-summary"
                :title="sourceName(item.id)"
                title-class="settings-entry-title"
              >
                <template #description
                  ><span
                    :class="{
                      problem: item.state === 'failed',
                      caution: ['unexpected', 'missing', 'unknown', 'stale'].includes(item.state),
                      healthy: item.state === 'healthy',
                    }"
                    >{{ sourceStateName[item.state] }}</span
                  >
                  · {{ item.last_attempt ? newsTime(item.last_attempt) : '尚无采集记录' }}</template
                >
              </VarCell>
            </template>
            <div
              :id="'source-evidence-' + item.id"
              :inert="!expanded.includes(item.id)"
              :aria-hidden="!expanded.includes(item.id)"
              class="evidence"
            >
              <p v-if="item.state === 'missing'">最新一轮缺少该来源的状态，采集结果待核查。</p>
              <p v-if="item.stale">超过 40 分钟没有新的来源记录。</p>
              <dl>
                <dt>最近成功</dt>
                <dd>{{ newsTime(item.last_success) }}</dd>
                <dt>最近失败</dt>
                <dd>{{ item.last_failure ? newsTime(item.last_failure) : '保留记录内未见' }}</dd>
                <dt>失败后首次成功</dt>
                <dd>
                  {{
                    item.recovered_at
                      ? newsTime(item.recovered_at)
                      : item.last_failure
                        ? '尚未观察到'
                        : '—'
                  }}
                </dd>
              </dl>
              <VarButton
                :id="'source-history-' + item.id"
                size="small"
                type="primary"
                text
                :aria-label="'查看' + sourceName(item.id) + '故障记录'"
                @click="showHistory(item.id, $event)"
                ><VarIcon name="history" aria-hidden="true" />查看故障记录</VarButton
              >
            </div>
          </VarCollapseItem>
        </SettingsSourceList>
      </template>
    </VarCard>
  </section>
</template>

<style scoped>
.status-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.status-heading h2 {
  margin-bottom: 0;
}

.channel-card {
  margin-top: 8px;
}

.channel-times {
  display: flex;
  flex-wrap: wrap;
  column-gap: 12px;
}

.channel-times span {
  white-space: nowrap;
}

.problem {
  color: var(--color-danger);
}

.healthy {
  color: var(--color-success);
}

.caution {
  color: var(--color-warning);
}

.evidence {
  padding: 0 18px 12px;
  color: var(--color-on-surface-variant);
  font-size: 14px;
}

.evidence dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 12px;
  margin: 0 0 8px;
}

.evidence dd {
  margin: 0;
}

.var-button .var-icon {
  margin-inline-end: 4px;
  font-size: 1.2em;
}

/* Returning to an open panel restores its full height before the scroll position. */
.restored-source :deep([aria-expanded='true'] + div) {
  min-height: max-content;
}
</style>
