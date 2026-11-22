<script setup lang="ts">
import { Button as VarButton, Icon as VarIcon, Popup as VarPopup } from '@varlet/ui';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { restoreReportFocus } from './report-panels';

const props = withDefaults(
  defineProps<{
    title: string;
    step: string;
    show?: boolean;
    ready?: boolean;
    busy?: boolean;
    hideHeader?: boolean;
  }>(),
  { ready: true, show: true },
);
const emit = defineEmits<{ back: [] }>();
const viewport = matchMedia('(width < 850px)');
const mobile = ref(viewport.matches);
const body = ref<HTMLElement>();
const heading = ref<HTMLElement>();
const resize = () => {
  mobile.value = viewport.matches;
};
// The popup teleports to body. Keep the background keyboard-inert only while a dialog exists.
const app = document.getElementById('app');
watch(
  () => props.show,
  (show, _, onCleanup) => {
    if (!show || !app) return;
    app.inert = true;
    onCleanup(() => {
      app.inert = false;
    });
  },
  { immediate: true },
);
onMounted(() => {
  viewport.addEventListener('change', resize);
});
onUnmounted(() => {
  viewport.removeEventListener('change', resize);
});
watch(
  [() => props.show, () => props.step, () => props.ready],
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
    const target = body.value.querySelector<HTMLElement>('[data-panel-focus]');
    if (target) {
      // Scroll in the body's layout coordinates while Varlet animates the surrounding popup.
      body.value.scrollTop = target.offsetTop - parseFloat(getComputedStyle(body.value).paddingTop);
      target.focus({ preventScroll: true });
      return;
    }
    body.value.scrollTop = 0;
    const entry = heading.value ?? body.value;
    entry.focus({ preventScroll: true });
  },
  { immediate: true, flush: 'post' },
);
</script>
<template>
  <VarPopup
    :show="show"
    :inert="!show"
    :position="mobile ? 'bottom' : 'center'"
    safe-area
    :aria-label="title"
    class="report-panel"
    @update:show="!$event && show && !busy && emit('back')"
  >
    <header v-if="!hideHeader">
      <VarButton text round aria-label="返回上一步" :disabled="busy" @click="emit('back')"
        ><VarIcon name="arrow-left"
      /></VarButton>
      <h2 ref="heading" tabindex="-1">{{ title }}</h2>
    </header>
    <div ref="body" class="report-panel-body" :tabindex="hideHeader ? -1 : undefined"><slot /></div>
  </VarPopup>
</template>
