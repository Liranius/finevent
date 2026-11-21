<script setup lang="ts">
import {
  mdiAccountCircleOutline,
  mdiCalendarMonth,
  mdiCalendarMonthOutline,
  mdiCog,
  mdiCogOutline,
  mdiLogout,
  mdiMagnify,
  mdiNewspaperVariant,
  mdiNewspaperVariantOutline,
} from '@mdi/js';
import { computed, useTemplateRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { VBtn, VBottomNavigation, VIcon, VList, VListItem, VMenu } from 'vuetify/components';

import { returnToList } from '../workspace-navigation';

defineProps<{ desktop: boolean; busy: boolean }>();
const emit = defineEmits<{ search: []; logout: [] }>();
const menuList = useTemplateRef('menuList');
const route = useRoute();
const router = useRouter();
const searching = computed(() => route.name === 'news-search' || route.name === 'news-results');
const active = computed(() =>
  searching.value ? undefined : route.meta.settings ? 'settings' : route.meta.workspace,
);
const destinations = [
  {
    name: 'news',
    label: '报道',
    icon: mdiNewspaperVariantOutline,
    activeIcon: mdiNewspaperVariant,
  },
  {
    name: 'calendar',
    label: '财经日历',
    icon: mdiCalendarMonthOutline,
    activeIcon: mdiCalendarMonth,
  },
  { name: 'settings', label: '设置', icon: mdiCogOutline, activeIcon: mdiCog },
] as const;
function go(event: MouseEvent, name: (typeof destinations)[number]['name']) {
  if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (active.value === name && !route.meta.primary) returnToList(router, name);
  else void router.push({ name });
}
</script>
<template>
  <header v-show="desktop" class="desktop-mast">
    <div class="shell-column desktop-bar">
      <a
        class="product-brand"
        :href="router.resolve({ name: 'news' }).href"
        aria-label="Finevent（财事），返回报道"
        @click="go($event, 'news')"
      >
        <img :src="'/finevent/icon.svg'" width="29" height="29" alt="" />Finevent（财事）
      </a>
      <nav aria-label="主导航" class="desktop-destinations">
        <VBtn
          v-for="dest in destinations.slice(0, 2)"
          :key="dest.name"
          :color="active === dest.name ? 'primary' : 'var(--muted)'"
          variant="text"
          rounded="pill"
          :href="router.resolve({ name: dest.name }).href"
          :aria-current="active === dest.name ? 'page' : undefined"
          @click="go($event, dest.name)"
          >{{ dest.label }}</VBtn
        >
      </nav>
      <div v-show="searching" id="news-toolbar"></div>
      <VBtn
        v-if="!searching"
        class="shell-search"
        color="var(--muted)"
        height="40"
        variant="tonal"
        rounded="pill"
        :prepend-icon="mdiMagnify"
        aria-label="搜索报道"
        @click="emit('search')"
        >搜索报道 <kbd>/</kbd></VBtn
      >
      <VMenu location="bottom end" :offset="8" @after-enter="menuList?.focus('first')">
        <template #activator="{ props }"
          ><VBtn
            v-bind="props"
            :icon="mdiAccountCircleOutline"
            :color="active === 'settings' ? 'primary' : 'var(--muted)'"
            size="44"
            variant="text"
            aria-label="账户菜单"
            :aria-current="active === 'settings' ? 'page' : undefined"
        /></template>
        <VList
          ref="menuList"
          role="menu"
          aria-label="账户"
          min-width="166"
          rounded="lg"
          density="compact"
        >
          <VListItem
            role="menuitem"
            :prepend-icon="mdiCogOutline"
            title="设置"
            :to="{ name: 'settings' }"
            min-height="44"
          />
          <VListItem
            role="menuitem"
            :prepend-icon="mdiLogout"
            title="退出登录"
            min-height="44"
            :disabled="busy"
            @click="emit('logout')"
          />
        </VList>
      </VMenu>
    </div>
  </header>
  <VBottomNavigation
    v-if="!desktop && route.meta.primary"
    grow
    tag="nav"
    aria-label="主导航"
    class="mobile-destinations"
    base-color="var(--muted)"
    :height="64"
    :elevation="0"
    bg-color="surface-container"
    :model-value="active"
  >
    <VBtn
      v-for="dest in destinations"
      :key="dest.name"
      :value="dest.name"
      :active="false"
      :to="{ name: dest.name }"
      :aria-current="active === dest.name ? 'page' : undefined"
    >
      <span class="nav-pill"
        ><VIcon :icon="active === dest.name ? dest.activeIcon : dest.icon" size="24"
      /></span>
      <span class="nav-label">{{ dest.label }}</span>
    </VBtn>
  </VBottomNavigation>
</template>
