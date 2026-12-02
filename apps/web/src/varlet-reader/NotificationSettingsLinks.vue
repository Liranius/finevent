<script setup lang="ts">
import { Card as VarCard, Cell as VarCell, Ripple as vRipple } from '@varlet/ui';
import { useRouter } from 'vue-router';

const props = defineProps<{ records: 'reminder-history' | 'news-notifications' }>();
const emit = defineEmits<{ follow: [event: MouseEvent, target: { name: string }] }>();
const router = useRouter();
const links = [props.records, 'notification-devices'].map((name) => ({
  name,
  page: router.resolve({ name }),
}));
</script>

<template>
  <section class="appearance-section" aria-label="其他">
    <h2>其他</h2>
    <VarCard variant="filled">
      <a
        v-for="(link, index) in links"
        :id="link.name === 'reminder-history' ? 'reminder-records' : 'link-' + link.name"
        :key="link.name"
        v-ripple
        class="settings-entry records-link"
        :href="link.page.href"
        @click.left.exact.prevent="emit('follow', $event, { name: link.name })"
      >
        <VarCell :title="link.page.meta.title" :border="index < links.length - 1" />
      </a>
    </VarCard>
  </section>
</template>
