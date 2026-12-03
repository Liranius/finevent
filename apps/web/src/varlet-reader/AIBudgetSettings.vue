<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Icon as VarIcon,
  Switch as VarSwitch,
} from '@varlet/ui';
import { computed, onMounted, onUnmounted, ref } from 'vue';

import { yuan, type AIOverview, type AIPrice, type AISettings } from '../ai';
import { api, ApiError } from '../api';
import { newsTime } from '../news';
import AIPriceReminders from './AIPriceReminders.vue';
import AIPriceReview from './AIPriceReview.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import ReportCollapse from './ReportCollapse.vue';
import { useCalendarRefresh } from './use-calendar-refresh';
import { useSettingsWriteQueue } from './use-settings-write-queue';

const emit = defineEmits<{ expired: [] }>();
const overview = ref<AIOverview>();
const draft = ref<AISettings>();
const settings = computed(() => draft.value ?? overview.value?.settings);
const reading = ref(false);
const saving = ref(false);
const readError = ref('');
const saveError = ref('');
const showBudgetRules = ref(false);
let readVersion = 0;
let disposed = false;
let unconfirmed = false;

async function refresh() {
  if (reading.value || saving.value) return;
  const version = ++readVersion;
  reading.value = true;
  try {
    const next = await api<AIOverview>('ai');
    if (version !== readVersion) return;
    overview.value = next;
    readError.value = '';
  } catch (cause) {
    if (version !== readVersion) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else readError.value = cause instanceof Error ? cause.message : '设置与预算读取失败';
  } finally {
    if (version === readVersion) reading.value = false;
  }
}

const writes = useSettingsWriteQueue(async () => {
  const change = draft.value;
  const saved = overview.value?.settings;
  if (!change || !saved || saveError.value) return;
  if (!unconfirmed && change.enabled === saved.enabled && change.automatic === saved.automatic) {
    draft.value = undefined;
    return;
  }
  ++readVersion;
  reading.value = false;
  saving.value = true;
  try {
    const result = await api<AISettings>('ai/settings', 'PUT', change);
    if (disposed || !overview.value) return;
    overview.value.settings = result;
    if (draft.value === change) draft.value = undefined;
    unconfirmed = false;
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      unconfirmed = !(cause instanceof ApiError && cause.status < 500);
      if (draft.value === change)
        saveError.value = cause instanceof Error ? cause.message : '保存失败';
    }
    return;
  } finally {
    saving.value = false;
  }
  void refresh();
});

function reviewed(pricing: AIPrice) {
  if (!overview.value) return;
  ++readVersion;
  reading.value = false;
  Object.assign(overview.value, {
    pricing,
    configured: true,
    price_version: pricing.peak.version,
    prices_valid_until: pricing.prices_valid_until,
  });
  void refresh();
}

function edit(key: keyof AISettings, value: boolean) {
  if (!settings.value) return;
  draft.value = { ...settings.value, [key]: value };
  saveError.value = '';
  writes.schedule();
}
function retrySave() {
  saveError.value = '';
  writes.retry();
}
onMounted(refresh);
useCalendarRefresh(() => void refresh());
onUnmounted(() => {
  disposed = true;
  ++readVersion;
});
</script>

