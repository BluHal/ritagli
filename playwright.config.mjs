import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  use: { browserName: 'webkit', baseURL: 'http://127.0.0.1:5190', viewport: { width: 1340, height: 850 } },
  webServer: { command: 'npm run dev -- --port 5190 --strictPort', url: 'http://127.0.0.1:5190' },
});
