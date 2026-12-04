import { defineConfig, devices } from '@playwright/test';
import {
  DETOURS_IS_LOCAL,
  LOCAL_DETOURS_PORT,
  LOCAL_HOST,
  LOCAL_SUNBLOCK_PORT,
  SUNBLOCK_IS_LOCAL,
} from './video/demo/urls';

/**
 * Records the submission video, one scene per test (`pnpm demo:record`). Not a test suite.
 * Set DEMO_SUNBLOCK_URL and DEMO_DETOURS_URL to record the deployed sites. Without them, the apps are
 * built and served locally with `vite preview` (a normal production build, no E2E map hook).
 */
const SIZE = { width: 1280, height: 720 };

function previewServer(app: 'sunblock' | 'detours', port: number) {
  return {
    command:
      `pnpm --filter ${app} exec vite build && ` +
      `pnpm --filter ${app} exec vite preview --host ${LOCAL_HOST} --port ${port} --strictPort`,
    url: `http://${LOCAL_HOST}:${port}`,
    reuseExistingServer: true,
    timeout: 180_000,
    stdout: 'ignore' as const,
    stderr: 'pipe' as const,
  };
}

const webServer = [
  ...(SUNBLOCK_IS_LOCAL ? [previewServer('sunblock', LOCAL_SUNBLOCK_PORT)] : []),
  ...(DETOURS_IS_LOCAL ? [previewServer('detours', LOCAL_DETOURS_PORT)] : []),
];

export default defineConfig({
  testDir: 'video/demo',
  testMatch: '*.scene.ts',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  // Playwright's own artifacts. The scene videos are saved to video/raw/ by the fixture in helpers.ts.
  outputDir: 'test-results/demo',
  use: {
    ...devices['Desktop Chrome'],
    browserName: 'chromium',
    headless: true,
    viewport: SIZE,
    deviceScaleFactor: 1,
    contextOptions: { recordVideo: { dir: 'video/raw', size: SIZE } },
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'demo' }],
  ...(webServer.length > 0 ? { webServer } : {}),
});
