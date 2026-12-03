/**
 * Shared generators and a rig for the light-mode-layers-invisible tests.
 * Ids and geometry are invented. Nothing here knows about any app.
 */
import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { createLayerRegistry } from '../layers/registry';
import type { LayerRegistry } from '../layers/registry';
import { createSelectionOutline } from '../layers/selection';
import type { LayerDef } from '../layers/types';
import { lightTokens } from '../ui/tokens';
import { createFakeMap } from './fake-map';
import type { FakeMap } from './fake-map';

export const LAYERS_SOURCE_ID = 'areas';

export const layersFixtureData: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 1,
      properties: { v: 10 },
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
    },
    {
      type: 'Feature',
      id: 2,
      properties: { v: 20 },
      geometry: { type: 'Polygon', coordinates: [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]] },
    },
    {
      type: 'Feature',
      id: 3,
      properties: { v: 35 },
      geometry: { type: 'Polygon', coordinates: [[[4, 0], [5, 0], [5, 1], [4, 1], [4, 0]]] },
    },
  ],
};

export interface RegisteredLayerSpec {
  id: string;
  visibleByDefault: boolean | undefined;
}

/** 2 to 5 registered layers with unique ids and mixed `visibleByDefault`. */
export const registeredLayersArb: fc.Arbitrary<RegisteredLayerSpec[]> = fc
  .uniqueArray(fc.stringMatching(/^[a-z]{3,8}$/), { minLength: 2, maxLength: 5 })
  .filter((ids) => !ids.includes('cl-area-outline') && !ids.includes(LAYERS_SOURCE_ID))
  .chain((ids) =>
    fc
      .array(fc.constantFrom<boolean | undefined>(undefined, true, false), {
        minLength: ids.length,
        maxLength: ids.length,
      })
      .map((flags) => ids.map((id, i) => ({ id, visibleByDefault: flags[i] }))),
  );

/** Indexes into the registered layers, in the order the user picks them. */
export const pickSequenceArb: fc.Arbitrary<number[]> = fc.array(fc.nat({ max: 20 }), { maxLength: 8 });

export type LayerEvent =
  | { kind: 'style.load' }
  | { kind: 'styledata' }
  | { kind: 'sourcedata' }
  | { kind: 'idle' }
  | { kind: 'resetStyle' }
  | { kind: 'remount' }
  | { kind: 'pick'; index: number };

/** Event sequences for a map whose `isStyleLoaded()` stays true. */
export const loadedEventSequenceArb: fc.Arbitrary<LayerEvent[]> = fc.array(
  fc.oneof(
    fc.constantFrom<LayerEvent>(
      { kind: 'style.load' },
      { kind: 'styledata' },
      { kind: 'sourcedata' },
      { kind: 'idle' },
      { kind: 'resetStyle' },
      { kind: 'remount' },
    ),
    fc.nat({ max: 20 }).map((index): LayerEvent => ({ kind: 'pick', index })),
  ),
  { maxLength: 12 },
);

export interface LayersRig {
  map: FakeMap;
  asMap: MapLibreMap;
  registry: LayerRegistry;
  ids: string[];
  /** Number of `addSource` / `addLayer` calls per id. */
  addSourceCalls: Map<string, number>;
  addLayerCalls: Map<string, number>;
  /** Number of `setData` calls per source id. */
  setDataCalls: Map<string, number>;
}

/** FakeMap (isStyleLoaded() true) with a registry of choropleth layers and call counters. */
export function createLayersRig(specs: readonly RegisteredLayerSpec[]): LayersRig {
  const map = createFakeMap();
  const addSourceCalls = new Map<string, number>();
  const addLayerCalls = new Map<string, number>();
  const setDataCalls = new Map<string, number>();
  const bump = (m: Map<string, number>, id: string): void => {
    m.set(id, (m.get(id) ?? 0) + 1);
  };
  const addSource = map.addSource.bind(map);
  map.addSource = (id, spec) => {
    bump(addSourceCalls, id);
    addSource(id, spec);
    const src = map.getSource(id) as Record<string, unknown>;
    src.setData = (d: unknown) => {
      bump(setDataCalls, id);
      src.data = d;
    };
    return map;
  };
  const addLayer = map.addLayer.bind(map);
  map.addLayer = (spec, beforeId) => {
    bump(addLayerCalls, spec.id);
    return addLayer(spec, beforeId);
  };
  (map as unknown as { setPaintProperty: () => void }).setPaintProperty = () => undefined;

  const registry = createLayerRegistry(lightTokens);
  for (const s of specs) {
    const def: LayerDef = {
      id: s.id,
      source: LAYERS_SOURCE_ID,
      type: 'choropleth',
      property: 'v',
      legend: { title: s.id, classes: 3 },
      ...(s.visibleByDefault === undefined ? {} : { visibleByDefault: s.visibleByDefault }),
    };
    registry.register(def);
  }
  return {
    map,
    asMap: map as unknown as MapLibreMap,
    registry,
    ids: specs.map((s) => s.id),
    addSourceCalls,
    addLayerCalls,
    setDataCalls,
  };
}

export const newSelectionOutline = () => createSelectionOutline(lightTokens);
