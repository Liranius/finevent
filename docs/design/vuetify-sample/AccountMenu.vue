<script setup lang="ts">
import { mdiAccountCircleOutline, mdiCogOutline, mdiWeatherNight } from '@mdi/js';
import { useTemplateRef } from 'vue';
import { VBtn, VList, VListItem, VMenu } from 'vuetify/components';

defineProps<{ dark: boolean }>();
const emit = defineEmits<{ settings: []; theme: [] }>();
const menuList = useTemplateRef('menuList');
</script>

<template>
  <VMenu location="bottom end" :offset="8" @after-enter="menuList?.focus('first')">
    <template #activator="{ props }">
      <VBtn
        v-bind="props"
        :icon="mdiAccountCircleOutline"
        size="44"
        variant="text"
        color="inherit"
        aria-label="账户菜单"
      />
    </template>
    <VList
      ref="menuList"
      role="menu"
      aria-label="账户"
      bg-color="surface-container"
      density="compact"
      min-width="165"
      rounded="lg"
    >
      <VListItem
        role="menuitem"
        min-height="44"
        :prepend-icon="mdiCogOutline"
        title="设置"
        @click="emit('settings')"
      />
      <VListItem
        role="menuitem"
        min-height="44"
        :prepend-icon="mdiWeatherNight"
        :title="dark ? '切换到日间模式' : '切换到夜间模式'"
        @click="emit('theme')"
      />
    </VList>
  </VMenu>
</template>
