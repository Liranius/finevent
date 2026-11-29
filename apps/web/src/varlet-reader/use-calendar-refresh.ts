import { onMounted, onUnmounted } from 'vue';

export function useCalendarRefresh(refresh: () => void, interval = 30_000) {
  function whenVisible() {
    if (document.visibilityState === 'visible') refresh();
  }
  let timer: ReturnType<typeof setInterval>;
  onMounted(() => {
    timer = setInterval(whenVisible, interval);
    document.addEventListener('visibilitychange', whenVisible);
  });
  onUnmounted(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', whenVisible);
  });
}
