import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  cacheDir: 'artifacts/vitest-cache',
  test: {
    include: ['projects/**/*.test.ts'],
    globals: true,
    environment: 'node',
    pool: 'threads',
    maxWorkers: 3,
    restoreMocks: true,
  },
});
