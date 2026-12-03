import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import type { LoadResult } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import {
  clusterCountLayerId,
  clusterLayerId,
  iconImageId,
  iconLayerId,
  labelLayerId,
} from '../layers/points';
import { createLayerRegistry } from '../layers/registry';
import { createSelectionOutline, raiseSelectionLayers } from '../layers/selection';
import type { LayerDef } from '../layers/types';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { drawAreaOutline, mountAllLayers, OUTLINE_ID } from '../ui/mount-plan';
import { lightTokens } from '../ui/tokens';
import { addDataTop, addOverlayTop, DATA_LAYER_METADATA_KEY, firstLabelLayerId, TIER_METADATA_KEY } from './label-order';
import { createMapOverlayMounter } from './overlay';
import type { MapOverlaySpec } from './overlay';

// Layer tiers, as examples. The property file covers the same rules over generated styles.

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const radius: AreaQuery = { kind: 'radius', center: [0, 10], radius: 5, unit: 'km' };
const SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>';

/** The reported style: road lines sit above the first symbol layer. */
const ROADS_ABOVE_LABELS = [
  { id: 'bg', type: 'background' },
  { id: 'labels-a', type: 'symbol' },
  { id: 'road', type: 'line' },
  { id: 'labels-b', type: 'symbol' },
];

const pointData: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [1, 2].map((id) => ({
    type: 'Feature' as const,
    id,
    properties: { kind: 'a', name: `P${id}` },
    geometry: { type: 'Point' as const, coordinates: [id, 10] },
  })),
};
const polygonData: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [1, 2].map((id) => ({
    type: 'Feature' as const,
    id,
    properties: { v: id * 10 },
    geometry: { type: 'Polygon' as const, coordinates: [[[id, 0], [id + 1, 0], [id + 1, 1], [id, 1], [id, 0]]] },
  })),
};
const resultsFor = (data: GeoJSON.FeatureCollection) =>
  [{ adapterId: 'src', data }] as unknown as readonly LoadResult<Record<string, unknown>>[];

const pointsDef: LayerDef = {
  id: 'pts',
  source: 'src',
  type: 'points',
  legend: { title: 'Points' },
  label: { property: 'name' },
  cluster: { maxZoom: 9, radiusPx: 50 },
  icon: { property: 'kind', images: { a: { svg: SVG } } },
};
const fillDef: LayerDef = {
  id: 'fill',
  source: 'src',
  type: 'choropleth',
  property: 'v',
  legend: { title: 'Fill', classes: 3 },
};

const routeSpec: MapOverlaySpec = {
  sources: { 'route-src': { type: 'FeatureCollection', features: [] } },
  layers: [
    { id: 'route-line', type: 'line', source: 'route-src' },
    { id: 'route-pattern', type: 'symbol', source: 'route-src' },
    { id: 'pin-circle', type: 'circle', source: 'route-src' },
    { id: 'pin-number', type: 'symbol', source: 'route-src' },
  ] as LayerSpecification[],
};
const ROUTE_IDS = routeSpec.layers.map((l) => l.id);

function setup(def: LayerDef, data: GeoJSON.FeatureCollection) {
  const map = createFakeMap();
  map.setBaseLayers(ROADS_ABOVE_LABELS);
  const registry = createLayerRegistry(lightTokens);
  registry.register(def);
  const selectionOutline = createSelectionOutline(lightTokens);
  const deps = {
    results: resultsFor(data),
    layerRegistry: registry,
    selectionOutline,
    activeLayerId: null,
    selectedId: null,
  };
  return { map, deps, selectionOutline, mounter: createMapOverlayMounter() };
}