<template>
  <ReaderRetryMessage v-if="readError" :message="readError" @retry="refresh" />
  <p v-if="!overview && reading" role="status" class="settings-hint">正在读取设置与预算…</p>
  <div v-if="overview && settings" class="ai-settings-layout">
    <div>
      <section class="appearance-section" aria-label="解读范围">
        <h2>解读范围</h2>
        <VarCard variant="filled">
          <VarCell
            title="启用 AI 解读"
            title-class="appearance-row-title"
            border
            description="开启后可在报道详情手动请求解读。暂停会保留队列，已发出的请求可能完成。"
          >
            <template #extra>
              <VarSwitch
                :model-value="settings.enabled"
                aria-label="启用 AI 解读"
                :disabled="!overview.configured && !settings.enabled"
                :aria-disabled="!overview.configured && !settings.enabled"
                @update:model-value="edit('enabled', $event)"
              />
            </template>
          </VarCell>
          <VarCell
            title="自动解读新的重要报道"
            title-class="appearance-row-title"
            description="启用 AI 解读后，仅处理新入库且规则判为重要的报道，历史补采除外。"
          >
            <template #extra>
              <VarSwitch
                :model-value="settings.automatic"
                aria-label="自动解读新的重要报道"
                @update:model-value="edit('automatic', $event)"
              />
            </template>
          </VarCell>
        </VarCard>
        <ReaderRetryMessage
          v-if="saveError"
          :message="'解读设置尚未保存。' + saveError"
          @retry="retrySave"
        />
      </section>
      <section class="appearance-section" aria-label="模型与价格">
        <h2>模型与价格</h2>
        <VarAlert
          v-if="overview.pricing?.state === 'expired'"
          type="warning"
          variant="tonal"
          role="alert"
        >
          价格复核已到期，AI 调用已暂停。复核后按原开关设置恢复。
        </VarAlert>
        <VarAlert
          v-else-if="overview.pricing?.state === 'due'"
          type="warning"
          variant="tonal"
          role="status"
        >
          请在 {{ overview.prices_valid_until }} 北京时间零点前复核价格，以免 AI 调用暂停。
        </VarAlert>
        <VarAlert v-else-if="!overview.configured" type="warning" variant="tonal" role="note">
          服务端密钥或价格配置未就绪，请在服务器终端配置后刷新。
        </VarAlert>
        <VarCard variant="filled">
          <dl class="ai-values">
            <dt>模型</dt>
            <dd>{{ overview.model || '未配置' }}</dd>
            <dt>价格版本</dt>
            <dd>{{ overview.price_version || '未配置' }}</dd>
            <dt>价格复核截止</dt>
            <dd>{{ overview.prices_valid_until || '未配置' }}</dd>
          </dl>
          <AIPriceReview
            v-if="overview.pricing"
            :price="overview.pricing"
            @saved="reviewed"
            @refresh="refresh"
            @expired="emit('expired')"
          />
          <p v-else class="settings-hint">到期后暂停模型调用。</p>
        </VarCard>
      </section>
    </div>
    <div>
      <section class="appearance-section" aria-label="本月预算">
        <div class="budget-heading">
          <h2>本月预算</h2>
          <VarButton
            size="small"
            text
            type="primary"
            :loading="reading"
            :disabled="saving"
            @click="refresh"
          >
            <VarIcon name="refresh" aria-hidden="true" />刷新用量
          </VarButton>
        </div>
        <VarCard variant="filled">
          <div class="budget-balance">
            <span>{{ overview.month }} · 北京时间</span>
            <strong><span>本月可用</span> {{ yuan(overview.remaining_nano) }}</strong>
          </div>
          <dl class="ai-values">
            <dt>月预算</dt>
            <dd>{{ yuan(overview.budget_nano) }}</dd>
            <dt>已知用量估算</dt>
            <dd>{{ yuan(overview.estimated_nano) }}</dd>
            <dt>调用预留 / 用量未结</dt>
            <dd>{{ yuan(overview.reserved_nano) }}</dd>
            <dt>其中：历史探测占用</dt>
            <dd>{{ yuan(overview.probe_nano) }}</dd>
            <dt>等待与进行中的任务</dt>
            <dd>{{ overview.queued }} 项</dd>
          </dl>
          <ReportCollapse v-model="showBudgetRules" title="预算如何计算" icon="information-outline">
            按配置价格和返回用量估算，包含历史探测费用。费用未确认时保留预留，避免重复调用。实际扣费以账户账单为准。
          </ReportCollapse>
        </VarCard>
        <VarAlert
          v-if="overview.not_before > Date.now() / 1000"
          type="warning"
          variant="tonal"
          role="note"
        >
          模型调用暂缓至 {{ newsTime(overview.not_before) }}（北京时间），报道采集继续运行。
        </VarAlert>
      </section>
      <AIPriceReminders v-if="overview.pricing" @expired="emit('expired')" />
    </div>
  </div>
</template>

<style scoped>
.ai-settings-layout {
  display: grid;
}

.ai-settings-layout .var-alert {
  margin-block: 8px;
}

.ai-values {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto);
  gap: 12px 16px;
  margin: 0;
  padding: 16px 18px;
  font-size: 14px;
}

.ai-values dt,
.budget-balance > span {
  color: var(--color-on-surface-variant);
}

.ai-values dd {
  margin: 0;
  overflow-wrap: anywhere;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.budget-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.budget-heading h2 {
  margin-bottom: 0;
}

.budget-heading .var-icon {
  margin-inline-end: 4px;
}

.budget-balance {
  display: grid;
  gap: 6px;
  margin-inline: 18px;
  padding-block: 16px;
  border-bottom: 1px solid var(--color-outline-variant);
}

.budget-balance > span {
  font-size: 14px;
}

.budget-balance strong {
  font-size: 26px;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

.budget-balance strong span {
  font-size: 16px;
}

@media (width >= 850px) {
  .ai-settings-layout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 16px;
  }

  .ai-settings-layout > :first-child > section:first-child h2 {
    display: flex;
    align-items: center;
    min-height: 28px;
  }
}
</style>
