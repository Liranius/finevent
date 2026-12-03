import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import icons from '@varlet/unplugin-icon-builder/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig, normalizePath } from 'vite';
import vueDevTools from 'vite-plugin-vue-devtools';

import { readerPages } from './config/reader-pages.ts';
import { varletTheme } from './config/varlet-theme.ts';

const apiTarget = process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787';
const themeId = 'virtual:varlet-md3.css';
const policyFile = new URL('../../deploy/finevent.nginx.conf', import.meta.url);
const policy = readFileSync(policyFile, 'utf8').match(
  /add_header Content-Security-Policy "([^"]+)"/,
)?.[1];
if (!policy) throw new Error('Missing deployment CSP');

function themeCSS(mode: 'light' | 'dark') {
  const rules = Object.entries(varletTheme(mode))
    .map(([key, value]) => `${key}:${String(value)};`)
    .join('');
  return `:root[data-theme="${mode}"]{color-scheme:${mode};${rules}}`;
}

export default defineConfig({
  base: '/finevent/',
  appType: 'mpa',
  plugins: [
    vue(),
    vueDevTools(),
    icons({
      dir: fileURLToPath(new URL('./src/varlet-reader/icons', import.meta.url)),
      namespace: 'finevent',
      name: 'finevent-icons',
      moduleId: 'virtual:finevent-icons.css',
      generatedFilename: fileURLToPath(
        new URL('./node_modules/.cache/finevent-icons/finevent-icons.css', import.meta.url),
      ),
      base64: false,
    }),
    {
      name: 'finevent-reader',
      enforce: 'pre',
      configureServer(server) {
        server.middlewares.use(readerPages);
      },
      configurePreviewServer(server) {
        server.middlewares.use(readerPages);
      },
      resolveId(id) {
        if (id === themeId) return '\0' + id;
      },
      load(id) {
        if (id === '\0' + themeId) return themeCSS('light') + themeCSS('dark');
      },
      transform(code, id) {
        if (normalizePath(id).endsWith('/.cache/finevent-icons/finevent-icons.css')) {
          // Keep this small font same-origin under CSP, with a content hash for the PWA cache.
          return code.replace(/finevent-icons\.ttf\?_t=\d+/, 'finevent-icons.ttf?no-inline');
        }
        if (!id.endsWith('.css') || !id.includes('/@varlet/ui/')) return;
        if (id.endsWith('/icon/icon.css')) {
          // Serve the packaged font from the same origin for the deployment CSP.
          code = code.replace(
            /url\("data:font\/truetype;[^"]+"\)/,
            'url("@varlet/icons/dist/fonts/varlet-icons-webfont.ttf")',
          );
        }
        // Either entry's CSS chunk can load first. Establish the order at first use.
        return `@layer base, varlet;\n@layer varlet {\n${code}\n}`;
      },
    },
  ],
  build: { manifest: true },
  server: {
    proxy: {
      '/finevent/api/': apiTarget,
      '/finevent/healthz': apiTarget,
    },
  },
  preview: {
    cors: false,
    headers: {
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
    proxy: {
      '/finevent/healthz': apiTarget,
      '^/finevent/api/v1/reminders/events/[a-f0-9]{32}(?:\\?|$)': apiTarget,
      '^/finevent/api/v1/news/trendradar-settings/check$': apiTarget,
      '^/finevent/api/v1/fund-drafts(?:/[a-f0-9]{64}(?:/confirm)?)?(?:\\?|$)': apiTarget,
      '^/finevent/api/v1/calendar-snapshots/[a-zA-Z0-9_-]+(?:\\?|$)': apiTarget,
      '^/finevent/api/v1/(?:session|login|logout|status|calendar-imports/bls|push/(?:subscriptions(?:/[1-9][0-9]*)?|tests|results/[1-9][0-9]*|receipt)|ai(?:/settings|/analyses/[^/?]+)?|news-push(?:/settings)?|reminders(?:/settings)?|calendar-link-search|calendar(?:/[a-f0-9]{32}(?:/news-links)?)?|news(?:/meta|/changes|/source-health|/source-failures|/trendradar-settings|/[1-9][0-9]*(?:/analysis|/calendar-links(?:/[a-f0-9]{32})?)?)?)(?:\\?|$)':
        apiTarget,
    },
  },
});
