import type { LocationQuery } from 'vue-router';

export interface ReaderFilters {
  category: string;
  industry: string;
  source: string;
  importance: string;
  order: string;
  range: string;
}
export type FilterKey = keyof ReaderFilters;
interface Choice {
  value: string;
  label: string;
}
interface Field {
  key: FilterKey;
  label: string;
  options: Choice[];
}

export const defaults: ReaderFilters = {
  category: '',
  industry: '',
  importance: '0',
  source: '',
  range: '0',
  order: 'discovered',
};

export const searchDefaults = {
  q: '',
  category: '',
  industry: '',
  importance: '0',
  source: '',
  from: '',
  to: '',
  order: 'discovered',
};
export type ReportQuery = typeof searchDefaults;

export const searchOrders = [
  { value: 'discovered', label: '首次记录从新到旧' },
  { value: 'discovered_asc', label: '首次记录从旧到新' },
  { value: 'published', label: '发布时间从新到旧' },
];

const recentKey = 'finevent.recent-searches';
export function recentSearches(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    return Array.isArray(list)
      ? list.filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, 10)
      : [];
  } catch {
    return [];
  }
}
export function writeRecentSearches(words: string[]) {
  try {
    localStorage.setItem(recentKey, JSON.stringify(words));
  } catch {
    /* Search also works when browser storage is unavailable. */
  }
  return words;
}
export function addRecentSearch(words: string[], word: string) {
  return writeRecentSearches(
    [word, ...words.filter((w) => w.toLocaleLowerCase() !== word.toLocaleLowerCase())].slice(0, 10),
  );
}

export function readSearch(query: LocationQuery): ReportQuery {
  const values = { ...searchDefaults };
  for (const key of Object.keys(values) as (keyof ReportQuery)[]) {
    if (typeof query[key] === 'string') values[key] = query[key];
  }
  return values;
}
export function searchLocation(values: ReportQuery) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key, value]) => value !== searchDefaults[key as keyof ReportQuery],
    ),
  );
}
function midnight(day: string) {
  const ms = Date.parse(day + 'T00:00:00+08:00');
  return /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(ms) &&
    new Date(ms + 8 * 3600000).toISOString().slice(0, 10) === day
    ? ms / 1000
    : NaN;
}
export function dateError({ from, to }: ReportQuery) {
  if (!from && !to) return;
  if (!Number.isFinite(midnight(from))) return { field: 'from', message: '请填写有效的开始日期。' };
  if (!Number.isFinite(midnight(to)) || to < from)
    return { field: 'to', message: '请填写有效的结束日期，且不早于开始日期。' };
}
export function feedQuery(values: ReportQuery) {
  const { from, to, ...filters } = values;
  const query = new URLSearchParams({ ...filters, q: filters.q.trim() });
  if (from) query.set('since', String(midnight(from)));
  if (to) query.set('until', String(midnight(to) + 86400));
  return query;
}

export function searchFields(
  categories: Choice[],
  industries: Choice[],
  sources: Choice[],
): Field[] {
  return [
    {
      key: 'category',
      label: '类别',
      options: [{ value: '', label: '全部类别' }, ...categories],
    },
    {
      key: 'industry',
      label: '提及行业',
      options: [{ value: '', label: '全部行业' }, ...industries],
    },
    {
      key: 'importance',
      label: '规则重要性',
      options: [
        { value: '0', label: '全部重要性' },
        { value: '2', label: '关注及以上' },
        { value: '3', label: '重要' },
      ],
    },
    {
      key: 'source',
      label: '来源',
      options: [{ value: '', label: '全部来源' }, ...sources],
    },
    {
      key: 'range',
      label: '首次记录范围',
      options: [
        { value: '0', label: '全部留存' },
        { value: '1', label: '近 24 小时' },
        { value: '7', label: '近 7 天' },
        { value: '30', label: '近 30 天' },
      ],
    },
    {
      key: 'order',
      label: '排序',
      options: [
        { value: 'discovered', label: '首次记录优先' },
        { value: 'published', label: '来源发布优先' },
      ],
    },
  ];
}
