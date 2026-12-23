import { defineConfig } from 'vitest/config';
import path from 'path';
import { localSupabase } from './test-env';

const local = localSupabase();

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: {
      VITE_SUPABASE_URL: local.url,
      VITE_SUPABASE_ANON_KEY: local.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: local.serviceKey,
    },
    include: ['src/test/integration/**/*.test.ts'],
    maxConcurrency: 1,
    testTimeout: 30000,
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
