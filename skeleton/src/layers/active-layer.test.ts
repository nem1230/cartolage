import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { nightMapTokens, lightTokens } from '../ui/tokens';
import type { DesignTokens } from '../ui/tokens';
import { applyActiveLayer, initialActiveLayerId, resolveActiveLayerId } from './active-layer';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

const SOURCE = 'src';

/** One runtime-value def shown by default, then four choropleth defs hidden by default. */
const defs: readonly LayerDef[] = [
  {
    id: 'live',
    source: SOURCE,
    type: 'runtime-value',
    range: { min: 0, max: 100 },
    visibleByDefault: true,
    legend: { title: 'Live' },
  },
  { id: 'alpha', source: SOURCE, type: 'choropleth', property: 'a', visibleByDefault: false, legend: { title: 'A' } },
  { id: 'beta', source: SOURCE, type: 'choropleth', property: 'b', visibleByDefault: false, legend: { title: 'B' } },
  { id: 'gamma', source: SOURCE, type: 'choropleth', property: 'c', visibleByDefault: false, legend: { title: 'C' } },
  { id: 'delta', source: SOURCE, type: 'choropleth', property: 'd', visibleByDefault: false, legend: { title: 'D' } },
];

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [1, 2].map((id) => ({
    type: 'Feature',
    id,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-112.1, 33.4],
          [-112.0, 33.4],
          [-112.0, 33.5],
          [-112.1, 33.4],
        ],
      ],
    },
    properties: { a: id, b: id * 2, c: id * 3, d: id * 4 },
  })),
};

interface RecordedLayer {
  id: string;
  visibility: string;
}

/** Records layers and their visibility; setLayoutProperty on an unknown layer throws. */
function stubMap() {
  const layers = new Map<string, RecordedLayer>();
  const sources = new Set<string>();
  const stub = {
    getSource: vi.fn((id: string) => (sources.has(id) ? {} : undefined)),
    addSource: vi.fn((id: string) => {
      sources.add(id);
    }),
    getLayer: vi.fn((id: string) => layers.get(id)),
    addLayer: vi.fn((spec: { id: string; layout?: { visibility?: string } }) => {
      layers.set(spec.id, { id: spec.id, visibility: spec.layout?.visibility ?? 'visible' });
    }),
    setLayoutProperty: vi.fn((id: string, name: string, value: string) => {
      const layer = layers.get(id);
      if (!layer) throw new Error(`no layer ${id}`);
      if (name === 'visibility') layer.visibility = value;
    }),
    setFeatureState: vi.fn(),
  };
  return { stub, layers, map: stub as unknown as MapLibreMap };
}

function visibleIds(layers: Map<string, RecordedLayer>): string[] {
  return [...layers.values()].filter((l) => l.visibility === 'visible').map((l) => l.id);
}

function mounted(list: readonly LayerDef[] = defs, tokens: DesignTokens = lightTokens) {
  const registry = createLayerRegistry(tokens);
  for (const def of list) registry.register(def);
  const m = stubMap();
  registry.mount(m.map, SOURCE, data);
  return { registry, ...m };
}

describe('applyActiveLayer', () => {
  it('shows only the runtime-value def after mount with no stored id', () => {
    const { registry, layers, map } = mounted();
    applyActiveLayer(map, registry, resolveActiveLayerId(defs, null));
    expect(visibleIds(layers)).toEqual(['live']);
  });

  it('shows exactly the chosen def and hides the other four', () => {
    const { registry, layers, map } = mounted();
    applyActiveLayer(map, registry, resolveActiveLayerId(defs, null));
    applyActiveLayer(map, registry, 'gamma');
    expect(visibleIds(layers)).toEqual(['gamma']);
    for (const id of ['live', 'alpha', 'beta', 'delta']) {
      expect(layers.get(id)?.visibility).toBe('none');
    }
  });

  it('keeps the stored layer as the only visible one after a remount on a fresh map and registry', () => {
    const first = mounted();
    applyActiveLayer(first.map, first.registry, 'beta');
    const storedId = 'beta';

    const second = mounted(defs, nightMapTokens);
    // Before applying, mount() honors visibleByDefault, so the runtime-value def is visible.
    expect(visibleIds(second.layers)).toEqual(['live']);
    applyActiveLayer(second.map, second.registry, resolveActiveLayerId(second.registry.list(), storedId));
    expect(visibleIds(second.layers)).toEqual(['beta']);
  });

  it('shows only the first def when no def sets visibleByDefault', () => {
    const plain = defs.map(({ visibleByDefault: _v, ...rest }) => {
      void _v;
      return rest;
    });
    const { registry, layers, map } = mounted(plain);
    expect(visibleIds(layers)).toHaveLength(plain.length);
    applyActiveLayer(map, registry, resolveActiveLayerId(plain, null));
    expect(visibleIds(layers)).toEqual(['live']);
  });

  it('skips a def whose layer is not on the map without throwing', () => {
    const registry = createLayerRegistry(lightTokens);
    for (const def of defs) registry.register(def);
    registry.register({ id: 'elsewhere', source: 'other', type: 'choropleth', property: 'a', legend: { title: 'E' } });
    const { stub, layers, map } = stubMap();
    registry.mount(map, SOURCE, data);

    expect(() => applyActiveLayer(map, registry, 'elsewhere')).not.toThrow();
    expect(stub.setLayoutProperty.mock.calls.some(([id]) => id === 'elsewhere')).toBe(false);
    expect(visibleIds(layers)).toEqual([]);
  });
});

describe('initialActiveLayerId', () => {
  it('returns the first def with visibleByDefault true', () => {
    const list: LayerDef[] = [
      { ...defs[1]!, visibleByDefault: false },
      { ...defs[2]!, visibleByDefault: true },
      { ...defs[3]!, visibleByDefault: true },
    ];
    expect(initialActiveLayerId(list)).toBe('beta');
  });

  it('returns the first def when none sets visibleByDefault true', () => {
    expect(initialActiveLayerId(defs.slice(1))).toBe('alpha');
  });

  it('returns null for an empty list', () => {
    expect(initialActiveLayerId([])).toBeNull();
  });
});

describe('resolveActiveLayerId', () => {
  it('returns the stored id when it names a registered def', () => {
    expect(resolveActiveLayerId(defs, 'delta')).toBe('delta');
  });

  it('falls back to the initial def for an unknown stored id', () => {
    expect(resolveActiveLayerId(defs, 'missing')).toBe('live');
  });

  it('returns null for an empty list', () => {
    expect(resolveActiveLayerId([], 'missing')).toBeNull();
  });
});
