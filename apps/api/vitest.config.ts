import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // Tests share one database file when TEST_DATABASE_URL points at PostgreSQL, so run files one by one.
    fileParallelism: false,
  },
});
