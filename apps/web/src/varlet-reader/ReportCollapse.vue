<script setup lang="ts">
import {
  Collapse as VarCollapse,
  CollapseItem as VarCollapseItem,
  Icon as VarIcon,
} from '@varlet/ui';
import { onMounted, ref } from 'vue';

const props = defineProps<{ title: string; icon: string }>();
const expanded = defineModel<boolean>({ required: true });
const label = ref<HTMLElement>();
onMounted(() => {
  // Varlet handles the header's clicks and aria-expanded. Add native button keyboard behavior.
  const header = label.value?.closest<HTMLElement>('[role="button"][aria-expanded]');
  if (!header) return;
  header.setAttribute('aria-label', props.title);
  header.tabIndex = 0;
  header.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) header.click();
  });
});
</script>
<template>
  <VarCollapse
    :model-value="expanded ? ['content'] : []"
    :offset="false"
    :elevation="false"
    @update:model-value="expanded = Array.isArray($event) && $event.includes('content')"
  >
    <VarCollapseItem name="content">
      <template #title>
        <span ref="label" class="report-collapse-title"
          ><VarIcon :name="icon" aria-hidden="true" />{{ title }}</span
        >
      </template>
      <div :inert="!expanded" :aria-hidden="!expanded"><slot /></div>
    </VarCollapseItem>
  </VarCollapse>
</template>
