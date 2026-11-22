<script setup lang="ts">
import { Icon as VarIcon } from '@varlet/ui';

defineProps<{ href: string }>();
</script>

<template>
  <a class="source-link" :href="href" target="_blank" rel="noopener noreferrer">
    <slot /><VarIcon class="source-direction" name="arrow-right" size="1em" aria-hidden="true" />
  </a>
</template>

<style scoped>
.source-link {
  display: inline-flex;
  align-items: center;
  gap: 0.2em;
}

.source-direction {
  rotate: -45deg;
}
</style>
