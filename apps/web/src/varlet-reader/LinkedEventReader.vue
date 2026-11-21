<script setup lang="ts">
import { Button as VarButton } from '@varlet/ui';
import { ref, onMounted, onUnmounted } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import type { EventDetail } from '../calendar';
import type { CalendarLinkPage } from '../calendar-links';
import { newsTime } from '../news';
import LinkedEventInfo from './LinkedEventInfo.vue';

const emit = defineEmits<{ expired: [] }>();
const router = useRouter();
const route = useRoute();
const path = 'calendar/' + encodeURIComponent(String(route.params.id));
const detail = ref<EventDetail>();
const links = ref<CalendarLinkPage>();
const problem = ref('');
const pending = ref(false);
let disposed = false;
async function load(more = false) {
  if (pending.value) return;
  pending.value = true;
  problem.value = '';
  try {
    if (!detail.value) detail.value = await api<EventDetail>(path);
    if (disposed) return;
    const next = await api<CalendarLinkPage>(
      path + '/news-links?before=' + (more ? links.value?.next : 0),
    );
    if (!disposed)
      links.value = {
        items: [...(more ? (links.value?.items ?? []) : []), ...(next.items ?? [])],
        next: next.next,
      };
  } catch (e) {
    if (!disposed) {
      if (e instanceof ApiError && e.status === 401) emit('expired');
      problem.value = e instanceof Error ? e.message : '日程读取失败。';
    }
  } finally {
    pending.value = false;
  }
}
function follow(event: MouseEvent, id: number) {
  const { back, linkedFrom } = router.options.history.state;
  if (
    !event.button &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey &&
    back === linkedFrom &&
    back === router.resolve({ name: 'news-detail', params: { id } }).fullPath
  ) {
    event.preventDefault();
    router.back();
  }
}
onMounted(() => load());
onUnmounted(() => {
  disposed = true;
});
</script>
<template>
  <main class="reader-scroll" aria-label="日程详情">
    <div class="reading-column report-body">
      <p v-if="problem" role="alert">
        {{ problem }} <VarButton text @click="load(!!links?.next)">重试</VarButton>
      </p>
      <p v-if="!detail && pending" role="status">正在读取日程…</p>
      <template v-if="detail">
        <h1>{{ detail.event.title }}</h1>
        <LinkedEventInfo :event="detail.event" />
        <details v-if="detail.revisions?.length">
          <summary>历史修订</summary>
          <section v-for="version in detail.revisions" :key="version.event.version">
            <h3>{{ version.event.title }}</h3>
            <p class="byline">归档 {{ newsTime(version.saved_at) }}</p>
            <LinkedEventInfo :event="version.event" />
          </section>
        </details>
        <h2>相关报道</h2>
        <p v-if="links && !links.items.length">尚无已确认关联。</p>
        <div v-for="link in links?.items" :key="link.id">
          <RouterLink
            :to="{
              name: 'news-detail',
              params: { id: link.news.id },
              state: { linkedFrom: route.fullPath },
            }"
            @click.capture="follow($event, link.news.id)"
            >{{ link.news.title }}</RouterLink
          >
          <p>{{ link.note }}</p>
          <p v-if="link.changed">报道或日程已有修订，关联待重新核对。</p>
          <p class="byline">人工确认于 {{ newsTime(link.confirmed_at) }}</p>
        </div>
        <VarButton v-if="links?.next" text :disabled="pending" @click="load(true)"
          >加载更早关联</VarButton
        >
      </template>
    </div>
  </main>
</template>
