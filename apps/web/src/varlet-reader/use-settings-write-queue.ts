import { onMounted, onUnmounted } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

// Batch nearby edits, and never send two snapshots of a settings form at once.
export function useSettingsWriteQueue(save: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  let queued = false;

  async function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (pending) await pending;
    if (!queued || pending) return;
    queued = false;
    pending = save().finally(() => {
      pending = undefined;
    });
    await pending;
  }

  function schedule() {
    queued = true;
    timer ??= setTimeout(() => void flush(), 500);
  }

  function retry() {
    queued = true;
    void flush();
  }

  function whenHidden() {
    if (document.visibilityState === 'hidden' && queued) void flush();
  }
  onMounted(() => document.addEventListener('visibilitychange', whenHidden));
  onBeforeRouteLeave(async () => {
    while (queued || pending) await flush();
  });
  onUnmounted(() => {
    queued = false;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', whenHidden);
  });
  return { schedule, retry };
}
