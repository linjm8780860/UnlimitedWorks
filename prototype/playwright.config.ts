import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:4173';
const baseUrl = new URL(baseURL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 1,
  timeout: 120_000,
  reporter: 'list',
  use: {
    baseURL,
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    storageState: {
      cookies: [
        {
          name: 'auth_token',
          value: 'uw-e2e-auth',
          domain: baseUrl.hostname,
          path: '/',
          expires: -1,
          httpOnly: true,
          secure: baseUrl.protocol === 'https:',
          sameSite: 'Lax',
        },
      ],
      origins: [],
    },
  },
  webServer: {
    command: 'npm run dev',
    url: new URL('/login', baseURL).href,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
