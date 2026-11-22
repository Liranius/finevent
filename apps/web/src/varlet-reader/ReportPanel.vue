<script setup lang="ts">
import { Button as VarButton, Icon as VarIcon, Popup as VarPopup } from '@varlet/ui';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { restoreReportFocus } from './report-panels';

const props = withDefaults(
  defineProps<{
    title: string;
    step: string;
    ready?: boolean;
    busy?: boolean;
    hideHeader?: boolean;
  }>(),
  { ready: true },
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
onMounted(() => {
  if (app) app.inert = true;
  viewport.addEventListener('change', resize);
});
onUnmounted(() => {
  if (app) app.inert = false;
  viewport.removeEventListener('change', resize);
});
watch(
  [() => props.step, () => props.ready],
  async ([step, ready], [previous]) => {
    await nextTick();
    if (!body.value) return;
    if (step === previous && (!ready || body.value.contains(document.activeElement))) return;
    if (ready && restoreReportFocus(body.value)) return;
    const passage = body.value.querySelector<HTMLElement>('blockquote mark');
    if (passage) {
      passage.focus();
      passage.scrollIntoView({ block: 'nearest' });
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
    show
    :position="mobile ? 'bottom' : 'center'"
    safe-area
    :aria-label="title"
    class="report-panel"
    @update:show="!$event && !busy && emit('back')"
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
