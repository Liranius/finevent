<script setup lang="ts">
import { eventOrigin, eventTime, states, type CalendarEvent } from '../calendar';
import { safeNewsURL } from '../news';
withDefaults(defineProps<{ event: CalendarEvent; sourceLabel?: string }>(), {
  sourceLabel: '日程原文',
});
</script>
<template>
  <p class="byline">
    {{ eventOrigin(event) }} · {{ states[event.status] }} · {{ eventTime(event) }} · 第
    {{ event.version }} 版
  </p>
  <p class="story-text">{{ event.evidence }}</p>
  <p v-if="event.fund_code">基金代码：{{ event.fund_code }}</p>
  <p v-if="event.conditions">限制条件：{{ event.conditions }}</p>
  <a
    v-if="safeNewsURL(event.url)"
    :href="safeNewsURL(event.url)"
    target="_blank"
    rel="noopener noreferrer"
    >{{ sourceLabel }}</a
  >
</template>
