<script setup lang="ts">
import ReportSearchField from './ReportSearchField.vue';

defineProps<{ label: string; keyword?: string; desktop?: boolean }>();
defineEmits<{ open: [] }>();
</script>

<template>
  <div class="feed-search-control">
    <ReportSearchField
      :model-value="keyword ?? ''"
      :desktop="desktop"
      :clearable="false"
      inert
      aria-hidden="true"
    />
    <button
      type="button"
      class="feed-search-trigger"
      :aria-label="label"
      aria-keyshortcuts="/"
      @click="$emit('open')"
    ></button>
  </div>
</template>
