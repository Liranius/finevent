import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Each visible step gets a history entry so system Back and Escape take the same path.
export function useOverlayNavigation(names: string[]) {
  const route = useRoute();
  const router = useRouter();
  const panel = computed(() => (typeof route.query.panel === 'string' ? route.query.panel : ''));
  const visible = computed(() => names.includes(panel.value));
  // Keep the departing sheet intact while Vuetify animates it offscreen.
  const view = computed<string>((previous) =>
    visible.value ? panel.value : (previous ?? names[0] ?? ''),
  );
  const item = computed<string>((previous) =>
    visible.value
      ? typeof route.query.item === 'string'
        ? route.query.item
        : ''
      : (previous ?? ''),
  );

  function panelRoute(name: string, id?: string, replace = false) {
    return {
      path: route.path,
      query: { ...route.query, panel: name, item: id },
      hash: route.hash,
      state: {
        overlayDepth:
          (panel.value ? Number(router.options.history.state.overlayDepth) || 0 : 0) +
          (replace ? 0 : 1),
      },
    };
  }

  function show(name: string, id?: string, replace = false) {
    return router.push({ ...panelRoute(name, id, replace), replace });
  }

  function close(all = false) {
    if (!panel.value) return;
    const depth = Number(router.options.history.state.overlayDepth);
    if (depth > 0) router.go(all ? -depth : -1);
    else
      void router.replace({
        path: route.path,
        query: { ...route.query, panel: undefined, item: undefined },
        hash: route.hash,
      });
  }
  return { panel, view, visible, item, panelRoute, show, close };
}
