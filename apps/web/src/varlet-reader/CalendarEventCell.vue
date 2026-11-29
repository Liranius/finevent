<script setup lang="ts">
import { Cell as VarCell } from '@varlet/ui';

import { eventSummary, type CalendarEvent } from '../calendar';

defineProps<{ event: CalendarEvent; description?: string }>();
</script>
<template>
  <VarCell icon="calendar-month-outline" :description="description" ripple>
    <strong :class="{ 'calendar-cancelled': event.status === 'cancelled' }">{{
      event.title
    }}</strong>
    <div class="calendar-event-caption">{{ eventSummary(event) }}</div>
  </VarCell>
</template>
