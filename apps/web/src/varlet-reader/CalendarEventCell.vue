<script setup lang="ts">
import { Cell as VarCell, Chip as VarChip } from '@varlet/ui';

import { eventSummary, type CalendarEvent } from '../calendar';

defineProps<{ event: CalendarEvent; description?: string; important?: boolean }>();
</script>
<template>
  <VarCell icon="calendar-month-outline" :description="description" ripple>
    <VarChip v-if="important" class="calendar-event-importance" type="primary" size="small">
      重要
    </VarChip>
    <strong :class="{ 'calendar-cancelled': event.status === 'cancelled' }">{{
      event.title
    }}</strong>
    <div class="calendar-event-caption">{{ eventSummary(event) }}</div>
  </VarCell>
</template>

<style scoped>
.calendar-event-importance {
  margin-inline-end: 0.25em;
}
</style>
