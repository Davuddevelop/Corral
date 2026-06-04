import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  // Don't bundle native deps — users install them themselves
  external: ['better-sqlite3', '@anthropic-ai/sdk'],
});
