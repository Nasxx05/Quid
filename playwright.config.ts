import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const SYSTEM_CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const hasSystemChrome = !process.env.CI && fs.existsSync(SYSTEM_CHROME_PATH);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(hasSystemChrome ? { launchOptions: { executablePath: SYSTEM_CHROME_PATH } } : {}),
      },
    },
  ],
  webServer: {
    command: 'npx next start -H 127.0.0.1 -p 3100',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
