import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useOverlayNavigation } from '../overlay-navigation';

const reportPanels = [
  'record',
  'revision',
  'snapshot',
  'calls',
  'link-search',
  'link-confirm',
  'link-edit',
  'link-evidence',
  'link-remove',
  'link-menu',
  'quote',
];

// Varlet teleports each modal to body. A departing modal can overlap the next one.
const modals = new Set<() => boolean>();
export function useModalBackground(shown: () => boolean) {
  const app = document.getElementById('app');
  watch(
    shown,
    (visible, _, onCleanup) => {
      if (!visible || !app) return;
      modals.add(shown);
      app.inert = true;
      onCleanup(() => {
        modals.delete(shown);
        app.inert = modals.size > 0;
      });
    },
    { immediate: true },
  );
}

// Remember the actual control, including which occurrence of a citation was used.
export function useReportPanels(names = reportPanels) {
  const router = useRouter();
  const route = useRoute();
  const navigation = useOverlayNavigation(names);
  function remember(target: HTMLElement) {
    router.options.history.replace(route.fullPath, {
      reportFocus: target.id,
      reportTop: target.getBoundingClientRect().top,
      panelScroll: target.closest('.report-panel-body')?.scrollTop ?? null,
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
  const { reportFocus, reportTop, panelScroll, resultScroll } = window.history.state ?? {};
  const target = typeof reportFocus === 'string' && document.getElementById(reportFocus);
  if (!target || !scope.contains(target) || !target.getClientRects().length) return false;
  const results = target.closest('.event-results');
  if (results) results.scrollTop = resultScroll;
  const port = target.closest('.report-panel-body, .reader-scroll');
  // A returning popup may still be translating or scaling. Its scroll offset is in layout coordinates.
  if (port?.classList.contains('report-panel-body') && typeof panelScroll === 'number')
    port.scrollTop = panelScroll;
  else if (port && typeof reportTop === 'number')
    port.scrollTop += target.getBoundingClientRect().top - reportTop;
  target.focus({ preventScroll: true });
  return true;
}