describe('layer tiers: reported bug (road lines above the first symbol layer)', () => {
  it('draws points, icons, clusters, the outline, route layers and highlights above the road', async () => {
    const { map, deps, selectionOutline, mounter } = setup(pointsDef, pointData);
    map.addImage(iconImageId('pts', 'a'), {}); // already rasterized, so the icon layer follows asynchronously
    mountAllLayers(asMap(map), deps);
    drawAreaOutline(asMap(map), radius, '#ff0000');
    mounter.mount(asMap(map), routeSpec);
    selectionOutline.hover(asMap(map), '1');
    await settle(); // the icon layer is added after the images are ready, after the overlay

    const ids = map.layerIds();
    const at = (id: string): number => ids.indexOf(id);
    const family = ['pts', labelLayerId('pts'), clusterLayerId('pts'), clusterCountLayerId('pts'), iconLayerId('pts')];
    for (const id of [...family, OUTLINE_ID, ...ROUTE_IDS]) {
      expect(at(id)).toBeGreaterThan(at('road'));
      expect(at(id)).toBeGreaterThan(at('labels-b'));
    }
    // The icon layer was added last, yet it sits under the route and pins.
    expect(at(iconLayerId('pts'))).toBeLessThan(at('route-line'));
    for (const id of [...family, OUTLINE_ID]) {
      for (const route of ROUTE_IDS) expect(at(id)).toBeLessThan(at(route));
    }
    // Route layers keep spec order; hover then selection are the last layers.
    expect(ids.filter((id) => ROUTE_IDS.includes(id))).toEqual(ROUTE_IDS);
    expect(ids.slice(-5)).toEqual([
      'cl-hover-line:src',
      'cl-hover-circle:src',
      'cl-selected-halo:src',
      'cl-selected-line:src',
      'cl-selected-circle:src',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps basemap labels findable: layers added on the top tiers never count as the first label', async () => {
    const { map, deps, mounter } = setup(pointsDef, pointData);
    map.addImage(iconImageId('pts', 'a'), {});
    mountAllLayers(asMap(map), deps);
    mounter.mount(asMap(map), routeSpec);
    await settle();
    expect(firstLabelLayerId(asMap(map))).toBe('labels-a');

    const noLabels = createFakeMap();
    noLabels.setBaseLayers([{ id: 'bg', type: 'background' }]);
    createMapOverlayMounter().mount(asMap(noLabels), routeSpec);
    expect(firstLabelLayerId(asMap(noLabels))).toBeUndefined();
  });

  it('records the tier on each layer and the data-layer marker on symbol layers', async () => {
    const { map, deps, mounter } = setup(pointsDef, pointData);
    map.addImage(iconImageId('pts', 'a'), {});
    mountAllLayers(asMap(map), deps);
    drawAreaOutline(asMap(map), radius, '#ff0000');
    mounter.mount(asMap(map), routeSpec);
    await settle();
    const meta = (id: string): Record<string, unknown> =>
      (map.getLayer(id)?.['metadata'] as Record<string, unknown> | undefined) ?? {};
    for (const id of ['pts', labelLayerId('pts'), clusterLayerId('pts'), clusterCountLayerId('pts'), iconLayerId('pts'), OUTLINE_ID]) {
      expect(meta(id)[TIER_METADATA_KEY]).toBe('data-top');
    }
    for (const id of ROUTE_IDS) expect(meta(id)[TIER_METADATA_KEY]).toBe('overlay');
    for (const layer of [...ROUTE_IDS, labelLayerId('pts'), iconLayerId('pts'), clusterCountLayerId('pts')]) {
      if (map.getLayer(layer)?.type === 'symbol') expect(meta(layer)[DATA_LAYER_METADATA_KEY]).toBe(true);
    }
    // The app's own specs are not changed.
    for (const layer of routeSpec.layers) expect(layer).not.toHaveProperty('metadata');
  });

  it('is idempotent: the same overlay spec adds each layer once, and again after a style reload', () => {
    const { map, mounter } = setup(pointsDef, pointData);
    let adds = 0;
    const addLayer = map.addLayer.bind(map);
    map.addLayer = (spec, before) => {
      adds += 1;
      return addLayer(spec, before);
    };
    mounter.mount(asMap(map), routeSpec);
    mounter.mount(asMap(map), routeSpec);
    expect(adds).toBe(ROUTE_IDS.length);
    map.resetStyle();
    mounter.mount(asMap(map), routeSpec);
    expect(adds).toBe(ROUTE_IDS.length * 2);
  });

  it('puts a data-top layer added after the highlight layers still below them', () => {
    const { map, deps, selectionOutline } = setup(pointsDef, pointData);
    mountAllLayers(asMap(map), deps);
    selectionOutline.hover(asMap(map), '2');
    addDataTop(asMap(map), { id: 'late', type: 'circle', source: 'src' });
    const ids = map.layerIds();
    expect(ids.indexOf('late')).toBeGreaterThan(ids.indexOf('road'));
    expect(ids.indexOf('late')).toBeLessThan(ids.indexOf('cl-hover-line:src'));
    expect(ids.indexOf('cl-hover-line:src')).toBeLessThan(ids.indexOf('cl-selected-halo:src'));
  });

  it('puts overlay layers on top of the stack, in the order they are added', () => {
    const map = createFakeMap();
    map.setBaseLayers(ROADS_ABOVE_LABELS);
    addOverlayTop(asMap(map), { id: 'o1', type: 'circle', source: 's' });
    addOverlayTop(asMap(map), { id: 'o2', type: 'circle', source: 's' });
    expect(map.layerIds()).toEqual(['bg', 'labels-a', 'road', 'labels-b', 'o1', 'o2']);
  });
});

describe('layer tiers: fills only (Sunblock-like)', () => {
  it('keeps fills and selection below the first label, and puts only the outline above the basemap', () => {
    const { map, deps } = setup(fillDef, polygonData);
    mountAllLayers(asMap(map), deps);
    drawAreaOutline(asMap(map), radius, '#ff0000');
    expect(map.layerIds()).toEqual([
      'bg',
      'fill',
      'cl-hover-line:src',
      'cl-hover-circle:src',
      'cl-selected-halo:src',
      'cl-selected-line:src',
      'cl-selected-circle:src',
      'labels-a',
      'road',
      'labels-b',
      OUTLINE_ID,
    ]);
    // Drawing the outline first gives the same stack.
    const other = setup(fillDef, polygonData);
    drawAreaOutline(asMap(other.map), radius, '#ff0000');
    mountAllLayers(asMap(other.map), other.deps);
    expect(other.map.layerIds()).toEqual(map.layerIds());
  });

  it('places hover directly below the selection layers, still below the first label, from the first mount', () => {
    const { map, deps, selectionOutline } = setup(fillDef, polygonData);
    mountAllLayers(asMap(map), deps);
    const atMount = map.layerIds();
    selectionOutline.hover(asMap(map), '1');
    raiseSelectionLayers(asMap(map));
    // Hovering adds no layer: the stack is what the mount made.
    expect(map.layerIds()).toEqual(atMount);
    expect(map.layerIds()).toEqual([
      'bg',
      'fill',
      'cl-hover-line:src',
      'cl-hover-circle:src',
      'cl-selected-halo:src',
      'cl-selected-line:src',
      'cl-selected-circle:src',
      'labels-a',
      'road',
      'labels-b',
    ]);
  });

  it('returns the selection layers below the first label once the overlay is cleared', () => {
    const { map, deps, mounter } = setup(fillDef, polygonData);
    mountAllLayers(asMap(map), deps);
    const before = map.layerIds();
    mounter.mount(asMap(map), routeSpec);
    expect(map.layerIds().slice(-5)).toEqual([
      'cl-hover-line:src',
      'cl-hover-circle:src',
      'cl-selected-halo:src',
      'cl-selected-line:src',
      'cl-selected-circle:src',
    ]);
    mounter.clear(asMap(map));
    expect(map.layerIds()).toEqual(before);
  });
});
