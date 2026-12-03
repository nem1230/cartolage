import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../apps/sunblock/public/data/manifest.json', import.meta.url));
const manifest = JSON.parse(readFileSync(file, 'utf8')) as {
  sources: Record<string, { retrievedAt: string }>;
};

/** Day (UTC) the build script ran: the latest `retrievedAt` in the manifest. */
const builtOn = new Date(Math.max(...Object.values(manifest.sources).map((s) => Date.parse(s.retrievedAt))))
  .toISOString()
  .slice(0, 10);

/** What the data-mode banner must say: real data, a snapshot, and when it was built. */
export const EXPECTED_BANNER = `Real data · City of Phoenix snapshot, built ${builtOn}`;
