<script setup lang="ts">
import { Alert as VarAlert, Button as VarButton } from '@varlet/ui';
import { computed, ref } from 'vue';

import type { CalendarEvent, EventDetail } from '../calendar';
import CalendarEventForm from './CalendarEventForm.vue';
import ReportPanel from './ReportPanel.vue';

const props = defineProps<{
  show: boolean;
  edit?: boolean;
  event?: CalendarEvent;
  day?: string;
  readError?: string;
}>();
const editing = computed(() => props.edit || !!props.event);
const emit = defineEmits<{
  back: [];
  retry: [];
  saved: [CalendarEvent];
  refreshed: [EventDetail];
  expired: [];
}>();
const busy = ref(false);
</script>

<template>
  <ReportPanel
    :show="show"
    :title="editing ? '编辑事件' : '补录事件'"
    :step="editing ? 'edit-event' : 'new-event'"
    :ready="!editing || !!event || !!readError"
    :busy="busy"
    @back="emit('back')"
  >
    <VarAlert v-if="readError" type="warning" variant="tonal">
      {{ readError }} <VarButton size="small" text @click="emit('retry')">重试</VarButton>
    </VarAlert>
    <p v-else-if="editing && !event" role="status">正在读取事件…</p>
    <CalendarEventForm
      v-else
      v-model:busy="busy"
      :show="show"
      :event="event"
      :day="day"
      @back="emit('back')"
      @saved="emit('saved', $event)"
      @refreshed="emit('refreshed', $event)"
      @expired="emit('expired')"
    />
  </ReportPanel>
</template>
