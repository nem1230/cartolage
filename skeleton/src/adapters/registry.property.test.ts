import fc from 'fast-check';
import { describe, it } from 'vitest';
import { arbRadiusQuery } from '../testing/area';
import { arbFeatureCollection, withDefectiveFeature } from '../testing/adapters';
import { AdapterFailureError, AdapterValidationError } from './errors';
import { createAdapterRegistry } from './registry';
import type { DataAdapter, DataMode } from './types';

type Behavior = 'none' | 'valid' | 'reject' | 'timeout' | 'invalid';
type Collection = GeoJSON.FeatureCollection<GeoJSON.Geometry, { id: string }>;

const TIMEOUT_MS = 5;
const ID = 'sample-adapter';

const arbMode = fc.constantFrom<DataMode | undefined>(undefined, 'live', 'demo');

const arbScenario = fc.record({
  fetch: fc.constantFrom<Behavior>('none', 'valid', 'reject', 'timeout', 'invalid'),
  fallback: fc.constantFrom<Behavior>('none', 'valid', 'reject', 'invalid'),
  fixture: fc.constantFrom<Behavior>('none', 'valid', 'invalid'),
  adapterMode: arbMode,
  fallbackMode: arbMode,
  data: arbFeatureCollection({ minLength: 1, maxLength: 5 }),
  defectKind: fc.constantFrom<'null-geometry' | 'out-of-range'>('null-geometry', 'out-of-range'),
  area: arbRadiusQuery,
});

type Scenario = typeof arbScenario extends fc.Arbitrary<infer T> ? T : never;

function build(s: Scenario, rejections: Record<string, Error>): DataAdapter<{ id: string }> {
  const payload = (b: Behavior): Collection =>
    b === 'invalid' ? (withDefectiveFeature(s.data, 0, s.defectKind) as Collection) : s.data;
  const adapter: DataAdapter<{ id: string }> = {
    id: ID,
    label: 'Sample',
    attribution: 'Invented sample data',
    timeoutMs: TIMEOUT_MS,
  };
  if (s.adapterMode !== undefined) adapter.dataMode = s.adapterMode;
  if (s.fetch !== 'none') {
    adapter.fetch = (_area, opts) => {
      if (s.fetch === 'reject') return Promise.reject(rejections.fetch);
      if (s.fetch === 'timeout') {
        return new Promise<Collection>((_, reject) => {
          opts?.signal?.addEventListener('abort', () => reject(new Error('aborted by registry')));
        });
      }
      return Promise.resolve(payload(s.fetch));
    };
  }
  if (s.fallback !== 'none') {
    adapter.fallback = {
      id: 'sample-fallback',
      ...(s.fallbackMode !== undefined ? { dataMode: s.fallbackMode } : {}),
      load: () =>
        s.fallback === 'reject' ? Promise.reject(rejections.fallback) : Promise.resolve(payload(s.fallback)),
    };
  }
  if (s.fixture !== 'none') {
    adapter.fixture = () => Promise.resolve(payload(s.fixture));
  }
  return adapter;
}

async function outcome<T>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  try {
    return { ok: true, value: await p };
  } catch (error) {
    return { ok: false, error };
  }
}

describe('adapter registry load properties', () => {
  // Feature: skeleton-core, Property 6: Registry result and data mode (RP6)
  // **Validates: Requirements 2.5, 2.6, 2.7, 2.8, 2.10**
  it('returns the right source and data mode, or fails with both reasons', async () => {
    await fc.assert(
      fc.asyncProperty(arbScenario, async (s) => {
        const rejections = { fetch: new Error('fetch down'), fallback: new Error('fallback down') };
        const adapter = build(s, rejections);
        const registry = createAdapterRegistry([adapter]);
        const result = await outcome(registry.load(ID, s.area));

        const hasFetch = s.fetch !== 'none';
        const fallbackOk = s.fallback === 'valid';

        // Fixture-only (no live fetch, fixture present).
        if (!hasFetch && s.fixture !== 'none') {
          if (s.fixture === 'invalid') {
            return !result.ok && result.error instanceof AdapterValidationError;
          }
          return (
            result.ok &&
            result.value.source === 'fixture' &&
            result.value.dataMode === (s.adapterMode ?? 'demo') &&
            result.value.data.features.length === s.data.features.length
          );
        }

        // Live success.
        if (s.fetch === 'valid') {
          return result.ok && result.value.source === 'live' && result.value.dataMode === 'live';
        }

        // Live failed or absent: fallback source.
        if (s.fallback !== 'none') {
          if (fallbackOk) {
            return (
              result.ok &&
              result.value.source === 'fallback' &&
              result.value.dataMode === (s.fallbackMode ?? 'demo')
            );
          }
        } else if (s.fixture === 'valid') {
          return (
            result.ok &&
            result.value.source === 'fallback' &&
            result.value.dataMode === (s.adapterMode ?? 'demo')
          );
        }

        // Both failed.
        if (result.ok || !(result.error instanceof AdapterFailureError)) return false;
        const err = result.error;
        const primaryOk =
          s.fetch === 'reject'
            ? err.primary === rejections.fetch
            : s.fetch === 'timeout'
              ? err.primary instanceof Error && err.primary.name === 'TimeoutError'
              : s.fetch === 'invalid'
                ? err.primary instanceof AdapterValidationError
                : err.primary instanceof Error;
        const fallbackReasonOk =
          s.fallback === 'reject'
            ? err.fallback === rejections.fallback
            : s.fallback === 'invalid' || (s.fallback === 'none' && s.fixture === 'invalid')
              ? err.fallback instanceof AdapterValidationError
              : !hasFetch && s.fallback === 'none' && s.fixture === 'none'
                ? err.fallback === undefined
                : err.fallback instanceof Error;
        return primaryOk && fallbackReasonOk;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 6: Registry result and data mode (RP6)
  // **Validates: Requirements 2.5, 2.6, 2.7, 2.8, 2.10**
  it('rejects with AbortError and never uses the fallback when the signal is aborted', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbScenario,
        fc.constantFrom<'before' | 'during'>('before', 'during'),
        async (s, when) => {
          let fallbackCalls = 0;
          let fixtureCalls = 0;
          const controller = new AbortController();
          const base = build({ ...s, fetch: 'timeout', fallback: 'valid', fixture: 'valid' }, {
            fetch: new Error('x'),
            fallback: new Error('y'),
          });
          const adapter: DataAdapter<{ id: string }> = {
            ...base,
            timeoutMs: 10_000,
            fallback: {
              id: 'sample-fallback',
              load: () => {
                fallbackCalls += 1;
                return Promise.resolve(s.data);
              },
            },
            fixture: () => {
              fixtureCalls += 1;
              return Promise.resolve(s.data);
            },
          };
          const registry = createAdapterRegistry([adapter]);
          if (when === 'before') controller.abort();
          const pending = outcome(registry.load(ID, s.area, { signal: controller.signal }));
          if (when === 'during') controller.abort();
          const result = await pending;
          return (
            !result.ok &&
            result.error instanceof Error &&
            result.error.name === 'AbortError' &&
            fallbackCalls === 0 &&
            fixtureCalls === 0
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});
