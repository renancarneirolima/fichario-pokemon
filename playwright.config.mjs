import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:47381';

export default defineConfig({
  testDir: './tests/interface',
  use: { baseURL, browserName: 'chromium', channel: process.env.PW_CHANNEL, trace: 'retain-on-failure' },
  webServer: {
    command: 'python -m http.server 47381 --bind 127.0.0.1',
    url: baseURL,
    reuseExistingServer: false,
  },
});
