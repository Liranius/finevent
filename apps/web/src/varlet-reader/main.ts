import { createApp } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';

import App from './PilotApp.vue';
import Reader from './PilotReader.vue';
import '@varlet/ui/es/app-bar/style/index.mjs';
import '@varlet/ui/es/button/style/index.mjs';
import '@varlet/ui/es/cell/style/index.mjs';
import '@varlet/ui/es/icon/style/index.mjs';
import '@varlet/ui/es/input/style/index.mjs';
import '@varlet/ui/es/list/style/index.mjs';
import '@varlet/ui/es/loading/style/index.mjs';
import '@varlet/ui/es/menu-select/style/index.mjs';
import '@varlet/ui/es/pull-refresh/style/index.mjs';

import 'virtual:varlet-md3.css';
import './reader.css';

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/news', name: 'news', component: Reader },
    { path: '/news/:id([1-9][0-9]*)', name: 'news-detail', component: Reader },
    {
      path: '/:pathMatch(.*)*',
      redirect: (to) => {
        const id = new URLSearchParams(to.path.slice(1)).get('news');
        return id && /^[1-9][0-9]*$/.test(id)
          ? { name: 'news-detail', params: { id } }
          : { name: 'news' };
      },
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
