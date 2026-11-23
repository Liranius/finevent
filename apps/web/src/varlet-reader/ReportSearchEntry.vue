<script setup lang="ts">
import ReportSearchField from './ReportSearchField.vue';

defineProps<{ label: string; keyword?: string }>();
defineEmits<{ open: [] }>();
</script>

<template>
  <div class="feed-search-control">
    <ReportSearchField :model-value="keyword ?? ''" :clearable="false" inert aria-hidden="true" />
    <button
      type="button"
      class="feed-search-trigger"
      :aria-label="label"
      @click="$emit('open')"
    ></button>
  </div>
</template>
