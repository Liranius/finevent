import type { Router, RouteLocationNormalizedLoaded, RouteLocationRaw } from 'vue-router';

export interface ReaderPosition {
  lastSelected?: number;
  lastRead?: number;
  readVisit?: string;
  focusRow?: boolean;
  rowTop?: number;
  anchorTime?: number;
  pages?: number;
  scrollTop?: number;
}
export type NewsNavigation = Record<string, ReaderPosition>;
export type ArticleSequence = { ids: number[]; cursor: string; query: string; readVisit?: string };
export interface CalendarNavigation {
  lastEvent?: string;
  rowTop?: number;
  month: string;
  day: string;
  layout: 'month' | 'agenda';
  filter: string;
}

export function linkedOrigin(
  router: Router,
  name: 'news-detail' | 'calendar-event' | 'news-notifications' | 'reminder-history',
) {
  const { back, linkedFrom } = router.options.history.state;
  return typeof back === 'string' && linkedFrom === back && router.resolve(back).name === name;
}

// A plain click on the record we just came from reuses its existing history entry.
export function returnToLinkedItem(router: Router, event: MouseEvent, target: RouteLocationRaw) {
  const { back, linkedFrom } = router.options.history.state;
  if (
    typeof back !== 'string' ||
    back !== linkedFrom ||
    router.resolve(back).path !== router.resolve(target).path
  )
    return false;
  event.preventDefault();
  router.back();
  return true;
}

// Direct links have no preceding list entry. Replacing them avoids leaving the
// application or creating a detail -> list -> back-to-detail loop.
export function returnToList(router: Router, name: 'calendar' | 'news' | 'settings') {
  const target = { name };
  if (router.options.history.state.back === router.resolve(target).fullPath) router.back();
  else void router.replace(target);
}

export function returnToSearch(router: Router) {
  const previous = router.options.history.state.back;
  if (typeof previous === 'string' && router.resolve(previous).name === 'news-search') {
    router.back();
  } else {
    void router.replace({ name: 'news-search', query: router.currentRoute.value.query });
  }
}

// All routed pages share this scrollport, including during history restoration.
export function workspaceScroll(): HTMLElement {
  const scrollport = document.getElementById('workspace-scroll');
  if (!scrollport) throw new Error('工作区滚动容器尚未挂载');
  return scrollport;
}

export function sectionBack(router: Router, route: RouteLocationNormalizedLoaded) {
  const back = router.options.history.state.back;
  if (
    route.name === 'news-detail' &&
    typeof back === 'string' &&
    ['news', 'news-results'].includes(String(router.resolve(back).name))
  ) {
    return {
      label: router.resolve(back).name === 'news-results' ? '搜索结果' : '报道列表',
      go: () => router.back(),
    };
  }
  if (
    (route.name === 'news-detail' || route.name === 'news-search') &&
    typeof back === 'string' &&
    router.resolve(back).name === 'news-detail'
  )
    return { label: '报道详情', go: () => router.back() };
  if (
    route.name === 'news-search' &&
    typeof back === 'string' &&
    router.resolve(back).name === 'calendar-event'
  )
    return { label: '日程详情', go: () => router.back() };
  const origins =
    route.name === 'news-detail'
      ? (['news-notifications', 'calendar-event'] as const)
      : route.name === 'calendar-event'
        ? (['reminder-history', 'news-detail'] as const)
        : [];
  for (const name of origins) {
    if (linkedOrigin(router, name)) {
      const labels = {
        'news-notifications': '报道通知记录',
        'calendar-event': '事件详情',
        'reminder-history': '提醒记录',
        'news-detail': '报道详情',
      };
      return { label: labels[name], go: () => router.back() };
    }
  }
  const section = route.meta.settings
    ? 'settings'
    : route.meta.workspace === 'calendar'
      ? 'calendar'
      : 'news';
  const labels = { settings: '设置', calendar: '财经日历', news: '报道列表' };
  return { label: labels[section], go: () => returnToList(router, section) };
}
