<script setup lang="ts">
import { Slider as VarSlider } from '@varlet/ui';
import { computed, type FunctionDirective } from 'vue';

import { readingSize, sizeOptions } from './reading-preferences';

const index = computed(() => sizeOptions.findIndex((option) => option.value === readingSize.value));
const last = sizeOptions.length - 1;

function select(value: number | number[]) {
  if (typeof value === 'number' && sizeOptions[value]) readingSize.value = sizeOptions[value].value;
}

// Varlet puts focus on its inner thumb and reports a percentage as aria-valuenow.
const vSizeLabel: FunctionDirective<HTMLElement, number> = (root, { value }) => {
  const thumb = root.querySelector('[role="slider"]');
  thumb?.setAttribute('aria-labelledby', 'reading-size-label');
  thumb?.setAttribute('aria-valuenow', String(value));
  thumb?.setAttribute('aria-valuetext', sizeOptions[value]!.label);
};

// Varlet handles taps, touch drags and arrow keys. Capture a desktop thumb drag too.
function startDrag(event: PointerEvent) {
  if (event.pointerType === 'touch' || event.button !== 0) return;
  const thumb = (event.target as HTMLElement).closest<HTMLElement>('[role="slider"]');
  thumb?.setPointerCapture(event.pointerId);
}

function moveDrag(event: PointerEvent) {
  const thumb = event.target as HTMLElement;
  if (event.pointerType === 'touch' || !thumb.hasPointerCapture(event.pointerId)) return;
  const track = thumb.parentElement!.getBoundingClientRect();
  select(Math.round(Math.max(0, Math.min(1, (event.clientX - track.left) / track.width)) * last));
}
</script>

<template>
  <div class="reading-size-scale">
    <VarSlider
      v-size-label="index"
      :model-value="index"
      :max="last"
      :step="1"
      :track-height="6"
      :thumb-size="18"
      label-visible="never"
      @update:model-value="select"
      @pointerdown="startDrag"
      @pointermove="moveDrag"
      @keydown.home.prevent="select(0)"
      @keydown.end.prevent="select(last)"
    />
    <div class="reading-size-labels" aria-hidden="true">
      <span
        v-for="(option, i) in sizeOptions"
        :key="option.value"
        :class="{ selected: i === index }"
        >{{ option.label }}</span
      >
    </div>
  </div>
</template>
