<script setup lang="ts">
import { ref } from 'vue';

import type { CalendarEvent, EventDetail } from '../calendar';
import CalendarEventForm from './CalendarEventForm.vue';
import ReportPanel from './ReportPanel.vue';

defineProps<{ show: boolean; event?: CalendarEvent; day?: string }>();
const emit = defineEmits<{
  back: [];
  saved: [CalendarEvent];
  refreshed: [EventDetail];
  expired: [];
}>();
const busy = ref(false);
</script>

<template>
  <ReportPanel
    :show="show"
    :title="event ? '编辑事件' : '补录事件'"
    :step="event ? 'edit-event' : 'new-event'"
    :busy="busy"
    @back="emit('back')"
  >
    <CalendarEventForm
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
