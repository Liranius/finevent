<script setup lang="ts">
defineProps<{ disabled?: boolean }>();
defineEmits<{ activate: [event: MouseEvent] }>();

function clickFromKeyboard(event: KeyboardEvent) {
  if (!event.repeat) (event.currentTarget as HTMLElement).click();
}
</script>
<template>
  <a
    class="report-inline-action"
    role="button"
    tabindex="0"
    :aria-disabled="disabled || undefined"
    @click="!disabled && $emit('activate', $event)"
    @keydown.enter.prevent="clickFromKeyboard"
    @keydown.space.prevent
    @keyup.space.prevent="clickFromKeyboard"
    ><slot
  /></a>
</template>
