<script setup lang="ts">
import { Button as VarButton, Icon as VarIcon } from '@varlet/ui';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import type { NewsPage } from '../news';
import type { ArticleSequence } from '../workspace-navigation';

const props = defineProps<{ ready: boolean; desktop: boolean }>();
const emit = defineEmits<{ keyboardTurn: [id: number]; expired: [] }>();
const router = useRouter();
const route = useRoute();
// The parent mounts a new pager for each detail URL. Direct links have no reading order.
const path = route.fullPath;
const id = Number(route.params.id);
const sequence = shallowRef(
  router.options.history.state.articleSequence as ArticleSequence | undefined,
);
const index = computed(() => sequence.value?.ids.indexOf(id) ?? -1);
const hasNext = computed(
  () =>
    !!sequence.value && (index.value + 1 < sequence.value.ids.length || !!sequence.value.cursor),
);
const pending = ref<-1 | 0 | 1>(0);
const error = ref('');
let disposed = false;

async function turn(offset: -1 | 1, event: Event) {
  let current: ArticleSequence | undefined = sequence.value;
  const target = index.value + offset;
  if (!current || index.value < 0 || target < 0 || !props.ready || pending.value) return;
  pending.value = offset;
  error.value = '';
  try {
    while (target >= current.ids.length && current.cursor) {
      const params = new URLSearchParams(current.query);
      params.set('cursor', current.cursor);
      const page: NewsPage = await api('news?' + params.toString());
      if (disposed || route.fullPath !== path) return;
      if (current.cursor === page.next) throw new Error('未能继续加载报道。');
      current = {
        ...current,
        ids: [...new Set([...current.ids, ...page.items.map((row) => row.id)])],
        cursor: page.next,
      };
      sequence.value = current;
    }
    const nextId = current.ids[target];
    if (nextId === undefined) {
      router.options.history.replace(path, { articleSequence: current });
      return;
    }
    if (event instanceof KeyboardEvent || (event instanceof MouseEvent && event.detail === 0))
      emit('keyboardTurn', nextId);
    await router.replace({
      name: 'news-detail',
      params: { id: nextId },
      state: { articleSequence: current },
    });
  } catch (cause) {
    if (disposed || route.fullPath !== path) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else error.value = '换篇暂时失败，请重试。';
  } finally {
    pending.value = 0;
  }
}
function shortcut(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    (event.target instanceof Element &&
      event.target.closest(
        'input,textarea,select,[contenteditable=true],[role="menu"],[aria-haspopup="menu"][aria-expanded="true"]',
      ))
  )
    return;
  const key = event.key.toLowerCase();
  if (index.value < 0 || !props.ready || (key !== 'j' && key !== 'k')) return;
  event.preventDefault();
  if (key === 'j' ? hasNext.value : index.value > 0) void turn(key === 'j' ? 1 : -1, event);
}
onMounted(() => window.addEventListener('keydown', shortcut));
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener('keydown', shortcut);
});
</script>

<template>
  <nav v-if="index >= 0" class="article-pager" aria-label="报道换篇">
    <p v-if="error" role="alert">{{ error }}</p>
    <VarButton
      :disabled="!ready || !!pending || index === 0"
      :loading="pending === -1"
      aria-keyshortcuts="K"
      :round="desktop"
      :text="!desktop"
      :type="desktop ? undefined : 'primary'"
      size="large"
      title="上一篇"
      aria-label="上一篇"
      @click="turn(-1, $event)"
      ><VarIcon name="chevron-left" aria-hidden="true"
    /></VarButton>
    <VarButton
      :disabled="!ready || !!pending || !hasNext"
      :loading="pending === 1"
      aria-keyshortcuts="J"
      :round="desktop"
      :text="!desktop"
      :type="desktop ? undefined : 'primary'"
      :size="desktop ? 'large' : undefined"
      title="下一篇"
      aria-label="下一篇"
      @click="turn(1, $event)"
      ><VarIcon name="chevron-right" aria-hidden="true"
    /></VarButton>
  </nav>
</template>
