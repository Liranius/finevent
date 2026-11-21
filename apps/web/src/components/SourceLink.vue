<script setup lang="ts">
import { mdiOpenInNew } from '@mdi/js';
import { VIcon } from 'vuetify/components';

import { safeNewsURL } from '../news';
defineProps<{ url?: string | null }>();
</script>
<template>
  <a
    v-if="safeNewsURL(url ?? null)"
    :href="safeNewsURL(url ?? null)"
    class="report-source-link"
    target="_blank"
    rel="noopener noreferrer"
  >
    <slot /><VIcon :icon="mdiOpenInNew" size="14" aria-hidden="true" />
  </a>
</template>
