import { resolve } from 'node:path';

import { preview } from 'vite';

import { readerPages } from '../config/reader-pages.ts';

export async function startPreview(port: number, backend: string, webRoot: string) {
  return preview({
    configFile: false,
    plugins: [
      {
        name: 'release-history',
        configurePreviewServer(server) {
          server.middlewares.use(readerPages);
        },
      },
    ],
    base: '/finevent/',
    appType: 'mpa',
    root: resolve('apps/web'),
    build: { outDir: resolve(webRoot) },
    preview: {
      cors: false,
      host: '127.0.0.1',
      port,
      strictPort: true,
      proxy: { '/finevent/api/': backend, '/finevent/healthz': backend },
    },
  });
}
