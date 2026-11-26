<script setup lang="ts">
import { Icon as VarIcon, Tooltip as VarTooltip } from '@varlet/ui';
import { ref, useId } from 'vue';

defineProps<{ label: string }>();
const shown = ref(false);
const description = useId();
function dismiss(event: KeyboardEvent) {
  if (!shown.value) return;
  event.stopPropagation();
  shown.value = false;
}
</script>
<template>
  <VarTooltip
    v-model:show="shown"
    trigger="click"
    placement="bottom-start"
    type="info"
    :teleport="false"
    close-on-click-reference
  >
    <button
      class="record-help"
      type="button"
      :aria-label="label"
      :aria-expanded="shown"
      :aria-describedby="shown ? description : undefined"
      @keydown.esc="dismiss"
      @blur="shown = false"
    >
      <VarIcon name="help-circle-outline" :size="18" aria-hidden="true" />
    </button>
    <template #content
      ><div :id="description"><slot /></div
    ></template>
  </VarTooltip>
</template>
