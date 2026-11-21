import { createApp } from 'vue';
import { createVuetify } from 'vuetify';
import { md3 } from 'vuetify/blueprints';
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg';
import { zhHans } from 'vuetify/locale';
import 'vuetify/styles';

import ReaderSample from './ReaderSample.vue';

import './controls.css';

const vuetify = createVuetify({
  blueprint: md3,
  icons: { defaultSet: 'mdi', aliases, sets: { mdi } },
  locale: { locale: 'zhHans', messages: { zhHans } },
  theme: {
    defaultTheme: 'system',
    themes: {
      light: {
        colors: {
          primary: '#185abc',
          'on-primary': '#fff',
          background: '#fff',
          surface: '#fff',
          'on-surface': '#202124',
          'surface-container': '#f2f3f5',
        },
      },
      dark: {
        dark: true,
        colors: {
          primary: '#9bc2ff',
          'on-primary': '#14345d',
          background: '#121212',
          surface: '#121212',
          'on-surface': '#e4e4e4',
          'surface-container': '#202020',
        },
      },
    },
  },
});

createApp(ReaderSample).use(vuetify).mount('#app');
