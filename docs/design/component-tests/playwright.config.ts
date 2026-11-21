import { resolve } from 'node:path';

import { defineConfig } from '@playwright/test';

const samples = [
  { name: 'varlet', port: 5194 },
  { name: 'vuetify', port: 5195 },
];

export default defineConfig({
  testDir: '.',
  testMatch: 'controls.spec.ts',
  outputDir: '../../../.validation/ui-comparison',
  use: { browserName: 'chromium', colorScheme: 'light', locale: 'zh-CN' },
  projects: samples.map(({ name, port }) => ({
    name,
    use: { baseURL: 'http://127.0.0.1:' + port },
  })),
  webServer: samples.map(({ name, port }) => ({
    command: 'pnpm preview',
    cwd: resolve(import.meta.dirname, '..', name + '-sample'),
    port,
    reuseExistingServer: true,
  })),
});
