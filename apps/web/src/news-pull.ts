import { onMounted, onUnmounted, ref } from 'vue';

import { workspaceScroll } from './workspace-navigation';

// A horizontal or multi-touch gesture belongs to the browser, including Android edge back.
export function useNewsPull(available: () => boolean, refresh: () => Promise<void>) {
  const hint = ref('');
  let start: { x: number; y: number } | undefined;
  let distance = 0;
  const listeners = new AbortController();
  function cancel() {
    start = undefined;
    distance = 0;
    hint.value = '';
  }
  onMounted(() => {
    const scroll = workspaceScroll();
    const passive = { passive: true, signal: listeners.signal };
    scroll.addEventListener(
      'touchstart',
      (event) => {
        cancel();
        if (
          !available() ||
          !matchMedia('(width < 850px)').matches ||
          scroll.scrollTop > 0 ||
          event.touches.length !== 1 ||
          !(event.target instanceof Element) ||
          event.target.closest(
            'button:not(.news-title), input, select, textarea, a, summary, .reader-search-area',
          )
        )
          return;
        const point = event.touches[0]!;
        if (point.clientX < 20 || point.clientX > scroll.clientWidth - 20) return;
        start = { x: point.clientX, y: point.clientY };
      },
      passive,
    );
    scroll.addEventListener(
      'touchmove',
      (event) => {
        if (!start) return;
        const point = event.touches[0];
        if (!point || event.touches.length !== 1 || !available() || scroll.scrollTop > 0)
          return cancel();
        const dy = point.clientY - start.y;
        if (dy < 0 || Math.abs(point.clientX - start.x) > Math.max(10, dy)) return cancel();
        distance = dy;
        if (dy < 8) {
          hint.value = '';
          return;
        }
        if (event.cancelable) event.preventDefault();
        hint.value = dy >= 72 ? '松开刷新' : '下拉刷新';
      },
      { passive: false, signal: listeners.signal },
    );
    scroll.addEventListener(
      'touchend',
      () => {
        const trigger = !!start && distance >= 72 && available() && scroll.scrollTop <= 0;
        cancel();
        if (trigger) void refresh();
      },
      passive,
    );
    scroll.addEventListener('touchcancel', cancel, passive);
  });
  onUnmounted(() => listeners.abort());
  return { hint, cancel };
}
