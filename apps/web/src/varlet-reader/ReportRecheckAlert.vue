<script setup lang="ts">
import { Alert as VarAlert } from '@varlet/ui';
import { computed } from 'vue';

import ReportInlineAction from './ReportInlineAction.vue';

const props = defineProps<{ message: string; busy: boolean }>();
defineEmits<{ refresh: [] }>();
const text = computed(() => {
  const message = props.message || '报道或事件已有修订';
  const index = message.indexOf('刷新');
  return index < 0
    ? [message.replace(/[。，]+$/u, '') + '，请', '后重新核对。']
    : [message.slice(0, index), message.slice(index + 2)];
});
</script>

<template>
  <VarAlert type="warning" variant="tonal" role="alert" style="margin: 8px 0 12px">
    {{ text[0]
    }}<ReportInlineAction :disabled="busy" @activate="$emit('refresh')">刷新</ReportInlineAction
    >{{ text[1] }}
  </VarAlert>
</template>
