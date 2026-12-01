import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { lightTokens } from '../ui/tokens';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [1, 2, 3].map((id) => ({
    type: 'Feature',
    id,
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
  })),
};

const def: LayerDef = {
  id: 'scored',
  source: 'items',
  type: 'runtime-value',
  range: { min: 0, max: 100 },
  legend: { title: 'Score' },
};

function stubMap() {
  const sources = new Set<string>();
  const layers = new Set<string>();
  const stub = {
    getSource: vi.fn((id: string) => (sources.has(id) ? { setData: vi.fn() } : undefined)),
    getLayer: vi.fn((id: string) => (layers.has(id) ? { id } : undefined)),
    addSource: vi.fn((id: string) => void sources.add(id)),
    addLayer: vi.fn((l: { id: string }) => void layers.add(l.id)),
    removeSource: vi.fn(),
    removeLayer: vi.fn(),
    setFeatureState: vi.fn(),
  };
  return { stub, map: stub as unknown as MapLibreMap };
}

describe('runtime-value updates', () => {
  it('adds or removes no sources or layers across repeated setRuntimeValues calls', () => {
    const registry = createLayerRegistry(lightTokens);
    registry.register(def);
    const { stub, map } = stubMap();
    registry.mount(map, 'items', data);

    stub.addSource.mockClear();
    stub.addLayer.mockClear();
    stub.removeSource.mockClear();
    stub.removeLayer.mockClear();
    stub.setFeatureState.mockClear();

    registry.setRuntimeValues(map, 'scored', { '1': 10, '2': 50, '3': 90 });
    registry.setRuntimeValues(map, 'scored', { '1': 95, '2': null });
    registry.setRuntimeValues(map, 'scored', {});
    registry.setRuntimeValues(map, 'scored', { '1': -5, '2': 500, '3': NaN });

    expect(stub.addSource).not.toHaveBeenCalled();
    expect(stub.addLayer).not.toHaveBeenCalled();
    expect(stub.removeSource).not.toHaveBeenCalled();
    expect(stub.removeLayer).not.toHaveBeenCalled();
    expect(stub.setFeatureState).toHaveBeenCalledTimes(12);
  });
});
