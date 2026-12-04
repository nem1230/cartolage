import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright specs (`*.spec.ts`) run with `pnpm test:e2e`, not Vitest.
    // Demo-video scenes (`video/demo/*.scene.ts`) run with `pnpm demo:record`.
    exclude: [...configDefaults.exclude, 'e2e/**', '**/dist-e2e/**', 'test-results/**', 'video/**'],
  },
});
