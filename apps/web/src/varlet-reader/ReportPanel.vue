<script setup lang="ts">
import { Popup as VarPopup } from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { restoreReportFocus, useModalBackground } from './report-panels';

const props = withDefaults(
  defineProps<{
    title: string;
    step: string;
    show: boolean;
    ready?: boolean;
    busy?: boolean;
  }>(),
  { ready: true },
);
const emit = defineEmits<{ back: [] }>();
const viewport = matchMedia('(width < 850px)');
const mobile = ref(viewport.matches);
// Varlet transitions on a visibility change, including when a URL opens directly into a popup.
const mounted = ref(false);
const shown = computed(() => mounted.value && props.show);
const body = ref<HTMLElement>();
const resize = () => {
  mobile.value = viewport.matches;
};
useModalBackground(() => props.show);
onMounted(() => {
  mounted.value = true;
  viewport.addEventListener('change', resize);
});
onUnmounted(() => {
  viewport.removeEventListener('change', resize);
});
watch(
  [shown, () => props.step, () => props.ready],
  async ([show, step, ready], [wasShown, previous]) => {
    if (!show) return;
    await nextTick();
    if (!props.show || !body.value) return;
    if (
      wasShown &&
      step === previous &&
      (!ready ||
        (document.activeElement !== body.value && body.value.contains(document.activeElement)))
    )
      return;
    if (ready && restoreReportFocus(body.value)) return;
    const target =
      body.value.querySelector<HTMLElement>('[data-panel-quote] mark') ??
      body.value.querySelector<HTMLElement>('[data-panel-focus]');
    if (target) {
      // Scroll in the body's layout coordinates while Varlet animates the surrounding popup.
      let top = target.offsetTop;
      for (
        let parent = target.offsetParent;
        parent instanceof HTMLElement && parent !== body.value;
        parent = parent.offsetParent
      ) {
        top += parent.offsetTop + parent.clientTop;
      }
      body.value.scrollTop = top - parseFloat(getComputedStyle(body.value).paddingTop);
      target.focus({ preventScroll: true });
      return;
    }
    body.value.scrollTop = 0;
    body.value.focus({ preventScroll: true });
  },
  { immediate: true, flush: 'post' },
);
</script>
<template>
  <VarPopup
    :show="shown"
    :inert="!show"
    :position="mobile ? 'bottom' : 'center'"
    safe-area
    :aria-label="title"
    class="report-panel"
    @update:show="!$event && show && !busy && emit('back')"
  >
    <div ref="body" class="report-panel-body" tabindex="-1"><slot /></div>
  </VarPopup>
</template>
