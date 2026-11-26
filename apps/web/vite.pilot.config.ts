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

// Varlet derives solid and translucent colors from the same HSL channels.
const lightTheme = {
  ...Themes.md3Light,
  '--hsl-primary': '215.854, 77.358%, 41.569%', // #185ABC
  '--hsl-primary-container': '217.143, 91.304%, 90.980%', // #D3E3FD
  '--hsl-on-primary-container': 'var(--hsl-primary)',
};
const darkTheme = {
  ...Themes.md3Dark,
  '--hsl-primary': '217.091, 88.710%, 75.686%', // #8AB4F8
  '--hsl-primary-container': '218.077, 44.068%, 23.137%', // #213455
  '--hsl-on-primary': 'var(--hsl-primary-container)',
  '--hsl-on-primary-container': 'var(--hsl-primary)',
};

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
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'demo-calendar.txt',
          // Plain-text navigation can inherit a legacy encoding in Chinese browsers.
          source:
            '\uFEFF' +
            readFileSync(
              new URL('../server/testdata/varlet-preview/demo-calendar.txt', import.meta.url),
              'utf8',
            ),
        });
      },
      configurePreviewServer(server) {
        // Serve the same page routes as the deployment snippet, with the static entry's CSP.
        server.middlewares.use((req, res, next) => {
          if (
            req.url?.startsWith('/finevent/api/v1/calendar/') &&
            req.method !== 'GET' &&
            req.method !== 'HEAD'
          ) {
            res.writeHead(405, { Allow: 'GET, HEAD' }).end();
            return;
          }
          if (
            (req.method === 'GET' || req.method === 'HEAD') &&
            /^\/finevent\/(?:news(?:\/(?:[1-9][0-9]*|search|results))?|calendar\/events\/[\w-]+)\/?(?:\?|$)/.test(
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
        if (id === '\0' + themeId)
          return themeCSS('light', lightTheme) + themeCSS('dark', darkTheme);
      },
      transform(code, id) {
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
      '^/finevent/api/v1/(?:session|login|logout|ai|calendar-link-search|calendar/[a-f0-9]{32}(?:/news-links)?|news(?:/meta|/changes|/[1-9][0-9]*(?:/analysis|/calendar-links(?:/[a-f0-9]{32})?)?)?)(?:\\?|$)':
        process.env.FINEVENT_API_TARGET ?? 'http://127.0.0.1:8787',
    },
  },
});
