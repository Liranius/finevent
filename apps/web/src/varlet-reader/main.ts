import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';

import CalendarReader from './CalendarReader.vue';
import LinkedEventReader from './LinkedEventReader.vue';
import App from './PilotApp.vue';
import Reader from './PilotReader.vue';
import '@varlet/ui/es/alert/style/index.mjs';
import '@varlet/ui/es/app-bar/style/index.mjs';
import '@varlet/ui/es/bottom-navigation/style/index.mjs';
import '@varlet/ui/es/bottom-navigation-item/style/index.mjs';
import '@varlet/ui/es/button/style/index.mjs';
import '@varlet/ui/es/card/style/index.mjs';
import '@varlet/ui/es/cell/style/index.mjs';
import '@varlet/ui/es/checkbox/style/index.mjs';
import '@varlet/ui/es/chip/style/index.mjs';
import '@varlet/ui/es/collapse/style/index.mjs';
import '@varlet/ui/es/collapse-item/style/index.mjs';
import '@varlet/ui/es/date-input/style/index.mjs';
import '@varlet/ui/es/date-picker/style/index.mjs';
import '@varlet/ui/es/dialog/style/index.mjs';
import '@varlet/ui/es/divider/style/index.mjs';
import '@varlet/ui/es/menu-select/style/index.mjs';
import '@varlet/ui/es/ellipsis/style/index.mjs';
import '@varlet/ui/es/fab/style/index.mjs';
import '@varlet/ui/es/icon/style/index.mjs';
import '@varlet/ui/es/form/style/index.mjs';
import '@varlet/ui/es/form-details/style/index.mjs';
import '@varlet/ui/es/input/style/index.mjs';
import '@varlet/ui/es/link/style/index.mjs';
import '@varlet/ui/es/list/style/index.mjs';
import '@varlet/ui/es/loading/style/index.mjs';
import '@varlet/ui/es/popup/style/index.mjs';
import '@varlet/ui/es/pull-refresh/style/index.mjs';
import '@varlet/ui/es/select/style/index.mjs';
import '@varlet/ui/es/segmented-buttons/style/index.mjs';
import '@varlet/ui/es/snackbar/style/index.mjs';
import '@varlet/ui/es/sticky/style/index.mjs';
import '@varlet/ui/es/tabs-items/style/index.mjs';
import '@varlet/ui/es/tab-item/style/index.mjs';
import '@varlet/ui/es/tab/style/index.mjs';
import '@varlet/ui/es/tabs/style/index.mjs';
import '@varlet/ui/es/tooltip/style/index.mjs';

import 'virtual:varlet-md3.css';
import 'virtual:finevent-icons.css';
import '@varlet/ui/es/styles/elevation.css';
import './reader.css';

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', alias: '/index.html', redirect: { name: 'news', hash: '' } },
    { path: '/news', name: 'news', component: Reader },
    { path: '/news/search', name: 'news-search', component: Reader },
    { path: '/news/results', name: 'news-results', component: Reader },
    { path: '/news/:id([1-9][0-9]*)', name: 'news-detail', component: Reader },
    { path: '/calendar', name: 'calendar', component: CalendarReader },
    {
      path: '/calendar/events/:id',
      name: 'calendar-event',
      component: LinkedEventReader,
      meta: { workspace: 'calendar' },
    },
  ],
});
const app = createApp(App).use(router);
void router.isReady().then(() => app.mount('#app'));

if ('serviceWorker' in navigator) {
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      if (updating) location.reload();
    },
    { once: true },
  );
  void navigator.serviceWorker
    .register('/finevent/sw.js')
    .then((registration) => {
      const activate = () => registration.waiting?.postMessage('SKIP_WAITING');
      activate();
      registration.addEventListener('updatefound', () =>
        registration.installing?.addEventListener('statechange', activate),
      );
    })
    .catch(() => {
      /* Reading online remains available when workers are disabled. */
    });
}
