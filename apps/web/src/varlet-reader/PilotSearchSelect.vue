<script setup lang="ts">
import { Option as VarOption, Select as VarSelect } from '@varlet/ui';
import { ref } from 'vue';

const props = defineProps<{ label: string; options: { value: string; label: string }[] }>();
const value = defineModel<string>({ required: true });
const control = ref<InstanceType<typeof VarSelect>>();

function leaveField(event: FocusEvent) {
  // Options live in Varlet's popup. A fast move to another field can precede its close animation.
  const next = event.relatedTarget;
  if (next instanceof HTMLElement && next.dataset.searchOption !== props.label)
    control.value?.blur();
}
</script>

<template>
  <VarSelect
    ref="control"
    v-model="value"
    size="small"
    variant="filled"
    :placeholder="label"
    role="button"
    :aria-label="label + '，' + (options.find((option) => option.value === value)?.label ?? value)"
    @focusout="leaveField"
  >
    <VarOption
      v-for="option in options"
      :key="option.value"
      :label="option.label"
      :value="option.value"
      role="button"
      :aria-pressed="option.value === value"
      :data-search-option="label"
    />
  </VarSelect>
</template>
