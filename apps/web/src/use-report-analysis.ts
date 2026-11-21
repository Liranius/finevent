import { computed, onMounted, onUnmounted, ref } from 'vue';

import { canRetry, type AIJob, type AIOverview } from './ai';
import { api, ApiError } from './api';

export function useReportAnalysis(newsId: () => number, expired: () => void, ready?: () => void) {
  const job = ref<AIJob | null>(null);
  const info = ref<AIOverview | null>(null);
  const needsUpdate = computed(
    () =>
      job.value &&
      (job.value.stale ||
        job.value.model !== info.value?.model ||
        ['superseded', 'config_changed'].includes(job.value.status)),
  );
  const loaded = ref(false),
    busy = ref(false),
    error = ref('');
  let disposed = false,
    refreshing = false,
    refreshRequest = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function failure(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) expired();
    return cause instanceof Error ? cause.message : '解读暂时无法读取';
  }
  async function refresh(manual = false) {
    if ((refreshing && !manual) || disposed) return;
    clearTimeout(timer);
    const request = ++refreshRequest;
    refreshing = true;
    if (manual) error.value = '';
    try {
      const [detail, status] = await Promise.all([
        api<{ job: AIJob | null }>(`news/${newsId()}/analysis`),
        api<AIOverview>('ai'),
      ]);
      if (!disposed && request === refreshRequest) {
        job.value = detail.job;
        info.value = status;
        loaded.value = true;
      }
    } catch (cause) {
      if (!disposed && request === refreshRequest) error.value = failure(cause);
    } finally {
      if (!disposed && request === refreshRequest) {
        refreshing = false;
        const pending =
          job.value?.status === 'running' ||
          (job.value?.status === 'queued' && info.value?.settings.enabled);
        timer = setTimeout(visible, pending ? 5000 : 30000);
      }
    }
  }
  async function request() {
    if (busy.value || !info.value?.configured || !info.value.settings.enabled) return;
    busy.value = true;
    error.value = '';
    try {
      await api(`news/${newsId()}/analysis`, 'POST', {
        retry: Boolean(job.value && !needsUpdate.value && canRetry(job.value)),
      });
      await refresh(true);
    } catch (cause) {
      if (!disposed) error.value = failure(cause);
    } finally {
      if (!disposed) busy.value = false;
    }
  }
  function visible() {
    if (document.visibilityState === 'visible') void refresh();
  }
  onMounted(async () => {
    const initial = refresh();
    document.addEventListener('visibilitychange', visible);
    await initial;
    if (!disposed) ready?.();
  });
  onUnmounted(() => {
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visible);
  });
  return { job, info, needsUpdate, loaded, busy, error, refresh, request };
}
