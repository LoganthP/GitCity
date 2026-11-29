import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
      'apps/web/src/**/*.test.tsx',
    ],
    testTimeout: 15000,
  },
});
