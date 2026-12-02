import { computed, onUnmounted, ref } from 'vue';

import { api, ApiError } from './api';
import type { CalendarEvent } from './calendar';

type Time = Pick<CalendarEvent, 'start' | 'end' | 'precision'>;
export const importLabels = {
  add: '新增',
  reschedule: '改期',
  cancel: '取消',
  update: '更新',
} as const;
interface Preview {
  token: string;
  total: number;
  unchanged: number;
  stale: number;
  already_imported: boolean;
  changes: {
    action: keyof typeof importLabels;
    title: string;
    previous_title?: string;
    previous_status?: string;
    status: string;
    before?: Time;
    after: Time;
  }[];
}

export function useBLSCalendarImport(onImported: () => void, onExpired: () => void) {
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
  });
  const file = ref<File | null>(null);
  const preview = ref<Preview | null>(null);
  const busy = ref(false);
  const message = ref('');
  const error = ref('');
  const visibleRows = ref(12);
  const summary = computed(() => {
    if (!preview.value) return '';
    const counts = { add: 0, reschedule: 0, cancel: 0, update: 0 };
    for (const change of preview.value.changes) counts[change.action]++;
    const parts = Object.entries(importLabels)
      .filter(([key]) => counts[key as keyof typeof counts])
      .map(([key, label]) => `${label} ${counts[key as keyof typeof counts]} 项`);
    if (preview.value.unchanged) parts.push(`未变化 ${preview.value.unchanged} 项`);
    if (preview.value.stale) parts.push(`跳过旧版本 ${preview.value.stale} 项`);
    return parts.join(' · ');
  });

  function reset() {
    file.value = null;
    preview.value = null;
    error.value = '';
    message.value = '';
    visibleRows.value = 12;
  }

  async function inspectFile(selected?: File) {
    if (busy.value) return;
    reset();
    if (!selected) return;
    if (selected.size > 2 * 1024 * 1024) {
      error.value = '文件超过 2 MiB，请重新选择。';
      return;
    }
    file.value = selected;
    await submit(false);
  }

  async function submit(confirm: boolean) {
    const token = preview.value?.token;
    if (!file.value || busy.value || (confirm && (!token || !preview.value?.changes.length)))
      return;
    busy.value = true;
    error.value = '';
    const suffix = confirm && token ? `?confirm=${encodeURIComponent(token)}` : '';
    try {
      const result = await api<Preview>(`calendar-imports/bls${suffix}`, 'POST', file.value);
      if (disposed) return;
      if (result.already_imported || confirm) {
        reset();
        message.value = result.already_imported
          ? '此文件已导入。'
          : `已导入 ${result.changes.length} 项事件变更。`;
        onImported();
      } else {
        preview.value = result;
      }
    } catch (cause) {
      if (disposed) return;
      if (cause instanceof ApiError && cause.status === 401) onExpired();
      preview.value = null;
      error.value =
        cause instanceof ApiError && cause.status === 409
          ? '事件在预览后发生变化，请重新预览。'
          : cause instanceof Error
            ? cause.message
            : '文件读取失败，请重试。';
    } finally {
      busy.value = false;
    }
  }

  return { file, preview, busy, message, error, visibleRows, summary, inspectFile, submit, reset };
}
