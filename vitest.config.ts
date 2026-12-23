import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    // Integration and e2e tests need a local Supabase: see test:integration and test:e2e.
    exclude: ['**/node_modules/**', 'e2e/**', 'src/test/integration/**'],
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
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
