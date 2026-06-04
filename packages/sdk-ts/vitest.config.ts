import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts'],
    // pool: 'forks' is required for better-sqlite3 (a native .node module)
    // Worker threads can't load native binaries; forked processes can
    pool: 'forks',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
});
