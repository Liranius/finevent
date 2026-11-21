import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Themes } from '@varlet/ui';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const themeId = 'virtual:varlet-md3.css';
const policyFile = new URL('../../deploy/finevent.nginx.conf', import.meta.url);
const policy = readFileSync(policyFile, 'utf8').match(
  /add_header Content-Security-Policy "([^"]+)"/,
)?.[1];
if (!policy) throw new Error('Missing deployment CSP');

function themeCSS(mode: string, theme: typeof Themes.md3Light) {
  const rules = Object.entries(theme)
    .map(([key, value]) => `${key}:${String(value)};`)
    .join('');
  return `:root[data-theme="${mode}"]{color-scheme:${mode};${rules}}`;
}

export default defineConfig({
  base: '/finevent/',
  appType: 'mpa',
  plugins: [
    vue(),
    {
      name: 'varlet-reader-pilot',
      enforce: 'pre',
      configurePreviewServer(server) {
        // Serve the same page routes as the deployment snippet, with the static entry's CSP.
        server.middlewares.use((req, _res, next) => {
          if (
            (req.method === 'GET' || req.method === 'HEAD') &&
            /^\/finevent\/news(?:\/(?:[1-9][0-9]*|search|results))?\/?(?:\?|$)/.test(req.url ?? '')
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
        if (id === '\0' + themeId)
          return themeCSS('light', Themes.md3Light) + themeCSS('dark', Themes.md3Dark);
      },
      transform(code, id) {
        if (!id.endsWith('/icon/icon.css') || !id.includes('/@varlet/ui/')) return;
        // Use the font shipped with the same release. The packaged CSS embeds it as a data URL.
        return code.replace(
          /url\("data:font\/truetype;[^"]+"\)/,
          'url("@varlet/icons/dist/fonts/varlet-icons-webfont.ttf")',
        );
      },
    },
  ],
  build: {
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
      '^/finevent/api/v1/(session|login|logout|news(?:/(?:[1-9][0-9]*|meta))?)(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
    },
  },
});
