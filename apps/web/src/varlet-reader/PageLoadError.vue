<script lang="ts">
// Capture failed preloads before the async component's error view mounts.
const failedPreloads = new Set<string>();
document.addEventListener(
  'error',
  ({ target }) => {
    if (target instanceof HTMLLinkElement && target.rel === 'modulepreload') {
      failedPreloads.add(target.href);
    }
  },
  true,
);
</script>

<script setup lang="ts">
import ReaderRetryMessage from './ReaderRetryMessage.vue';

defineOptions({ inheritAttrs: false });

async function retry() {
  // WebKit can reuse a failed module preload even on reload. Revalidate just those URLs first.
  await Promise.allSettled(
    Array.from(failedPreloads, (url) => fetch(url, { cache: 'no-cache', mode: 'same-origin' })),
  );
  window.location.reload();
}
</script>

<template>
  <ReaderRetryMessage message="页面资源加载失败，请检查网络后重试。" @retry="retry" />
</template>
