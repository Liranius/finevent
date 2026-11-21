<script setup lang="ts">
const props = defineProps<{ disabled?: boolean }>();
const emit = defineEmits<{ activate: [] }>();

function activate() {
  if (!props.disabled) emit('activate');
}
</script>

<template>
  <a
    role="button"
    tabindex="0"
    class="reader-inline-link"
    :aria-disabled="disabled || undefined"
    @click="activate"
    @keydown.enter.prevent="!$event.repeat && activate()"
    @keydown.space.prevent
    @keyup.space.prevent="activate"
    ><slot
  /></a>
</template>
