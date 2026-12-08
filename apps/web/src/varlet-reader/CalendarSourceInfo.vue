<script setup lang="ts">
import { Alert as VarAlert, Link as VarLink } from '@varlet/ui';
import { computed } from 'vue';

import { reviewedTime, type CalendarEvent } from '../calendar';
import { safeNewsURL } from '../news';

const props = defineProps<{ event: CalendarEvent; historical?: boolean }>();
const provenance = computed(() => props.event.provenance);
const authority = computed(() => safeNewsURL(provenance.value?.authority_url ?? null));
const snapshotURL = computed(() => {
  const id = provenance.value?.snapshot_id;
  return id ? '/finevent/api/v1/calendar-snapshots/' + encodeURIComponent(id) : '';
});
const originalTime = computed(() => {
  const { start, end } = props.event;
  return [start, ...(end && end !== start ? [end] : [])]
    .map((value) => value.replace('T', ' '))
    .join(' 至 ');
});
</script>
<template>
  <section class="calendar-source-info" aria-label="事件来源信息">
    <p>原始时区 {{ event.timezone || '未知' }}</p>
    <p>{{ event.precision === 'date' ? '原始日期' : '原始时间' }} {{ originalTime }}</p>
    <template v-if="provenance?.mode === 'snapshot'">
      <p>快照采集 {{ reviewedTime(provenance.retrieved_at) }} · 北京时间</p>
      <p>人工核对 {{ reviewedTime(provenance.reviewed_at) }} · 北京时间</p>
      <VarAlert type="warning" variant="tonal"
        >核对后的改期尚未自动确认，请以官方最新公告为准。</VarAlert
      >
      <VarLink v-if="snapshotURL" type="primary" :href="snapshotURL" download>
        {{ provenance.format === 'release-table' ? '下载核对时的事件摘录' : '下载核对时的原文' }}
      </VarLink>
    </template>
    <template v-else-if="provenance?.mode === 'upload'">
      <p>ICS 导入 {{ reviewedTime(provenance.reviewed_at) }} · 北京时间</p>
      <VarLink v-if="snapshotURL" type="primary" :href="snapshotURL" download>
        {{ historical ? '下载此版本的 ICS' : '下载已导入的 ICS' }}
      </VarLink>
    </template>
    <p v-else-if="provenance?.mode === 'supplement'">
      补充来源只覆盖部分事件，请向发布机构核对最新安排。
    </p>
    <VarLink
      v-if="authority"
      type="primary"
      :href="authority"
      tabindex="0"
      target="_blank"
      rel="noopener noreferrer"
    >
      前往发布机构核对
    </VarLink>
  </section>
</template>
<style scoped>
.calendar-source-info {
  display: grid;
  gap: 0.35rem;
  justify-items: start;
  margin-block: 1rem;
  overflow-wrap: anywhere;
  font-size: 0.875rem;
}

.calendar-source-info p {
  margin: 0;
}
</style>
