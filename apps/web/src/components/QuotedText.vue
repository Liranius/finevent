<script setup lang="ts">
import { computed } from 'vue';
const props = defineProps<{ text: string; quote: string }>();
const start = computed(() => (props.quote ? props.text.indexOf(props.quote) : -1));
</script>
<template>
  <template v-if="start >= 0"
    >{{ text.slice(0, start) }}<mark tabindex="-1">{{ quote }}</mark
    ><slot />{{ text.slice(start + quote.length) }}</template
  ><template v-else>{{ text }}</template>
</template>
