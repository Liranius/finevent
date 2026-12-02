<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Icon as VarIcon,
  Ripple as vRipple,
  Snackbar,
  Tab as VarTab,
  Tabs as VarTabs,
} from '@varlet/ui';
import { computed, h, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError, deliveryState, type Status } from '../api';
import { newsTime } from '../news';
import DiagnosticReadings from './DiagnosticReadings.vue';
import PilotSearchSelect from './PilotSearchSelect.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const route = useRoute();
const router = useRouter();
const history = router.options.history;
const tabs = [
  { id: 'push', label: '通知送达' },
  { id: 'sources', label: '采集时效' },
  { id: 'resources', label: '资源共存' },
] as const;
const scenarios = [
  { value: 'foreground', label: '前台打开' },
  { value: 'background', label: '切到后台' },
  { value: 'locked', label: '手机锁屏' },
  { value: 'network_switch', label: '切换网络' },
  { value: 'reconnect', label: '断网后恢复' },
];
const delays = [0, 30, 60, 120].map((seconds) => ({
  value: String(seconds),
  label: seconds ? seconds + ' 秒' : '立即',
}));
const stamps = [
  { key: 'accepted_at', label: '服务接受' },
  { key: 'received_at', label: '设备接收' },
  { key: 'clicked_at', label: '点击' },
] as const;
const tab = computed(() => String(route.params.tab));
const data = ref<Status>();
const requestedDelivery = computed(() => {
  const id = route.query.delivery;
  return data.value && tab.value === 'push' && typeof id === 'string' && /^[1-9]\d*$/.test(id)
    ? id
    : '';
});
const missingDelivery = computed(
  () =>
    requestedDelivery.value &&
    !data.value?.deliveries.some((item) => String(item.id) === requestedDelivery.value),
);
watch(
  requestedDelivery,
  (id) => {
    if (!id) return;
    const target =
      document.getElementById('delivery-' + id) ?? document.getElementById('diagnostic-deliveries');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  },
  { flush: 'post' },
);
const reading = ref(false);
const pending = ref(false);
const readError = ref('');
const actionError = ref('');
const errorRecord = ref<number>();
const device = ref(
  typeof history.state.diagnosticDevice === 'string' ? history.state.diagnosticDevice : '',
);
const scenario = ref(
  typeof history.state.diagnosticScenario === 'string'
    ? history.state.diagnosticScenario
    : 'locked',
);
const delay = ref(
  typeof history.state.diagnosticDelay === 'string' ? history.state.diagnosticDelay : '30',
);
const devices = computed(() =>
  (data.value?.devices ?? [])
    .filter((d) => d.active)
    .map((d) => ({ value: String(d.id), label: d.label })),
);
let revision = 0;
let disposed = false;

