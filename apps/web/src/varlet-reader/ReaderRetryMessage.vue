<script setup lang="ts">
import { computed } from 'vue';

import ReportInlineAction from './ReportInlineAction.vue';

const props = defineProps<{ message: string }>();
defineEmits<{ retry: [event: MouseEvent] }>();
const text = computed(() => {
  const index = props.message.lastIndexOf('重试');
  return index < 0
    ? { before: props.message.replace(/[。，！？]+$/u, '') + '，请', after: '。' }
    : { before: props.message.slice(0, index), after: props.message.slice(index + '重试'.length) };
});
</script>

<template>
  <div role="alert">
    {{ text.before
    }}<ReportInlineAction class="reader-retry" @activate="$emit('retry', $event)"
      >重试</ReportInlineAction
    >{{ text.after }}
  </div>
</template>

<style scoped>
.reader-retry {
  position: relative;
  font-size: inherit;
}

@media (pointer: coarse) {
  .reader-retry::after {
    content: '';
    position: absolute;
    inset: 50% -4px auto;
    min-width: 44px;
    min-height: 44px;
    transform: translateY(-50%);
  }
}
</style>
