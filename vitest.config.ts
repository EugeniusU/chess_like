import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/web/src/**/*.test.ts'],
    environment: 'node',
    // The dev machine has little free memory: keep the worker count low.
    maxWorkers: 2,
    testTimeout: 60_000,
  },
});
