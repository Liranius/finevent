<script setup lang="ts">
import { Collapse as VarCollapse } from '@varlet/ui';

const expanded = defineModel<string[]>({ required: true });
function highlightTouch(event: PointerEvent) {
  if (event.pointerType !== 'touch' || !(event.target instanceof Element)) return;
  const header = event.target.closest<HTMLElement>('[aria-expanded]');
  if (!header) return;
  // Touch browsers can defer :active until release. Implicit capture ends on release or scroll.
  header.dataset.touching = '';
  header.addEventListener('lostpointercapture', () => delete header.dataset.touching, {
    once: true,
  });
}
</script>

<template>
  <VarCollapse
    v-model="expanded"
    class="source-collapse"
    :offset="false"
    :elevation="false"
    @pointerdown="highlightTouch"
  >
    <slot />
  </VarCollapse>
</template>

<style scoped>
.source-collapse {
  --collapse-background: transparent;
  --collapse-text-color: var(--cell-color);
  --collapse-header-font-size: var(--cell-font-size);
  --collapse-header-padding: var(--cell-padding);
  --collapse-content-padding: 0;
  --collapse-border-top: 1px solid var(--color-outline-variant);

  /* Keep the last header's rectangular hit area above the card's rounded bottom corners. */
  padding-block-end: var(--card-border-radius);
}

.source-collapse :deep(.source-summary) {
  --cell-min-height: 0;
  --cell-padding: 0;
}

.source-collapse :deep([aria-expanded] > :first-child) {
  flex: 1;
  min-width: 0;
  margin-inline-end: var(--cell-extra-left);
}

.source-collapse :deep([aria-expanded]) {
  transition: background-color 120ms;
  user-select: none;
}

.source-collapse :deep([aria-expanded]:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

@media (hover: hover) {
  .source-collapse :deep([aria-expanded]:hover) {
    background-color: color-mix(
      in srgb,
      currentcolor calc(var(--hover-overlay-opacity) * 100%),
      transparent
    );
  }
}

.source-collapse :deep([aria-expanded]:is(:active, :focus-visible, [data-touching])) {
  transition-duration: 0s;
  background-color: color-mix(
    in srgb,
    currentcolor calc(var(--hover-overlay-focusing-opacity) * 100%),
    transparent
  );
}
</style>