function state() {
  return {
    diagnosticDevice: device.value,
    diagnosticScenario: scenario.value,
    diagnosticDelay: delay.value,
    reportView: history.state.reportView,
    calendarReader: history.state.calendarReader,
    verificationIndex: history.state.verificationIndex,
  };
}
function changeTab(id: string | number) {
  if (id === tab.value) return;
  const current = state();
  history.replace(route.fullPath, current);
  void router.push({ name: 'verification', params: { tab: id }, state: current });
}
function tabKey(event: KeyboardEvent, index: number) {
  const next = {
    ArrowRight: (index + 1) % tabs.length,
    ArrowLeft: (index + tabs.length - 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
    Enter: index,
    ' ': index,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  const id = tabs[next]!.id;
  changeTab(id);
  document.getElementById('diagnostic-tab-' + id)?.focus();
}
function follow(event: MouseEvent, name: string) {
  const link = event.currentTarget as HTMLElement;
  history.replace(route.fullPath, {
    ...state(),
    diagnosticFocus: link.id,
    diagnosticScroll: link.closest('.reader-scroll')?.scrollTop ?? 0,
  });
  void router.push({
    name,
    state: {
      linkedFrom: route.fullPath,
      reportView: history.state.reportView,
      calendarReader: history.state.calendarReader,
    },
  });
}
async function load() {
  if (reading.value || pending.value) return;
  const request = ++revision;
  reading.value = true;
  try {
    const result = await api<Status>('status');
    if (revision !== request) return;
    const retryFocused = document
      .getElementById('diagnostic-read-error')
      ?.contains(document.activeElement);
    data.value = result;
    if (!devices.value.some((option) => option.value === device.value)) device.value = '';
    readError.value = '';
    await nextTick();
    if (revision !== request) return;
    if (typeof history.state.diagnosticFocus === 'string') {
      const link = document.getElementById(history.state.diagnosticFocus);
      const port = link?.closest('.reader-scroll');
      if (
        link &&
        port &&
        (document.activeElement === document.body || port.querySelector('h1:focus'))
      ) {
        port.scrollTop = Number(history.state.diagnosticScroll) || 0;
        link.focus({ preventScroll: true });
      }
      history.replace(route.fullPath, { diagnosticFocus: null });
    } else if (retryFocused && document.activeElement === document.body)
      document.getElementById('diagnostic-refresh')?.focus();
  } catch (cause) {
    if (revision !== request) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else readError.value = cause instanceof Error ? cause.message : '暂时无法读取诊断记录';
  } finally {
    if (revision === request) reading.value = false;
  }
}
async function write(operation: () => Promise<string>, id?: number) {
  if (pending.value) return;
  ++revision;
  reading.value = false;
  pending.value = true;
  actionError.value = '';
  errorRecord.value = id;
  try {
    const message = await operation();
    if (disposed) return;
    Snackbar({ content: () => h('span', { role: 'status' }, message), position: 'bottom' });
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) {
      emit('expired');
      return;
    }
    actionError.value = cause instanceof Error ? cause.message : '操作失败，请重新操作。';
  } finally {
    pending.value = false;
  }
  if (!disposed) await load();
}
function send() {
  if (!devices.value.some((option) => option.value === device.value)) return;
  void write(async () => {
    const result = await api<{ due: number }>('push/tests', 'POST', {
      device_id: Number(device.value),
      scenario: scenario.value,
      delay_seconds: Number(delay.value),
    });
    return '测试提醒已排队，计划发送时间为 ' + newsTime(result.due) + '。';
  });
}
function observe(id: number, result: 'seen' | 'not_seen') {
  void write(async () => {
    await api('push/results/' + id, 'POST', { result });
    return '实际观察结果已保存。';
  }, id);
}
onMounted(load);
useCalendarRefresh(() => void load());
onUnmounted(() => {
  disposed = true;
  ++revision;
});
</script>

<template>
  <VarTabs
    :active="tab"
    role="tablist"
    aria-label="验证项目"
    class="diagnostic-tabs"
    @update:active="changeTab"
  >
    <VarTab
      v-for="(view, index) in tabs"
      :id="'diagnostic-tab-' + view.id"
      :key="view.id"
      :name="view.id"
      role="tab"
      :tabindex="tab === view.id ? 0 : -1"
      :aria-selected="tab === view.id"
      :aria-controls="tab === view.id ? 'diagnostic-panel' : undefined"
      @keydown="tabKey($event, index)"
      >{{ view.label }}</VarTab
    >
  </VarTabs>
  <div class="history-toolbar diagnostic-toolbar">
    <span class="byline">{{
      data ? '最近刷新 ' + newsTime(data.server_time) + ' · 北京时间' : ''
    }}</span>
    <VarButton
      id="diagnostic-refresh"
      text
      size="small"
      type="primary"
      :aria-disabled="reading || pending"
      :aria-busy="reading"
      @click="load"
      ><VarIcon name="refresh" aria-hidden="true" />刷新记录</VarButton
    >
  </div>
  <ReaderRetryMessage
    v-if="readError"
    id="diagnostic-read-error"
    :message="readError"
    @retry="load"
  />
  <p v-if="!data && reading" role="status">正在读取诊断记录…</p>
  <section
    v-if="data"
    id="diagnostic-panel"
    role="tabpanel"
    :aria-labelledby="'diagnostic-tab-' + tab"
  >
    <template v-if="tab === 'push'">
      <section class="appearance-section" aria-label="发送测试提醒">
        <h2>发送测试提醒</h2>
        <VarCard variant="filled">
          <form class="diagnostic-form" @submit.prevent="send">
            <PilotSearchSelect
              v-model="device"
              label="接收设备"
              :options="devices"
              :disabled="pending || !devices.length"
            />
            <PilotSearchSelect
              v-model="scenario"
              label="测试场景"
              :options="scenarios"
              :disabled="pending"
            />
            <PilotSearchSelect
              v-model="delay"
              label="发送延迟"
              :options="delays"
              :disabled="pending"
            />
            <p class="diagnostic-hint">
              {{
                devices.length
                  ? '消息有效期为 5 分钟。请按所选场景操作设备，再记录实际显示结果。'
                  : '暂无可用设备，可在「通知设备管理」连接或启用设备。'
              }}
            </p>
            <p v-if="actionError && errorRecord === undefined" role="alert">{{ actionError }}</p>
            <VarButton
              native-type="submit"
              type="primary"
              size="small"
              :disabled="!device"
              :aria-disabled="pending || !device"
              :aria-busy="pending && errorRecord === undefined"
              ><VarIcon name="bell-outline" aria-hidden="true" />发送测试提醒</VarButton
            >
          </form>
        </VarCard>
      </section>
      <section class="appearance-section" aria-label="送达记录">
        <h2 id="diagnostic-deliveries" tabindex="-1">送达记录</h2>
        <p v-if="missingDelivery" role="status">这条测试提醒已不在最近的送达记录中。</p>
        <p v-if="!data.deliveries.length">暂无测试提醒。</p>
        <ol v-else class="delivery-list">
          <li
            v-for="(item, i) in data.deliveries"
            :id="'delivery-' + item.id"
            :key="item.id"
            tabindex="-1"
          >
            <VarCell :border="i < data.deliveries.length - 1">
              <div class="delivery-meta">
                <strong>{{ item.label }} · #{{ item.id }}</strong
                ><span>{{ item.status === 'cancelled' ? '已取消' : deliveryState(item) }}</span>
              </div>
              <p>
                {{ scenarios.find((s) => s.value === item.scenario)?.label ?? item.scenario }} ·
                计划 {{ newsTime(item.due) }}
              </p>
              <dl class="delivery-times">
                <div>
                  <dt>排队</dt>
                  <dd>已排队</dd>
                </div>
                <div v-for="stamp in stamps" :key="stamp.key">
                  <dt>{{ stamp.label }}</dt>
                  <dd>{{ item[stamp.key] ? newsTime(item[stamp.key]) : '—' }}</dd>
                </div>
              </dl>
              <p v-if="item.error" class="delivery-error">{{ item.error }}</p>
              <div class="observation">
                <span
                  >实际显示 ·
                  {{
                    item.manual_result === 'seen'
                      ? '已看到通知'
                      : item.manual_result === 'not_seen'
                        ? '未看到通知'
                        : '待记录'
                  }}</span
                >
                <VarButton
                  text
                  size="small"
                  :aria-disabled="pending"
                  :aria-label="'记录第 ' + item.id + ' 条已看到通知'"
                  @click="observe(item.id, 'seen')"
                  >已看到</VarButton
                >
                <VarButton
                  text
                  size="small"
                  :aria-disabled="pending"
                  :aria-label="'记录第 ' + item.id + ' 条未看到通知'"
                  @click="observe(item.id, 'not_seen')"
                  >未看到</VarButton
                >
              </div>
              <p v-if="actionError && errorRecord === item.id" role="alert">{{ actionError }}</p>
            </VarCell>
          </li>
        </ol>
      </section>
    </template>
    <DiagnosticReadings v-else :tab="tab" :status="data" />
    <section v-if="tab !== 'resources'" class="appearance-section" aria-label="其他">
      <h2>其他</h2>
      <VarCard variant="filled">
        <a
          v-if="tab === 'push'"
          id="diagnostic-devices"
          v-ripple
          class="settings-entry records-link"
          :href="router.resolve({ name: 'notification-devices' }).href"
          @click.left.exact.prevent="follow($event, 'notification-devices')"
          ><VarCell title="通知设备管理"
        /></a>
        <a
          v-else
          id="diagnostic-channels"
          v-ripple
          class="settings-entry records-link"
          :href="router.resolve({ name: 'news-channels' }).href"
          @click.left.exact.prevent="follow($event, 'news-channels')"
          ><VarCell title="采集通道状态"
        /></a>
      </VarCard>
    </section>
  </section>
</template>

<style scoped>
.diagnostic-tabs [role='tab'] {
  flex: 1;
}

.diagnostic-toolbar {
  margin-top: 12px;
}

.diagnostic-form {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  align-items: center;
  padding: 14px 18px;

  --field-decorator-filled-background-color: var(--color-surface-container-highest);
  --select-label-font-size: 14px;
  --field-decorator-placeholder-size: 14px;
}

.diagnostic-form > p {
  grid-column: 1 / -1;
  margin: 0;
}

.diagnostic-form > button {
  justify-self: start;
  grid-column: 1 / -1;
}

.diagnostic-hint,
.observation {
  font-size: 14px;
  color: var(--color-on-surface-variant);
}

.observation {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-top: 6px;
}

.diagnostic-form .var-icon,
.diagnostic-toolbar .var-icon {
  margin-inline-end: 4px;
}

@media (width < 600px) {
  .diagnostic-form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .diagnostic-form > :first-child {
    grid-column: 1 / -1;
  }
}
</style>
