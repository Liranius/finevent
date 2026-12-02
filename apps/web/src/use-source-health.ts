import { computed, onMounted, onUnmounted, ref } from 'vue';

import { api, ApiError } from './api';
import { sourceName } from './news';
import type { TrendHealth, TrendFailurePage } from './source-health';

export function useSourceHealth(
  onExpired: () => void,
  onRefresh?: (manual: boolean) => Promise<void>,
) {
  const health = ref<TrendHealth | null>(null);
  const busy = ref(false);
  const error = ref('');
  const pollError = ref('');
  const history = ref<TrendFailurePage | null>(null);
  const historyOpen = ref(false);
  const historyBusy = ref(false);
  const historyError = ref('');
  const source = ref('');
  const attention = computed(
    () =>
      health.value?.sources.filter((s) => !['healthy', 'disabled', 'pending'].includes(s.state))
        .length ?? 0,
  );

  const summary = computed(() => {
    const current = health.value;
    if (!current?.sources.length) return '尚无来源状态记录';
    const count = current.config_known
      ? current.sources.filter((s) => s.state !== 'disabled' && s.state !== 'unexpected').length +
        ' 个启用来源'
      : current.sources.length + ' 个已观察来源';
    return count + ' · ' + attention.value + ' 项需核查';
  });
  const latestSources = computed(
    () =>
      health.value?.sources
        .filter((s) => s.last_attempt === health.value?.latest_cycle)
        .map((s) => sourceName(s.id))
        .join('、') || '无',
  );
  let disposed = false;
  let historyRequest = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  function message(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) onExpired();
    return cause instanceof Error ? cause.message : '来源状态暂时无法读取。';
  }
  async function refresh(manual = true) {
    if (busy.value || disposed) return;
    void onRefresh?.(manual);
    busy.value = true;
    if (manual) error.value = '';
    try {
      const result = await api<TrendHealth>('news/source-health');
      if (disposed) return;
      health.value = result;
      pollError.value = '';
    } catch (cause) {
      if (disposed) return;
      if (manual) error.value = message(cause);
      else pollError.value = message(cause);
    } finally {
      if (!disposed) busy.value = false;
    }
  }

  let queriedSource = '';
  async function loadHistory(more = false) {
    if (more && (historyBusy.value || !history.value?.next)) return;
    const request = ++historyRequest;
    historyBusy.value = true;
    historyError.value = '';
    if (!more) queriedSource = source.value;
    const query = new URLSearchParams({ source: queriedSource });
    if (more && history.value?.next) query.set('before', history.value.next);
    if (!more) history.value = null;
    try {
      const result = await api<TrendFailurePage>(`news/source-failures?${query}`);
      if (disposed || request !== historyRequest) return;
      if (more && history.value) {
        const existing = new Set(history.value.items.map((row) => row.id));
        history.value = {
          ...result,
          items: [...history.value.items, ...result.items.filter((row) => !existing.has(row.id))],
        };
      } else history.value = result;
    } catch (cause) {
      if (!disposed && request === historyRequest) historyError.value = message(cause);
    } finally {
      if (!disposed && request === historyRequest) historyBusy.value = false;
    }
  }

  function setHistoryOpen(open: boolean) {
    historyOpen.value = open;
    if (open && !history.value && !historyBusy.value) void loadHistory();
  }
  function onVisible() {
    if (document.visibilityState === 'visible') void refresh(false);
  }
  onMounted(() => {
    void refresh();
    timer = setInterval(onVisible, 30000);
    document.addEventListener('visibilitychange', onVisible);
  });
  onUnmounted(() => {
    disposed = true;
    ++historyRequest;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  });

  return {
    health,
    busy,
    error,
    pollError,
    summary,
    attention,
    latestSources,
    history,
    historyOpen,
    historyBusy,
    historyError,
    source,
    refresh,
    loadHistory,
    setHistoryOpen,
  };
}
