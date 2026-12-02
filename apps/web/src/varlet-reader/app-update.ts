import { ref } from 'vue';

export const updateAvailable = ref(false);
let worker: ServiceWorkerRegistration | undefined;
let confirmed = false;

export function applyUpdate() {
  confirmed = true;
  if (worker?.waiting) worker.waiting.postMessage('SKIP_WAITING');
  else location.reload(); // Another tab already activated the new worker.
}

export async function registerWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;
  let controller = workers.controller;
  workers.addEventListener('controllerchange', () => {
    if (controller && workers.controller !== controller) {
      if (confirmed) location.reload();
      else updateAvailable.value = true;
    }
    controller = workers.controller;
  });
  try {
    const registration = await workers.register('/finevent/sw.js');
    worker = registration;
    const checkWaiting = () => {
      if (registration.waiting && workers.controller) updateAvailable.value = true;
    };
    const watchInstall = () =>
      registration.installing?.addEventListener('statechange', checkWaiting);
    registration.addEventListener('updatefound', watchInstall);
    watchInstall();
    checkWaiting();

    function flushReceipts() {
      if (document.visibilityState === 'visible')
        registration.active?.postMessage('FLUSH_RECEIPTS');
    }
    flushReceipts();
    window.addEventListener('online', flushReceipts);
    document.addEventListener('visibilitychange', flushReceipts);
  } catch {
    // Online reading remains available when the browser disables workers.
  }
}
