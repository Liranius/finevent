<script setup lang="ts">
import {
  Collapse as VarCollapse,
  CollapseItem as VarCollapseItem,
  Icon as VarIcon,
} from '@varlet/ui';
import { useId } from 'vue';

import { vCollapseHeader } from './collapse-header';

defineProps<{ title: string; icon: string }>();
const expanded = defineModel<boolean>({ required: true });
const labelId = useId();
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
        <span :id="labelId" v-collapse-header class="report-collapse-title"
          ><VarIcon :name="icon" aria-hidden="true" />{{ title }}</span
        >
      </template>
      <div :inert="!expanded" :aria-hidden="!expanded"><slot /></div>
    </VarCollapseItem>
  </VarCollapse>
</template>
