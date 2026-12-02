<script setup lang="ts">
import { Button as VarButton, Card as VarCard, Input as VarInput, Snackbar } from '@varlet/ui';
import { computed, h, nextTick, onMounted, onUnmounted, ref } from 'vue';

import { api, ApiError, type Device, type Status } from '../api';
import { browserSubscription, supportsBrowserPush } from '../browser-subscription';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const status = ref<Pick<Status, 'devices' | 'vapid_public_key'>>();
const devices = computed(() => status.value?.devices ?? []);
const readError = ref('');
let version = 0;
const controls = ref<HTMLElement>();
const name = ref('');
const pending = ref(false);
const progress = ref('');
const error = ref('');
const errorDevice = ref<number>();
const supported = supportsBrowserPush();
const available = computed(() => devices.value.filter((device) => device.active).length);
const summary = computed(() => {
  const inactive = devices.value.length - available.value;
  return inactive ? `${available.value} 台可用，${inactive} 台已停用` : `${available.value} 台可用`;
});
let disposed = false;
onUnmounted(() => {
  disposed = true;
  ++version;
});

async function load() {
  const current = ++version;
  try {
    const next = await api<Status>('status');
    if (current !== version) return;
    status.value = { devices: next.devices, vapid_public_key: next.vapid_public_key };
    readError.value = '';
  } catch (cause) {
    if (current !== version) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else readError.value = cause instanceof Error ? cause.message : '暂时无法读取设备列表。';
  }
}
onMounted(load);
useCalendarRefresh(() => {
  if (!pending.value) void load();
});

async function connect() {
  if (!status.value) return;
  const publicKey = status.value.vapid_public_key;
  const label = name.value.trim();
  const subscription = await browserSubscription(
    label,
    devices.value,
    () => publicKey,
    (phase) => {
      progress.value = phase;
    },
  );
  if (disposed) return;
  progress.value = '正在登记这台设备…';
  const { id } = await api<{ id: number }>('push/subscriptions', 'POST', {
    label,
    subscription: { endpoint: subscription.endpoint, keys: subscription.toJSON().keys },
  });
  if (disposed) return;
  status.value.devices = [
    { id, label, active: 1 },
    ...devices.value.filter((device) => device.id !== id),
  ];
  return '已连接' + label + '，可在接收设备中选择。';
}

async function change(device: Device, action: 'stop' | 'enable' | 'remove') {
  const path = 'push/subscriptions/' + device.id;
  if (action === 'stop') await api(path, 'DELETE');
  else await api(path, 'PUT', { action });
  if (disposed || !status.value) return;
  const reason = { stop: 'manual', enable: '', remove: 'removed' } as const;
  status.value.devices =
    action === 'remove'
      ? devices.value.filter((item) => item.id !== device.id)
      : devices.value.map((item) =>
          item.id === device.id
            ? { ...item, active: Number(action === 'enable'), inactive_reason: reason[action] }
            : item,
        );
  return (
    device.label +
    { stop: '已停止接收通知。', enable: '已重新启用。', remove: '已移出列表。' }[action]
  );
}

async function run(operation: () => Promise<string | undefined>, deviceId?: number) {
  if (pending.value) return;
  ++version;
  const wasFocused = controls.value?.contains(document.activeElement);
  pending.value = true;
  error.value = '';
  errorDevice.value = deviceId;
  try {
    const message = await operation();
    if (!disposed && message)
      Snackbar({ content: () => h('span', { role: 'status' }, message), position: 'bottom' });
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      error.value = cause instanceof Error ? cause.message : '设备设置失败，请重试。';
      if (cause instanceof ApiError && [404, 409].includes(cause.status)) void load();
    }
  } finally {
    progress.value = '';
    pending.value = false;
    await nextTick();
    if (wasFocused && document.activeElement === document.body) {
      const next = controls.value?.querySelector<HTMLElement>(
        deviceId ? `[data-device="${deviceId}"] button` : 'button[type="submit"]',
      );
      (
        next ??
        controls.value?.querySelector<HTMLElement>('.device-action button, input:not(:disabled)')
      )?.focus({ preventScroll: true });
    }
  }
}
</script>

