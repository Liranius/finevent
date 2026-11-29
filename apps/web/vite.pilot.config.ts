import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import icons from '@varlet/unplugin-icon-builder/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig, normalizePath } from 'vite';

import { varletTheme } from './config/varlet-theme';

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
      name: 'varlet-reader-pilot',
      enforce: 'pre',
      generateBundle() {
        for (const fileName of ['demo-calendar.txt', 'demo-fund-announcement.txt']) {
          this.emitFile({
            type: 'asset',
            fileName,
            // Plain-text navigation can inherit a legacy encoding in Chinese browsers.
            source:
              '\uFEFF' +
              readFileSync(
                new URL('../server/testdata/varlet-preview/' + fileName, import.meta.url),
                'utf8',
              ),
          });
        }
      },
      configurePreviewServer(server) {
        // Serve the same page routes as the deployment snippet, with the static entry's CSP.
        server.middlewares.use((req, res, next) => {
          const path = (req.url ?? '').split('?')[0];
          if (/^\/finevent\/api\/v1\/fund-drafts(?:\/|$)/.test(path)) {
            const methods = path.endsWith('/confirm') ? ['POST'] : ['GET', 'HEAD'];
            if (path === '/finevent/api/v1/fund-drafts') methods.push('POST');
            if (!methods.includes(req.method ?? '')) {
              res.writeHead(405, { Allow: methods.join(', ') }).end();
              return;
            }
          }
          if (/^\/finevent\/api\/v1\/calendar(?:-snapshots)?(?:\/|$)/.test(path)) {
            const methods = ['GET', 'HEAD'];
            if (path === '/finevent/api/v1/calendar') methods.push('POST');
            if (/^\/finevent\/api\/v1\/calendar\/[a-f0-9]{32}$/.test(path)) methods.push('PUT');
            if (!methods.includes(req.method ?? '')) {
              res.writeHead(405, { Allow: methods.join(', ') }).end();
              return;
            }
          }
          if (
            (req.method === 'GET' || req.method === 'HEAD') &&
            /^\/finevent\/(?:news(?:\/(?:[1-9][0-9]*|search|results))?|calendar(?:\/events\/[\w-]+)?)\/?(?:\?|$)/.test(
              req.url ?? '',
            )
          ) {
            req.url = '/finevent/index.html';
          }
          next();
        });
      },
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => html.replace('/src/main.ts', '/src/varlet-reader/main.ts'),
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
  build: {
    rolldownOptions: { input: ['index.html', 'preview/analysis-states.html'] },
    outDir: fileURLToPath(new URL('../../.validation/varlet-reader/dist', import.meta.url)),
    emptyOutDir: true,
  },
  preview: {
    host: process.env.FINEVENT_PILOT_HOST ?? '127.0.0.1',
    port: Number(process.env.FINEVENT_PILOT_PORT ?? 4194),
    strictPort: true,
    cors: false,
    https:
      process.env.FINEVENT_PILOT_CERT && process.env.FINEVENT_PILOT_KEY
        ? {
            cert: readFileSync(process.env.FINEVENT_PILOT_CERT),
            key: readFileSync(process.env.FINEVENT_PILOT_KEY),
          }
        : undefined,
    headers: {
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
    proxy: {
      '^/finevent/api/v1/reminders/events/[a-f0-9]{32}(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
      '^/finevent/api/v1/fund-drafts(?:/[a-f0-9]{64}(?:/confirm)?)?(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
      '^/finevent/api/v1/calendar-snapshots/[a-zA-Z0-9_-]+(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
      '^/finevent/api/v1/(?:session|login|logout|ai|calendar-link-search|calendar(?:/[a-f0-9]{32}(?:/news-links)?)?|news(?:/meta|/changes|/[1-9][0-9]*(?:/analysis|/calendar-links(?:/[a-f0-9]{32})?)?)?)(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
    },
  },
});
