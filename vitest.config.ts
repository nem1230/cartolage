import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright specs (`*.spec.ts`) run with `pnpm test:e2e`, not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**', '**/dist-e2e/**', 'test-results/**'],
  },
});
