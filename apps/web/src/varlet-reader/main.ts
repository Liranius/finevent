import { createApp } from 'vue';
import { createWebHistory } from 'vue-router';

import { createAppRouter } from '../router';
import { registerWorker } from './app-update';
import App from './PilotApp.vue';
import '@varlet/ui/es/alert/style/index.mjs';
import '@varlet/ui/es/app-bar/style/index.mjs';
import '@varlet/ui/es/bottom-navigation/style/index.mjs';
import '@varlet/ui/es/bottom-navigation-item/style/index.mjs';
import '@varlet/ui/es/button/style/index.mjs';
import '@varlet/ui/es/card/style/index.mjs';
import '@varlet/ui/es/cell/style/index.mjs';
import '@varlet/ui/es/checkbox/style/index.mjs';
import '@varlet/ui/es/checkbox-group/style/index.mjs';
import '@varlet/ui/es/chip/style/index.mjs';
import '@varlet/ui/es/code/style/index.mjs';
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
import '@varlet/ui/es/slider/style/index.mjs';
import '@varlet/ui/es/snackbar/style/index.mjs';
import '@varlet/ui/es/sticky/style/index.mjs';
import '@varlet/ui/es/switch/style/index.mjs';
import '@varlet/ui/es/tabs-items/style/index.mjs';
import '@varlet/ui/es/tab-item/style/index.mjs';
import '@varlet/ui/es/tab/style/index.mjs';
import '@varlet/ui/es/tabs/style/index.mjs';
import '@varlet/ui/es/tooltip/style/index.mjs';
import '@varlet/ui/es/uploader/style/index.mjs';

import 'virtual:varlet-md3.css';
import 'virtual:finevent-icons.css';
import '@varlet/ui/es/styles/elevation.css';
import './reader.css';

const router = createAppRouter(createWebHistory(import.meta.env.BASE_URL));
const app = createApp(App).use(router);
// Finish evaluating the entry before rendering, without waiting for lazy route modules.
queueMicrotask(() => app.mount('#app'));

void registerWorker();
