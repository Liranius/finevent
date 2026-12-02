<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  CollapseItem as VarCollapseItem,
  Icon as VarIcon,
  Link as VarLink,
} from '@varlet/ui';
import { computed, onMounted, onUnmounted, ref } from 'vue';

import { api, ApiError } from '../api';
import { beijingDay, reviewedTime, type CalendarData, type CalendarSource } from '../calendar';
import { safeNewsURL } from '../news';
import CalendarICSImport from './CalendarICSImport.vue';
import { vCollapseHeader } from './collapse-header';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import SettingsSourceList from './SettingsSourceList.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const data = ref<CalendarData>();
const readAt = ref(0);
const busy = ref(false);
const error = ref('');
const expanded = ref<string[]>([]);
let request = 0;
async function refresh() {
  const current = ++request;
  busy.value = true;
  try {
    // Source coverage is independent of the requested event window.
    const today = beijingDay(new Date());
    const result = await api<CalendarData>(`calendar?from=${today}&to=${today}`);
    if (current !== request) return;
    data.value = result;
    readAt.value = Date.now() / 1000;
    error.value = '';
  } catch (cause) {
    if (current !== request) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else error.value = cause instanceof Error ? cause.message : '官方来源读取失败';
  } finally {
    if (current === request) busy.value = false;
  }
}
onMounted(refresh);
useCalendarRefresh(() => {
  if (!busy.value) void refresh();
});
onUnmounted(() => {
  request++;
});

function syncState(source: CalendarSource) {
  if (source.error) return { label: '同步失败', tone: 'failed' };
  if (!source.last_success) return { label: '尚未成功同步', tone: 'caution' };
  if (readAt.value - source.last_success > 43200)
    return { label: '超过 12 小时未同步成功', tone: 'caution' };
  return { label: '最近同步成功', tone: 'healthy' };
}
const sources = computed(() =>
  (data.value?.sources ?? []).map((source) => ({
    ...source,
    state: syncState(source),
    snapshots: source.snapshots?.filter((s) => s.active_entries > 0),
  })),
);
const pending = computed(
  () => sources.value.filter((source) => source.state.tone !== 'healthy').length,
);
</script>

<template>
  <section class="appearance-section" aria-label="官方来源同步状态">
    <div class="source-heading">
      <h2>同步状态</h2>
      <VarButton size="small" type="primary" text :loading="busy" @click="refresh">
        <VarIcon name="refresh" aria-hidden="true" />刷新状态
      </VarButton>
    </div>
    <ReaderRetryMessage v-if="error" :message="error" @retry="refresh" />
    <p v-if="!data && busy" class="settings-hint" role="status">正在读取官方来源…</p>
    <template v-if="data">
      <VarAlert type="info" variant="tonal" role="note">
        {{
          data.sync_enabled ? '每 6 小时自动同步，失败时保留已有事件。' : '当前服务未启用自动同步。'
        }}
        覆盖截止日只表示已收录事件的最晚日期。
      </VarAlert>
      <VarCard variant="filled" class="source-card">
        <VarCell :title="`官方来源 · ${pending} 项待核查`" title-class="settings-entry-title" />
        <p v-if="!sources.length" class="settings-hint">暂无官方来源记录。</p>
        <SettingsSourceList v-else v-model="expanded">
          <VarCollapseItem v-for="source in sources" :key="source.id" :name="source.id">
            <template #title>
              <VarCell
                :id="'official-source-' + source.id"
                v-collapse-header="'official-details-' + source.id"
                class="source-summary"
                :title="source.name"
                title-class="settings-entry-title"
              >
                <template #description
                  ><span :class="source.state.tone">{{ source.state.label }}</span
                  ><template v-if="source.coverage_end">
                    · 覆盖至 {{ source.coverage_end }}</template
                  ></template
                >
              </VarCell>
            </template>
            <div
              :id="'official-details-' + source.id"
              class="source-details"
              :inert="!expanded.includes(source.id)"
              :aria-hidden="!expanded.includes(source.id)"
            >
              <p>
                最近尝试 {{ source.last_attempt ? reviewedTime(source.last_attempt) : '尚无记录' }}
              </p>
              <p>
                最近成功 {{ source.last_success ? reviewedTime(source.last_success) : '尚无记录' }}
              </p>
              <p v-if="source.error" class="failed">{{ source.error }}</p>
              <p v-if="source.coverage_end">
                上次同步 {{ source.count }} 项 · 覆盖至 {{ source.coverage_end }}
              </p>
              <p v-if="source.note">{{ source.note }}</p>
              <VarLink
                v-if="safeNewsURL(source.url)"
                type="primary"
                underline="none"
                :href="source.url"
                target="_blank"
                rel="noopener noreferrer"
                >查看来源原文</VarLink
              >
              <div v-for="snapshot in source.snapshots" :key="snapshot.id" class="source-snapshot">
                <strong v-if="snapshot.format === 'ics'"
                  >手动导入 ICS · {{ snapshot.active_entries }} 项</strong
                >
                <strong v-else-if="snapshot.format === 'release-table'"
                  >{{ snapshot.year }} 年{{
                    snapshot.url.startsWith('https://www.dol.gov/') ? '劳工部公告' : 'BLS 年表'
                  }}
                  · {{ snapshot.active_entries }} 项</strong
                >
                <strong v-else>官方快照 · {{ snapshot.active_entries }} 项</strong>
                <p v-if="snapshot.format === 'ics'">
                  导入于 {{ reviewedTime(snapshot.imported_at) }} · 北京时间
                </p>
                <template v-else>
                  <p>核对 {{ reviewedTime(snapshot.reviewed_at) }} · 北京时间</p>
                  <p>核对后的改期尚未自动确认，请以官方最新公告为准。</p>
                </template>
                <p v-if="snapshot.coverage_end">事件至 {{ snapshot.coverage_end }}</p>
                <div class="snapshot-links">
                  <VarLink
                    type="primary"
                    underline="none"
                    :href="'/finevent/api/v1/calendar-snapshots/' + encodeURIComponent(snapshot.id)"
                    download
                    >{{
                      snapshot.format === 'ics'
                        ? '下载已导入的 ICS'
                        : snapshot.format === 'release-table'
                          ? '下载核对时的事件摘录'
                          : '下载核对时的原文'
                    }}</VarLink
                  >
                  <VarLink
                    v-if="snapshot.format === 'release-table' && safeNewsURL(snapshot.url)"
                    type="primary"
                    underline="none"
                    :href="snapshot.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    >查看官方发布页</VarLink
                  >
                </div>
              </div>
            </div>
          </VarCollapseItem>
        </SettingsSourceList>
      </VarCard>
    </template>
  </section>
  <CalendarICSImport @imported="refresh" @expired="emit('expired')" />
</template>

<style scoped>
.source-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.source-heading h2 {
  margin-bottom: 0;
}

.source-heading .var-icon {
  margin-inline-end: 4px;
}

.source-card {
  margin-top: 8px;
}

.source-details {
  padding: 0 18px 12px;
  color: var(--color-on-surface-variant);
  font-size: 14px;
  word-break: normal;
  overflow-wrap: anywhere;
}

.source-details p {
  margin: 0 0 4px;
}

.source-snapshot {
  border-top: 1px solid var(--color-outline-variant);
  margin-top: 12px;
  padding-top: 12px;
}

.snapshot-links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
}

.failed {
  color: var(--color-danger);
}

.caution {
  color: var(--color-warning);
}

.healthy {
  color: var(--color-success);
}
</style>
