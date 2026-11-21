import type { Plugin } from 'vite';
import { createVuetify } from 'vuetify';
import { md3 } from 'vuetify/blueprints';

// The production policy serves styles from same-origin files. Compile both theme
// classes into the application stylesheet so the offline cache versions them too.
export function readerThemeStyles(): Plugin {
  const id = 'virtual:finevent-theme.css';
  return {
    name: 'finevent-theme',
    resolveId(source) {
      if (source === id) return '\0' + id;
    },
    load(source) {
      if (source !== '\0' + id) return;
      return createVuetify({
        blueprint: md3,
        theme: {
          themes: {
            light: {
              colors: {
                primary: '#185abc',
                'on-primary': '#fff',
                background: '#fff',
                surface: '#fff',
                'on-surface': '#202124',
                'surface-container': '#f2f3f5',
                'surface-container-low': '#f5f6f8',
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
                'surface-container-low': '#1d1e21',
              },
            },
          },
        },
      }).theme.styles.value;
    },
  };
}
