import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { test as base } from '@playwright/test';

import { startOfflineServer } from './offline-server.js';

export function unpackPreviousClient(destination: string) {
  const archive = fileURLToPath(new URL('./fixtures/pre-varlet-web.tar.gz', import.meta.url));
  execFileSync('tar', ['-xzf', archive, '-C', destination], { windowsHide: true });
}

// Exercise the current API with the same client bytes used in the cutover rehearsal.
export const test = base.extend<object, { previousClient: string }>({
  previousClient: [
    async ({ browserName }, use, workerInfo) => {
      const dist = await mkdtemp(join(tmpdir(), 'finevent-previous-' + browserName + '-'));
      try {
        unpackPreviousClient(dist);
        const server = await startOfflineServer(workerInfo.project.use.baseURL, dist);
        try {
          await use(server.url);
        } finally {
          await server.stop();
        }
      } finally {
        await rm(dist, { recursive: true, force: true });
      }
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ previousClient }, use) => use(previousClient),
});
