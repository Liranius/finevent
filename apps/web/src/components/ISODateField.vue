<script setup lang="ts">
import { mdiCalendarMonthOutline } from '@mdi/js';
import { VIcon, VTextField } from 'vuetify/components';

import { isISODay } from '../calendar';

defineProps<{ label: string }>();
const day = defineModel<string>({ required: true });

function pick(event: Event) {
  day.value = (event.currentTarget as HTMLInputElement).value;
}

function openPicker(event: Event) {
  (event.currentTarget as HTMLInputElement).showPicker?.();
}
</script>

<template>
  <VTextField
    v-model="day"
    :aria-label="label"
    placeholder="YYYY-MM-DD"
    maxlength="10"
    required
    variant="outlined"
    density="comfortable"
    hide-details
  >
    <template #append-inner>
      <span class="date-picker-trigger">
        <VIcon :icon="mdiCalendarMonthOutline" size="20" />
        <input
          type="date"
          :aria-label="'选择' + label"
          :value="isISODay(day) ? day : ''"
          @change="pick"
          @click.stop="openPicker"
          @keydown.enter.prevent="openPicker"
          @keydown.space.prevent="openPicker"
        />
      </span>
    </template>
  </VTextField>
</template>
