<script setup lang="ts">
import { Button as VarButton, Fab as VarFab, Icon as VarIcon } from '@varlet/ui';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';

defineProps<{ visible: boolean }>();
defineEmits<{ open: [] }>();
type Side = 'left-bottom' | 'right-bottom';
const storageKey = 'finevent.reader.search-dock';
const dock = ref<Side>('right-bottom');
try {
  if (localStorage.getItem(storageKey) === 'left-bottom') dock.value = 'left-bottom';
} catch {
  // Dragging also works when storage is unavailable.
}
const position = ref<Side>(dock.value);
const layout = ref(0);
const theme = getComputedStyle(document.documentElement);
const boundary = {
  left: theme.getPropertyValue('--fab-left').trim(),
  right: theme.getPropertyValue('--fab-right').trim(),
};

function rememberSide(event: TouchEvent) {
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const side = left + width / 2 < window.innerWidth / 2 ? 'left-bottom' : 'right-bottom';
  if (side === dock.value) return;
  dock.value = side;
  try {
    localStorage.setItem(storageKey, side);
  } catch {
    // Keep the side for this instance.
  }
}

function redock() {
  // After dragging, Varlet holds viewport coordinates. Start at the saved
  // edge again when the viewport changes so the FAB stays above the bottom bar.
  const focused = document.activeElement?.id === 'reader-search-icon';
  position.value = dock.value;
  layout.value++;
  if (focused) {
    void nextTick(() =>
      document.getElementById('reader-search-icon')?.focus({ preventScroll: true }),
    );
  }
}
onMounted(() => window.addEventListener('resize', redock));
onUnmounted(() => window.removeEventListener('resize', redock));
</script>

<template>
  <VarFab
    :key="layout"
    class="report-search-fab"
    :data-dock="dock"
    :data-appear="layout === 0 ? '' : undefined"
    :inert="!visible"
    :aria-hidden="!visible"
    :position="position"
    bottom="calc(var(--bottom-navigation-variant-height) + env(safe-area-inset-bottom) + var(--fab-bottom))"
    :drag="{ direction: 'x', attraction: 'x', boundary }"
    :teleport="false"
    :z-index="2"
    @touchend.passive="rememberSide"
    @click="$emit('open')"
  >
    <template #trigger>
      <span class="report-search-fab-motion">
        <VarButton
          id="reader-search-icon"
          fab
          tonal
          round
          class="var-elevation--24"
          aria-label="搜索报道"
          aria-keyshortcuts="/"
        >
          <VarIcon name="magnify" aria-hidden="true" />
        </VarButton>
      </span>
    </template>
  </VarFab>
</template>
