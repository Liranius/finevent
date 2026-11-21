import { Dark, Quasar } from 'quasar';
import zhCN from 'quasar/lang/zh-CN';
import { createApp, watch } from 'vue';

import App from './App.vue';
import { savedAppearance } from './appearance';
import { createAppRouter } from './router';
import { vuetify } from './theme';

import 'vuetify/styles';

import 'virtual:finevent-theme.css';
import 'quasar/dist/quasar.prod.css';
import './assets/main.css';
import './assets/reader-search.css';
import './assets/shell.css';
import './assets/settings.css';
import './assets/calendar.css';
import './assets/news.css';
import './assets/reader-extras.css';

const router = createAppRouter();
const app = createApp(App)
  // TODO: 业务页在第 2 至 4 步迁移后，移除正式入口的 Quasar 注册和样式。
  .use(Quasar, { lang: zhCN, config: { dark: savedAppearance() } })
  .use(vuetify)
  .use(router);
watch(
  () => Dark.isActive,
  (dark) => {
    void vuetify.theme.change(dark ? 'dark' : 'light');
    document.documentElement.classList.toggle('v-theme--dark', dark);
    document.documentElement.classList.toggle('v-theme--light', !dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
  },
  { immediate: true },
);
void router.isReady().then(() => app.mount('#app'));
