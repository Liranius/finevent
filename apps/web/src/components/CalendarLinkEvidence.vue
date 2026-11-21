<script setup lang="ts">
import { eventTime, states } from '../calendar';
import { type CalendarLink } from '../calendar-links';
import SourceLink from './SourceLink.vue';
defineProps<{ link: CalendarLink }>();
</script>
<template>
  <p>报道第 {{ link.news_snapshot.version }} 版 · {{ link.news_snapshot.title }}</p>
  <p class="original-text">{{ link.news_snapshot.content || '来源未提供正文' }}</p>
  <p>
    日程第 {{ link.event_snapshot.version }} 版 · {{ link.event_snapshot.title }} ·
    {{ states[link.event_snapshot.status] }}
  </p>
  <p>{{ eventTime(link.event_snapshot) }}</p>
  <p class="original-text">{{ link.event_snapshot.evidence }}</p>
  <SourceLink :url="link.event_snapshot.url">确认时的日程原文</SourceLink>
</template>
