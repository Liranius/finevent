import { readFileSync } from 'node:fs';

import { defineConfig, mergeConfig, type UserConfig } from 'vite';

import readerConfig from './vite.config.ts';

// Test-only fixtures and the LAN preview stay outside the release build.
export default defineConfig(({ isPreview }) =>
  mergeConfig(readerConfig, {
    plugins: [
      {
        name: 'reader-preview-fixtures',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'demo-bls-calendar.ics',
            source: readFileSync(
              new URL('../server/testdata/varlet-preview/demo-bls-calendar.ics', import.meta.url),
            ),
          });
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
      },
    ],
    build: {
      rolldownOptions: { input: ['index.html', 'preview/analysis-states.html'] },
      manifest: false,
      outDir:
        (isPreview && process.env.FINEVENT_TEST_WEB_DIST) || '../../.validation/varlet-reader/dist',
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
    },
  } satisfies UserConfig),
);
