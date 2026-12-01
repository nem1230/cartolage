import { describe, expect, it, vi } from 'vitest';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LayerDef, LayerRegistry } from '../layers/index';
import { pushRuntimeValues } from './runtime-push';
import type { RuntimePushThrottles } from './runtime-push';

const layers: LayerDef[] = [
  { id: 'a-choro', source: 's', type: 'choropleth', property: 'p', legend: { title: 'A' } },
  { id: 'live-1', source: 's', type: 'runtime-value', range: { min: 0, max: 100 }, legend: { title: 'L1' } },
  { id: 'a-points', source: 's', type: 'points', legend: { title: 'P' } },
  { id: 'live-2', source: 's', type: 'runtime-value', range: { min: 0, max: 100 }, legend: { title: 'L2' } },
] as unknown as LayerDef[];

describe('pushRuntimeValues layer filtering', () => {
  it('calls setRuntimeValues only for runtime-value layers', () => {
    const setRuntimeValues = vi.fn();
    const registry = { setRuntimeValues } as unknown as LayerRegistry;
    const map = {} as MapLibreMap;
    const throttles: RuntimePushThrottles = new Map();

    pushRuntimeValues(
      layers,
      [
        { id: '1', score: 10 },
        { id: '2', score: 90 },
      ],
      registry,
      map,
      throttles,
    );

    const ids = setRuntimeValues.mock.calls.map((c) => c[1]);
    expect(ids.sort()).toEqual(['live-1', 'live-2']);
    expect(setRuntimeValues).toHaveBeenCalledWith(map, 'live-1', { '1': 10, '2': 90 });
    expect([...throttles.keys()].sort()).toEqual(['live-1', 'live-2']);
  });

  it('makes zero calls when there are no runtime-value layers', () => {
    const setRuntimeValues = vi.fn();
    const registry = { setRuntimeValues } as unknown as LayerRegistry;
    pushRuntimeValues(layers.filter((l) => l.type !== 'runtime-value'), [{ id: '1', score: 5 }], registry, {} as MapLibreMap, new Map());
    expect(setRuntimeValues).not.toHaveBeenCalled();
  });
});
