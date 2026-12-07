import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'reader.spec.ts',
  forbidOnly: Boolean(process.env.CI),
  outputDir: '../../../.validation/varlet-reader/test-results',
  use: {
    baseURL: 'http://127.0.0.1:4194/finevent/',
    browserName: 'chromium',
    colorScheme: 'light',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'pnpm preview:pilot',
    cwd: '..',
    url: 'http://127.0.0.1:4194/finevent/',
  },
});
