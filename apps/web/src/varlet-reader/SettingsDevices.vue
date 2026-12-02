<script setup lang="ts">
import {
  Card as VarCard,
  Checkbox as VarCheckbox,
  CheckboxGroup as VarCheckboxGroup,
} from '@varlet/ui';
import { computed } from 'vue';

import type { Device } from '../api';

const props = defineProps<{ devices: Device[]; selected: number[]; limit?: number }>();
const emit = defineEmits<{
  'update:selected': [ids: number[]];
}>();
const activeDevices = computed(() => props.devices.filter((device) => device.active));
</script>

<template>
  <section class="appearance-section" aria-label="接收设备">
    <h2>接收设备</h2>
    <VarCard variant="filled">
      <VarCheckboxGroup
        v-if="activeDevices.length"
        :model-value="selected"
        class="push-choices"
        @update:model-value="emit('update:selected', $event)"
      >
        <VarCheckbox v-for="device in activeDevices" :key="device.id" :checked-value="device.id">
          {{ device.label }}
        </VarCheckbox>
      </VarCheckboxGroup>
      <p v-if="!activeDevices.length" class="settings-hint" role="status">
        暂无可用设备。可在下方「其他」中的「通知设备管理」连接设备。
      </p>
      <p
        v-else-if="!activeDevices.some((device) => selected.includes(device.id))"
        class="settings-hint"
        role="status"
      >
        至少勾选一台设备接收通知。
      </p>
      <p v-else-if="limit && selected.length > limit" class="settings-hint" role="status">
        最多可以选择 {{ limit }} 台接收设备。
      </p>
    </VarCard>
  </section>
</template>
