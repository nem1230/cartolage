import { expect, test as base } from '@playwright/test';

/**
 * The only hosts a test may reach: the preview server and the OpenFreeMap basemap (style, tiles,
 * sprites, glyphs). Everything else (web fonts, analytics, Tripadvisor, ...) is aborted.
 */
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', 'tiles.openfreemap.org']);

interface Fixtures {
  /** Absolute URLs this test tried to reach and that were blocked. */
  blockedRequests: string[];
}

export const test = base.extend<Fixtures>({
  blockedRequests: [
    async ({ page }, use) => {
      const blocked: string[] = [];
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (ALLOWED_HOSTS.has(url.hostname)) {
          await route.fallback();
          return;
        }
        blocked.push(url.href);
        await route.abort('blockedbyclient');
      });
      await use(blocked);
      // Third-party fonts are blocked on purpose; the Tripadvisor API must never even be attempted.
      expect(
        blocked.filter((href) => /tripadvisor/i.test(href)),
        'a test tried to reach Tripadvisor',
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