<template>
  <div ref="controls" class="device-manager">
    <ReaderRetryMessage v-if="readError" :message="readError" @retry="load" />
    <p v-if="!status && !readError" role="status">正在读取通知设备…</p>
    <template v-if="status">
      <section class="appearance-section" aria-label="连接这台设备">
        <h2>连接这台设备</h2>
        <VarCard variant="filled">
          <div class="device-controls">
            <form class="device-connect" aria-label="连接这台设备" @submit.prevent="run(connect)">
              <VarInput
                v-model="name"
                size="small"
                variant="outlined"
                placeholder="设备名称"
                aria-label="设备名称"
                :maxlength="60"
                :disabled="pending"
              />
              <VarButton
                native-type="submit"
                type="primary"
                variant="tonal"
                :disabled="pending || !supported || !name.trim()"
                >连接这台设备</VarButton
              >
            </form>
            <p v-if="!supported" class="caption">
              当前环境无法连接通知，请使用支持 Web Push 的 HTTPS 浏览器。
            </p>
            <p v-if="progress" role="status">{{ progress }}</p>
            <p v-if="error && errorDevice === undefined" role="alert">{{ error }}</p>
          </div>
        </VarCard>
      </section>
      <section class="appearance-section" aria-label="已连接设备">
        <h2>已连接设备</h2>
        <VarCard variant="filled">
          <div class="device-controls">
            <p class="remove-note">{{ devices.length ? summary : '尚未连接任何设备。' }}</p>
            <p v-if="error && errorDevice !== undefined" role="alert">{{ error }}</p>
            <div
              v-for="device in devices"
              :key="device.id"
              :data-device="device.id"
              class="device-action"
            >
              <div class="device-label">
                {{ device.label }}
                <small v-if="!device.active">{{
                  device.inactive_reason === 'manual'
                    ? '已手动停用'
                    : device.inactive_reason === 'expired'
                      ? '订阅已失效，请在原设备重新连接'
                      : '已停用，请在原设备重新连接'
                }}</small>
              </div>
              <div class="device-buttons">
                <VarButton
                  v-if="device.active"
                  text
                  size="small"
                  :aria-label="'停用' + device.label"
                  :disabled="pending"
                  @click="run(() => change(device, 'stop'), device.id)"
                  >停用</VarButton
                >
                <template v-else>
                  <VarButton
                    v-if="device.inactive_reason === 'manual'"
                    text
                    size="small"
                    type="primary"
                    :aria-label="'重新启用' + device.label"
                    :disabled="pending"
                    @click="run(() => change(device, 'enable'), device.id)"
                    >重新启用</VarButton
                  >
                  <VarButton
                    text
                    size="small"
                    :aria-label="'移出列表：' + device.label"
                    :disabled="pending"
                    @click="run(() => change(device, 'remove'), device.id)"
                    >移出列表</VarButton
                  >
                </template>
              </div>
            </div>
            <p v-if="devices.some((device) => !device.active)" class="remove-note">
              移出设备会保留通知记录。如果它是唯一选中的接收设备，对应的推送或提醒将暂停。
            </p>
          </div>
        </VarCard>
      </section>
    </template>
  </div>
</template>

<style scoped>
.device-controls {
  container-type: inline-size;
  padding: 8px 18px 12px;
}

.device-manager button {
  min-height: 44px;
}

.device-connect {
  --input-input-font-size: 14px;
  --field-decorator-placeholder-size: 14px;

  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: 12px;
  align-items: center;
}

.device-connect > .var-input {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: 1 / span 2;
  min-width: 0;
}

.device-connect > button {
  grid-area: 1 / 2;
}

.device-action,
.device-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.device-action {
  justify-content: space-between;
  gap: 2px 8px;
  padding-block: 6px;
  border-block-start: 1px solid var(--color-outline-variant);
}

.device-label {
  overflow-wrap: anywhere;
}

.device-label small,
.remove-note {
  display: block;
  color: var(--color-on-surface-variant);
}

.remove-note {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.5;
}

@container (width < 265px) {
  .device-connect {
    grid-template-columns: 1fr;
    row-gap: 4px;
    margin-block-end: 8px;
  }

  .device-connect > button {
    grid-area: auto;
    justify-self: start;
  }
}
</style>
