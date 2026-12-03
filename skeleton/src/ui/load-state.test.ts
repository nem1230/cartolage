import { describe, expect, it } from 'vitest';
import type { AreaQuery } from '../area/index';
import { createAdapterRegistry, type DataAdapter } from '../adapters/index';
import { controlsArea, dataLabelFor, visibleResults, type ShellLoadState } from './load-state';

const areaA: AreaQuery = { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' };
const areaB: AreaQuery = { kind: 'radius', center: [10, 20], radius: 15, unit: 'km' };

describe('visibleResults', () => {
  const previous = ['old-1', 'old-2'];

  it('keeps the previous ready results while loading', () => {
    expect(visibleResults<string>({ status: 'loading' }, previous)).toEqual(previous);
  });

  it('returns the new results once ready', () => {
    const load: ShellLoadState<string> = { status: 'ready', results: ['new'] };
    expect(visibleResults(load, previous)).toEqual(['new']);
  });

  it('is empty with no earlier success', () => {
    expect(visibleResults<string>({ status: 'loading' }, null)).toEqual([]);
    expect(visibleResults<string>({ status: 'error', message: 'x' }, null)).toEqual([]);
  });
});

describe('dataLabelFor', () => {
  it('takes the label of the first result in the shown mode that has one', () => {
    const results = [
      { dataMode: 'demo' as const, dataLabel: 'Demo label' },
      { dataMode: 'live' as const },
      { dataMode: 'live' as const, dataLabel: 'Snapshot label' },
      { dataMode: 'live' as const, dataLabel: 'Later label' },
    ];
    expect(dataLabelFor(results, 'live')).toBe('Snapshot label');
    expect(dataLabelFor(results, 'demo')).toBe('Demo label');
  });
  it('is undefined when no result in that mode declares a label', () => {
    expect(dataLabelFor([], 'live')).toBeUndefined();
    expect(dataLabelFor([{ dataMode: 'live' }, { dataMode: 'demo', dataLabel: 'x' }], 'live')).toBeUndefined();
  });
});
describe('controlsArea', () => {
  it('returns the last loaded area on error', () => {
    expect(controlsArea({ status: 'error', message: 'x' }, areaB, areaA)).toBe(areaA);
  });

  it('returns the requested area otherwise', () => {
    expect(controlsArea({ status: 'loading' }, areaB, areaA)).toBe(areaB);
    expect(controlsArea({ status: 'ready', results: [] }, areaB, areaA)).toBe(areaB);
  });

  it('returns the requested area on error with no earlier load', () => {
    expect(controlsArea({ status: 'error', message: 'x' }, areaB, null)).toBe(areaB);
  });
});

describe('overlapping loads', () => {
  it('settles with the later area and rejects the aborted earlier load', async () => {
    const adapter: DataAdapter = {
      id: 'stub',
      label: 'Stub',
      attribution: 'Invented Stub Source',
      fetch: (area, opts) =>
        new Promise((resolve, reject) => {
          const radius = area.kind === 'radius' ? area.radius : 0;
          const delayMs = radius === 5 ? 200 : 5;
          const signal = opts?.signal;
          const timer = setTimeout(() => {
            resolve({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [10, 20] },
                  properties: { radius },
                },
              ],
            });
          }, delayMs);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    };
    const registry = createAdapterRegistry([adapter]);

    const controllerA = new AbortController();
    const loadA = registry.load('stub', areaA, { signal: controllerA.signal });
    const assertionA = expect(loadA).rejects.toMatchObject({ name: 'AbortError' });
    controllerA.abort();

    const controllerB = new AbortController();
    const resultB = await registry.load('stub', areaB, { signal: controllerB.signal });

    await assertionA;
    expect(resultB.source).toBe('live');
    expect(resultB.data.features[0]?.properties).toEqual({ radius: 15 });
  });
});
