<script setup lang="ts">
import { Card as VarCard, Checkbox as VarCheckbox } from '@varlet/ui';
import { onMounted, ref } from 'vue';

import type { AIPriceStatus } from '../ai';
import { api, ApiError } from '../api';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import { useCalendarRefresh } from './use-calendar-refresh';

const emit = defineEmits<{ expired: [] }>();
const devices = ref<AIPriceStatus['devices']>();
const busy = ref(false);
const error = ref('');
let request = 0;
let retry = load;
async function load() {
  if (busy.value) return;
  const id = ++request;
  try {
    const result = await api<AIPriceStatus>('ai/pricing');
    if (id !== request) return;
    devices.value = result.devices;
    error.value = '';
  } catch (cause) {
    if (id !== request) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      error.value = '接收设备读取失败';
      retry = load;
    }
  }
}
async function select(device: AIPriceStatus['devices'][number], selected: boolean) {
  if (busy.value) return;
  ++request;
  busy.value = true;
  error.value = '';
  try {
    await api('ai/price-reminders/' + device.id, 'PUT', { selected });
    device.selected = Number(selected);
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      retry =
        cause instanceof ApiError && cause.status === 409 ? load : () => select(device, selected);
      error.value = cause instanceof Error ? cause.message : '提醒设置保存失败';
    }
  } finally {
    busy.value = false;
  }
}
onMounted(load);
useCalendarRefresh(() => {
  if (!error.value) void load();
});
</script>
<template>
  <section class="appearance-section" aria-label="价格复核提醒">
    <h2>价格复核提醒</h2>
    <VarCard variant="filled">
      <p class="settings-hint">
        截止前 7 天，设置页会显示提醒。勾选设备后，每台另收一次推送，解读关闭时也会提醒。
      </p>
      <div v-if="devices?.length" class="push-choices">
        <VarCheckbox
          v-for="device in devices"
          :key="device.id"
          :model-value="!!device.selected"
          :disabled="busy"
          @update:model-value="select(device, Boolean($event))"
          >{{ device.label }}</VarCheckbox
        >
      </div>
      <p v-else-if="devices" class="settings-hint">
        暂无可用设备。请先在设置的「通知设备管理」连接设备。
      </p>
      <ReaderRetryMessage v-if="error" :message="error" @retry="retry()" />
    </VarCard>
  </section>
</template>
