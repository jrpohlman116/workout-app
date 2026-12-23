import { defineConfig, devices } from '@playwright/test';
import { localSupabase } from './test-env';

const local = localSupabase();
// The tests seed their users through these.
process.env.E2E_SUPABASE_URL = local.url;
process.env.E2E_SUPABASE_SERVICE_KEY = local.serviceKey;

const PORT = 5188;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 60_000,
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${PORT}`,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: { VITE_SUPABASE_URL: local.url, VITE_SUPABASE_ANON_KEY: local.anonKey },
  },
});
