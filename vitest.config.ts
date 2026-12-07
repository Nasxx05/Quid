import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'core/__tests__/**/*.test.ts',
      'providers/__tests__/**/*.test.ts',
      'app/api/__tests__/**/*.test.ts',
    ],
  },
});
