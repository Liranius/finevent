<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router';

defineProps<{ label: string; to?: RouteLocationRaw }>();
defineEmits<{ locate: [] }>();
</script>

<template>
  <RouterLink
    v-if="to"
    :to="to"
    class="reader-inline-link citation"
    :aria-label="'查看引用 ' + label"
    aria-haspopup="dialog"
    >[{{ label }}]</RouterLink
  >
  <button
    v-else
    type="button"
    class="reader-inline-link citation"
    :aria-label="'查看引用 ' + label"
    @click="$emit('locate')"
  >
    [{{ label }}]
  </button>
</template>
