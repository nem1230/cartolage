import type { AreaQuery } from '../area/index';
import type { DataAdapter, LoadResult } from './types';
import { AdapterFailureError, UnknownAdapterError } from './errors';
import { validateFeatureCollection } from './validate';

export interface AdapterRegistry {
  attributions(): string[];
  load(
    adapterId: string,
    area: AreaQuery,
    opts?: { signal?: AbortSignal },
  ): Promise<LoadResult<Record<string, unknown>>>;
}

const DEFAULT_TIMEOUT_MS = 8000;

function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError');
}

class TimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Timed out after ${timeoutMs} ms`);
    this.name = 'TimeoutError';
  }
}

/**
 * Runs `start` with a signal that aborts when the caller's signal aborts or the timeout elapses.
 * Rejects with an AbortError if the caller aborted. Always clears its timer and listener.
 */
function runRaced<T>(
  start: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number | null,
  callerSignal: AbortSignal | undefined,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (callerSignal?.aborted) {
      reject(abortError());
      return;
    }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const cleanup = (): void => {
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      if (settled) return;
      cleanup();
      controller.abort();
      reject(abortError());
    };

    callerSignal?.addEventListener('abort', onAbort, { once: true });
    if (timeoutMs !== null) {
      timer = setTimeout(() => {
        if (settled) return;
        cleanup();
        controller.abort();
        reject(new TimeoutError(timeoutMs));
      }, timeoutMs);
    }

    let pending: Promise<T>;
    try {
      pending = start(controller.signal);
    } catch (err) {
      cleanup();
      reject(err);
      return;
    }
    pending.then(
      (value) => {
        if (settled) return;
        cleanup();
        resolve(value);
      },
      (err: unknown) => {
        if (settled) return;
        cleanup();
        reject(err);
      },
    );
  });
}

/** A source's banner label as of now, or an empty object when it declares none. */
function labelOf(source: Pick<DataAdapter, 'dataLabel'>): { dataLabel?: string } {
  const declared = source.dataLabel;
  let label: string | undefined;
  try {
    label = typeof declared === 'function' ? declared() : declared;
  } catch {
    label = undefined;
  }
  return label === undefined || label.trim() === '' ? {} : { dataLabel: label };
}
function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

export function createAdapterRegistry(adapters: readonly DataAdapter[]): AdapterRegistry {
  const byId = new Map<string, DataAdapter>();
  for (const adapter of adapters) byId.set(adapter.id, adapter);

  return {
    attributions(): string[] {
      return adapters.map((a) => a.attribution);
    },

    async load(adapterId, area, opts) {
      const adapter = byId.get(adapterId);
      if (!adapter) throw new UnknownAdapterError(adapterId);
      const callerSignal = opts?.signal;
      if (isAborted(callerSignal)) throw abortError();

      const validated = (fc: unknown): GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>> =>
        validateFeatureCollection(adapterId, fc) as GeoJSON.FeatureCollection<
          GeoJSON.Geometry,
          Record<string, unknown>
        >;
      const fixtureResult = async (
        source: 'fixture' | 'fallback',
      ): Promise<LoadResult<Record<string, unknown>>> => {
        const fixture = adapter.fixture;
        if (!fixture) throw new Error(`Adapter "${adapterId}" has no fixture`);
        const data = validated(await fixture.call(adapter));
        return { adapterId, data, dataMode: adapter.dataMode ?? 'demo', ...labelOf(adapter), source };
      };

      // Fixture-only adapter.
      if (!adapter.fetch) {
        if (adapter.fixture) return fixtureResult('fixture');
        if (!adapter.fallback) {
          throw new AdapterFailureError(
            adapterId,
            new Error('Adapter has no fetch, fixture, or fallback'),
            undefined,
          );
        }
      }

      // Primary: live fetch.
      let primaryError: unknown = new Error('Adapter has no fetch');
      const fetchFn = adapter.fetch;
      if (fetchFn) {
        try {
          const data = await runRaced(
            async (signal) => validated(await fetchFn.call(adapter, area, { signal })),
            adapter.timeoutMs ?? DEFAULT_TIMEOUT_MS,
            callerSignal,
          );
          return { adapterId, data, dataMode: 'live', ...labelOf(adapter), source: 'live' };
        } catch (err) {
          if (isAborted(callerSignal)) throw abortError();
          primaryError = err;
        }
      }

      // Secondary: fallback, else fixture.
      const fallback = adapter.fallback;
      try {
        if (fallback) {
          const data = await runRaced(
            async (signal) => validated(await fallback.load({ signal })),
            null,
            callerSignal,
          );
          return { adapterId, data, dataMode: fallback.dataMode ?? 'demo', ...labelOf(fallback), source: 'fallback' };
        }
        if (adapter.fixture) return await fixtureResult('fallback');
        throw new Error('No fallback or fixture configured');
      } catch (err) {
        if (isAborted(callerSignal)) throw abortError();
        throw new AdapterFailureError(adapterId, primaryError, err);
      }
    },
  };
}
