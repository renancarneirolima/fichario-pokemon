import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/interface',
  use: { baseURL, browserName: 'chromium', trace: 'retain-on-failure' },
  webServer: {
    command: 'python -m http.server 4173 --bind 127.0.0.1',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
