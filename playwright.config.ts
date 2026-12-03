import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);

/** `E2E_VIDEO=1` records every test (used for the demo video). Off otherwise. */
const VIDEO = process.env.E2E_VIDEO === '1';

const HOST = '127.0.0.1';
const SUNBLOCK_PORT = 4173;
const DETOURS_PORT = 4174;

/**
 * Builds the app into `dist-e2e` with the test-only map hook on (`VITE_E2E=1`), then serves that
 * build with `vite preview`. A separate output folder keeps the hook out of the normal `dist`.
 */
function previewServer(app: 'sunblock' | 'detours', port: number) {
  return {
    command:
      `VITE_E2E=1 pnpm --filter ${app} exec vite build --outDir dist-e2e && ` +
      `pnpm --filter ${app} exec vite preview --outDir dist-e2e --host ${HOST} --port ${port} --strictPort`,
    url: `http://${HOST}:${port}`,
    reuseExistingServer: !CI,
    timeout: 180_000,
    stdout: 'ignore' as const,
    stderr: 'pipe' as const,
  };
}

export default defineConfig({
  // Each project sets its own testDir.
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : 4,
  reporter: CI ? [['github'], ['list']] : [['list']],
  outputDir: 'test-results',
  use: {
    trace: 'on-first-retry',
    video: VIDEO ? 'on' : 'off',
    screenshot: 'off',
    viewport: { width: 1280, height: 800 },
  },
  projects: [
    {
      name: 'sunblock',
      testDir: 'e2e/sunblock',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, baseURL: `http://${HOST}:${SUNBLOCK_PORT}` },
    },
    {
      name: 'detours',
      testDir: 'e2e/detours',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, baseURL: `http://${HOST}:${DETOURS_PORT}` },
    },
  ],
  webServer: [previewServer('sunblock', SUNBLOCK_PORT), previewServer('detours', DETOURS_PORT)],
});
