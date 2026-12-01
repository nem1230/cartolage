import { validateFeatureCollection } from '../adapters/validate';
import type { DataAdapter } from '../adapters/types';
import type { AreaQuery } from '../area';

/**
 * Contract test kit for adapters. Throws plain Errors so it works under any test runner.
 * Checks that `fetch` / `fixture` output validates and that `attribution` is non-empty.
 */
export async function runAdapterContract<P extends Record<string, unknown>>(
  adapter: DataAdapter<P>,
  area: AreaQuery,
): Promise<void> {
  if (typeof adapter.attribution !== 'string' || adapter.attribution.trim() === '') {
    throw new Error(`Adapter "${adapter.id}": attribution must be a non-empty string`);
  }
  if (!adapter.fetch && !adapter.fixture) {
    throw new Error(`Adapter "${adapter.id}": must define fetch or fixture`);
  }
  if (adapter.fetch) {
    validateFeatureCollection(adapter.id, await adapter.fetch(area));
  }
  if (adapter.fixture) {
    validateFeatureCollection(adapter.id, await adapter.fixture());
  }
}
