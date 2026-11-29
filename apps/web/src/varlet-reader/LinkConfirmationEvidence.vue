<script setup lang="ts">
import { Divider as VarDivider } from '@varlet/ui';

import type { CalendarLink } from '../calendar-links';
import { newsTime } from '../news';
import LinkedEventInfo from './LinkedEventInfo.vue';

defineProps<{ link: CalendarLink }>();
</script>
<template>
  <p class="byline">确认时间 · {{ newsTime(link.confirmed_at) }}</p>
  <p class="byline">报道第 {{ link.news_snapshot.version }} 版 · {{ link.news_snapshot.title }}</p>
  <p class="story-text">{{ link.news_snapshot.content || '来源未提供正文' }}</p>
  <VarDivider />
  <h3>{{ link.event_snapshot.title }}</h3>
  <LinkedEventInfo :event="link.event_snapshot" source-label="确认时的事件原文" />
  <p>人工依据：{{ link.note }}</p>
</template>
