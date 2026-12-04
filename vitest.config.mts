import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // Next.js uses this package to keep server code out of the browser. It throws
      // anywhere else, so tests swap in an empty file.
      'server-only': path.resolve(import.meta.dirname, 'tests/helpers/empty.ts'),
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});
