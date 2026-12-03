import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/active-layer';
import { computeBreaks, DEFAULT_LEGEND_CLASSES, scoreToLegendClass } from '../layers/legend';
import { createLayerRegistry } from '../layers/registry';
import type { LayerDef } from '../layers/types';
import { pushRuntimeValues, RUNTIME_PUSH_THROTTLE_MS } from './runtime-push';
import type { RuntimePushThrottles } from './runtime-push';
import { useShellStore } from './store';
import { lightTokens } from './tokens';

// Validates: Requirements 14.4, 14.7, 14.9, 14.10

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const SOURCE = 'src';
const RANGE = { min: 0, max: 100 };

/** One runtime-value def shown by default, then four choropleth defs hidden by default. */
const defs: readonly LayerDef[] = [
  {
    id: 'live',
    source: SOURCE,
    type: 'runtime-value',
    range: RANGE,
    visibleByDefault: true,
    legend: { title: 'Live' },
  },
  { id: 'alpha', source: SOURCE, type: 'choropleth', property: 'a', visibleByDefault: false, legend: { title: 'A' } },
  { id: 'beta', source: SOURCE, type: 'choropleth', property: 'b', visibleByDefault: false, legend: { title: 'B' } },
  { id: 'gamma', source: SOURCE, type: 'choropleth', property: 'c', visibleByDefault: false, legend: { title: 'C' } },
  { id: 'delta', source: SOURCE, type: 'choropleth', property: 'd', visibleByDefault: false, legend: { title: 'D' } },
];

const FEATURE_IDS = [1, 2, 3] as const;

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: FEATURE_IDS.map((id) => ({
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

/** Mounts the defs and applies the initial Active_Layer from the store, as AppShell does. */
function mountedWithActiveLayer() {
  const registry = createLayerRegistry(lightTokens);
  for (const def of defs) registry.register(def);
  const m = stubMap();
  registry.mount(m.map, SOURCE, data);
  applyActiveLayer(m.map, registry, resolveActiveLayerId(defs, useShellStore.getState().activeLayerId));
  return { registry, ...m };
}

function resetStore(): void {
  useShellStore.setState({
    weights: {},
    lastValidWeights: {},
    zeroWeights: false,
    selectedId: null,
    hoveredId: null,
    theme: 'light',
    activeLayerId: null,
  });
}

beforeEach(resetStore);
afterEach(() => {
  vi.useRealTimers();
  resetStore();
});

describe('layer picker path', () => {
  it('starts with only the runtime-value layer visible', () => {
    const { layers } = mountedWithActiveLayer();
    expect(visibleIds(layers)).toEqual(['live']);
  });

  it('shows exactly the layer chosen through setActiveLayer', () => {
    const { registry, layers, map } = mountedWithActiveLayer();

    // What the picker's onChange calls.
    useShellStore.getState().setActiveLayer('gamma');
    applyActiveLayer(map, registry, resolveActiveLayerId(defs, useShellStore.getState().activeLayerId));

    expect(visibleIds(layers)).toEqual(['gamma']);
    for (const id of ['live', 'alpha', 'beta', 'delta']) {
      expect(layers.get(id)?.visibility).toBe('none');
    }
  });
});

describe('live recoloring with the runtime-value layer active', () => {
  it('repaints from the latest ranking, keeps the layer the only visible one, and never changes visibility', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const { registry, layers, map, stub } = mountedWithActiveLayer();
    expect(useShellStore.getState().activeLayerId).toBeNull();
    expect(resolveActiveLayerId(defs, useShellStore.getState().activeLayerId)).toBe('live');
    stub.setLayoutProperty.mockClear();
    stub.setFeatureState.mockClear();

    const throttles: RuntimePushThrottles = new Map();
    const rankingA = [
      { id: '1', score: 10 },
      { id: '2', score: 50 },
      { id: '3', score: 90 },
    ];
    const rankingB = [
      { id: '1', score: 95 },
      { id: '2', score: 5 },
      { id: '3', score: 45 },
    ];

    pushRuntimeValues(defs, rankingA, registry, map, throttles);
    vi.advanceTimersByTime(RUNTIME_PUSH_THROTTLE_MS);
    const callsBeforeB = stub.setFeatureState.mock.calls.length;
    pushRuntimeValues(defs, rankingB, registry, map, throttles);
    vi.advanceTimersByTime(RUNTIME_PUSH_THROTTLE_MS);

    const breaks = computeBreaks([RANGE.min, RANGE.max], DEFAULT_LEGEND_CLASSES);
    expect(breaks).not.toBeNull();
    const scoreB = new Map(rankingB.map((r) => [r.id, r.score]));
    const expected = FEATURE_IDS.map((id) => {
      const cls = scoreToLegendClass(scoreB.get(String(id)) ?? NaN, breaks!);
      return [{ source: SOURCE, id }, { class: cls === 'no-data' ? -1 : cls }];
    });

    const callsForB = stub.setFeatureState.mock.calls.slice(callsBeforeB);
    expect(callsForB).toEqual(expected);
    // Ranking B moves every feature to a different class than ranking A, so B was really applied.
    expect(stub.setFeatureState.mock.calls.slice(0, callsBeforeB)).not.toEqual(expected);

    expect(visibleIds(layers)).toEqual(['live']);
    expect(stub.setLayoutProperty).not.toHaveBeenCalled();

    for (const t of throttles.values()) t.cancel();
  });
});

describe('LayerPicker markup (static check)', () => {
  it('uses a fieldset, a legend, and radio inputs', () => {
    const source = readFileSync(join(UI_DIR, 'LayerPicker.tsx'), 'utf8');
    expect(source).toContain('<fieldset');
    expect(source).toContain('<legend');
    expect(source).toContain('type="radio"');
  });

  // Task 6.1 (Req 9.6): Layer_Chips in the Legend_Card replace the rendered LayerPicker.
  // The component stays exported, but SidePanel no longer renders it.
  it('is no longer rendered by SidePanel, but stays exported', () => {
    const source = readFileSync(join(UI_DIR, 'SidePanel.tsx'), 'utf8');
    expect(source).not.toContain('<LayerPicker');
    expect(readFileSync(join(UI_DIR, 'index.ts'), 'utf8')).toContain("export { LayerPicker } from './LayerPicker'");
  });
});
