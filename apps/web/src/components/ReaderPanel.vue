<script setup lang="ts">
import { mdiArrowLeft } from '@mdi/js';
import { nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';
import { VBottomSheet, VBtn, VDialog } from 'vuetify/components';

const props = defineProps<{ open: boolean; title: string; busy?: boolean }>();
const emit = defineEmits<{ back: []; entered: []; closed: [] }>();
const { width } = useDisplay();
const route = useRoute();
const heading = ref<HTMLElement>();
let opener: HTMLElement | null = null;
let openerPath = '';
watch(
  () => props.open,
  (open) => {
    if (open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      openerPath = route.path;
    }
  },
  { immediate: true, flush: 'sync' },
);
function entered() {
  heading.value?.focus({ preventScroll: true });
  emit('entered');
}
async function left() {
  await nextTick();
  if (!props.open && openerPath === route.path && opener?.isConnected)
    opener.focus({ preventScroll: true });
  if (!props.open && openerPath === route.path) emit('closed');
}
</script>
<template>
  <component
    :is="width < 850 ? VBottomSheet : VDialog"
    :model-value="open"
    :max-width="width < 850 ? undefined : 560"
    :aria-label="title"
    :close-on-back="false"
    :persistent="busy"
    content-class="reader-panel-dialog"
    @update:model-value="!$event && emit('back')"
    @after-enter="entered"
    @after-leave="left"
  >
    <section class="reader-link-sheet">
      <header>
        <VBtn
          :icon="mdiArrowLeft"
          color="var(--muted)"
          variant="text"
          size="48"
          aria-label="返回上一步"
          :disabled="busy"
          @click="emit('back')"
        />
        <h2 ref="heading" tabindex="-1">{{ title }}</h2>
      </header>
      <slot />
    </section>
  </component>
</template>
