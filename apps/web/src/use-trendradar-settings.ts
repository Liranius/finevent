import { computed, onMounted, onUnmounted, ref } from 'vue';

import { api, ApiError } from './api';

type Section = 'sources' | 'keywords';
interface Settings {
  sources: { id: string; name: string; enabled: boolean }[];
  keywords: string;
  source_revision: string;
  keyword_revision: string;
  undo_sources: boolean;
  undo_keywords: boolean;
}
export function useTrendRadarSettings(onExpired: () => void) {
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
  });
  const endpoint = 'news/trendradar-settings';
  const base = ref<Settings | null>(null);
  const selected = ref<string[]>([]);
  const words = ref('');
  const busy = ref(false);
  const error = ref('');
  const notice = ref('');
  const lastSection = ref<Section>();
  // A missing write acknowledgement leaves the server's selection unknown until a save or read.
  const unconfirmedSources = ref(false);
  const sourceChanged = computed(
    () =>
      unconfirmedSources.value ||
      base.value?.sources.some((s) => s.enabled !== selected.value.includes(s.id)),
  );
  const wordsChanged = computed(() => base.value !== null && words.value !== base.value.keywords);

  function accept(result: Settings, section?: Section, submittedSources?: string[]) {
    const keepSources = section === 'keywords' && sourceChanged.value;
    const keepWords = section === 'sources' && wordsChanged.value;
    if (base.value && keepSources) {
      result.sources = base.value.sources;
      result.source_revision = base.value.source_revision;
      result.undo_sources = base.value.undo_sources;
    } else if (!submittedSources || selected.value === submittedSources) {
      // Checkbox changes replace the array. Keep edits made while this snapshot was saving.
      selected.value = result.sources.filter((s) => s.enabled).map((s) => s.id);
    }
    if (base.value && keepWords) {
      result.keywords = base.value.keywords;
      result.keyword_revision = base.value.keyword_revision;
      result.undo_keywords = base.value.undo_keywords;
    } else words.value = result.keywords;
    base.value = result;
  }

  async function request(section?: Section, mode: 'read' | 'save' | 'undo' = 'read') {
    if (busy.value) return;
    busy.value = true;
    lastSection.value = section;
    error.value = '';
    notice.value = '';
    const submittedSources = section === 'sources' && mode === 'save' ? selected.value : undefined;
    try {
      const payload =
        mode === 'read'
          ? undefined
          : {
              section,
              revision:
                section === 'sources' ? base.value?.source_revision : base.value?.keyword_revision,
              ...(mode === 'undo' ? { undo: true } : { value: submittedSources ?? words.value }),
            };
      const result = await api<Settings>(endpoint, payload ? 'PUT' : 'GET', payload);
      if (disposed) return;
      accept(result, section, submittedSources);
      if (section !== 'keywords') unconfirmedSources.value = false;
      if (mode !== 'read') {
        notice.value =
          (section === 'sources' ? '采集来源' : '日报关键词') +
          (mode === 'undo' ? '已恢复上一版' : '已保存') +
          '，等待下一轮采集。';
      }
    } catch (cause) {
      if (disposed) return;
      if (
        section === 'sources' &&
        mode === 'save' &&
        (!(cause instanceof ApiError) || cause.status >= 500)
      ) {
        unconfirmedSources.value = true;
      }
      if (cause instanceof ApiError && cause.status === 401) onExpired();
      error.value = cause instanceof Error ? cause.message : '配置读取失败。';
      if (cause instanceof ApiError) return cause.status;
    } finally {
      busy.value = false;
    }
  }
  onMounted(() => void request());

  return {
    base,
    selected,
    words,
    busy,
    error,
    notice,
    lastSection,
    sourceChanged,
    wordsChanged,
    request,
  };
}
