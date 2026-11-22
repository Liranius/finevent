import { useRoute, useRouter } from 'vue-router';

import { useOverlayNavigation } from '../overlay-navigation';

const reportPanels = [
  'record',
  'revision',
  'snapshot',
  'link-search',
  'link-confirm',
  'link-edit',
  'link-remove',
  'link-menu',
  'quote',
];

// Remember the actual control, including which occurrence of a citation was used.
export function useReportPanels(names = reportPanels) {
  const router = useRouter();
  const route = useRoute();
  const navigation = useOverlayNavigation(names);
  function remember(target: HTMLElement) {
    router.options.history.replace(route.fullPath, {
      reportFocus: target.id,
      reportTop: target.getBoundingClientRect().top,
      resultScroll: target.closest('.event-results')?.scrollTop ?? 0,
    });
  }
  function open(name: string, event: Event, item?: string) {
    remember(event.currentTarget as HTMLElement);
    return navigation.show(name, item);
  }
  return { ...navigation, open, remember };
}

export function restoreReportFocus(scope: HTMLElement) {
  const { reportFocus, reportTop, resultScroll } = window.history.state ?? {};
  const target = typeof reportFocus === 'string' && document.getElementById(reportFocus);
  if (!target || !scope.contains(target) || !target.getClientRects().length) return false;
  const results = target.closest('.event-results');
  if (results) results.scrollTop = resultScroll;
  const port = target.closest('.report-panel-body, .reader-scroll');
  if (port && typeof reportTop === 'number')
    port.scrollTop += target.getBoundingClientRect().top - reportTop;
  target.focus({ preventScroll: true });
  return true;
}
