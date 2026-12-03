import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { attachMapInteraction } from '../map/interaction';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { lightTokens } from '../ui/tokens';
import { applyActiveLayer } from './active-layer';
import { createLayerRegistry } from './registry';
import { createSelectionOutline, HOVER_LAYER_PREFIX, SELECTION_LAYER_PREFIX } from './selection';
import type { LayerDef } from './types';

// Written before the fix: ./selection does not exist yet.
// Validates: Requirements 1.4, 1.7, 2.3, 2.7, 3.4, 3.9

const SOURCE = 'areas';

function square(x: number, y: number): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
        [x, y],
      ],
    ],
  };
}

const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 17, properties: {}, geometry: square(0, 0) },
    { type: 'Feature', id: 18, properties: {}, geometry: square(2, 0) },
    { type: 'Feature', id: 19, properties: {}, geometry: { type: 'Point', coordinates: [4.5, 0.5] } },
  ],
};

const scoredDef: LayerDef = {
  id: 'scored',
  source: SOURCE,
  type: 'runtime-value',
  range: { min: 0, max: 100 },
  legend: { title: 'Score' },
};

const incomeDef: LayerDef = {
  id: 'income',
  source: SOURCE,
  type: 'choropleth',
  property: 'income',
  legend: { title: 'Income' },
};

const asMap = (m: FakeMap): MapLibreMap => m as unknown as MapLibreMap;

function setup() {
  const map = createFakeMap();
  const registry = createLayerRegistry(lightTokens);
  registry.register(scoredDef);
  registry.register(incomeDef);
  const outline = createSelectionOutline(lightTokens);
  const registryIds = new Set(registry.list().map((d) => d.id));
  // The selection layers only; the hover layers have their own tests (selection-hover.test.ts).
  const outlineLayerIds = (): string[] =>
    map.layerIds().filter((id) => !registryIds.has(id) && !id.startsWith(HOVER_LAYER_PREFIX));
  const mountAll = (activeId: string | null = 'scored'): void => {
    registry.mount(asMap(map), SOURCE, data);
    applyActiveLayer(asMap(map), registry, activeId);
    outline.mount(asMap(map), SOURCE, data);
  };
  const selectedKeys = (): string[] =>
    Object.entries(map.featureStates())
      .filter(([, state]) => state['selected'] === true)
      .map(([key]) => key)
      .sort();
  return { map, registry, outline, outlineLayerIds, mountAll, selectedKeys };
}

describe('createSelectionOutline: select', () => {
  it('sets selected: true on the source and the raw integer id for a string id (1.7)', () => {
    const { map, outline, mountAll } = setup();
    mountAll();
    outline.select(asMap(map), '17');
    expect(map.getFeatureState({ source: SOURCE, id: 17 })).toMatchObject({ selected: true });
    expect(Object.keys(map.featureStates())).toContain(`${SOURCE}:17`);
  });

  it('selecting A then B sets B true and A false (2.7)', () => {
    const { map, outline, mountAll, selectedKeys } = setup();
    mountAll();
    outline.select(asMap(map), '17');
    outline.select(asMap(map), '18');
    expect(map.getFeatureState({ source: SOURCE, id: 18 })['selected']).toBe(true);
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['selected']).toBe(false);
    expect(selectedKeys()).toEqual([`${SOURCE}:18`]);
  });

  it('select(null) leaves no feature selected (2.7)', () => {
    const { map, outline, mountAll, selectedKeys } = setup();
    mountAll();
    outline.select(asMap(map), '17');
    outline.select(asMap(map), null);
    expect(selectedKeys()).toEqual([]);
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['selected']).toBe(false);
  });

  it('selects a point feature by its integer id', () => {
    const { map, outline, mountAll, selectedKeys } = setup();
    mountAll();
    outline.select(asMap(map), '19');
    expect(selectedKeys()).toEqual([`${SOURCE}:19`]);
  });

  it('selects a feature that has a string id without error and sets no state', () => {
    const map = createFakeMap();
    const outline = createSelectionOutline(lightTokens);
    const stringIdData: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', id: 'zone-a', properties: {}, geometry: square(0, 0) }],
    };
    map.addSource(SOURCE, { type: 'geojson', data: stringIdData });
    outline.mount(asMap(map), SOURCE, stringIdData);
    expect(() => outline.select(asMap(map), 'zone-a')).not.toThrow();
    expect(map.featureStates()).toEqual({});
  });

  it('is a no-op when the id names no mounted feature', () => {
    const { map, outline, mountAll } = setup();
    mountAll();
    // mount seeds { class: -1 } on every feature, so compare against a snapshot, not {}.
    const before = map.featureStates();
    const spy = vi.spyOn(map, 'setFeatureState');
    expect(() => outline.select(asMap(map), '999')).not.toThrow();
    expect(map.featureStates()).toEqual(before);
    expect(Object.values(map.featureStates()).some((state) => 'selected' in state)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('is a no-op before any mount and when the source is missing', () => {
    const { map, outline, mountAll } = setup();
    expect(() => outline.select(asMap(map), '17')).not.toThrow();
    expect(map.featureStates()).toEqual({});

    mountAll();
    outline.select(asMap(map), '17');
    map.removeSource(SOURCE);
    const spy = vi.spyOn(map, 'setFeatureState');
    expect(() => outline.select(asMap(map), '18')).not.toThrow();
    expect(() => outline.select(asMap(map), null)).not.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });

  it('leaves a runtime-value class state intact across select and clear (3.4)', () => {
    const { map, registry, outline, mountAll } = setup();
    registry.mount(asMap(map), SOURCE, data);
    registry.setRuntimeValues(asMap(map), 'scored', { '17': 90, '18': 10, '19': 50 });
    const classOf = (id: number): unknown => map.getFeatureState({ source: SOURCE, id })['class'];
    const before = [17, 18, 19].map(classOf);
    expect(before.every((c) => typeof c === 'number')).toBe(true);

    mountAll();
    outline.select(asMap(map), '17');
    expect([17, 18, 19].map(classOf)).toEqual(before);
    outline.select(asMap(map), '18');
    expect([17, 18, 19].map(classOf)).toEqual(before);
    outline.select(asMap(map), null);
    expect([17, 18, 19].map(classOf)).toEqual(before);
  });
});

describe('createSelectionOutline: mount', () => {
  it('adds a halo line, an accent line and a circle layer for the source, and mounting again adds nothing (idempotent)', () => {
    const { map, outline, mountAll, outlineLayerIds } = setup();
    mountAll();
    const ids = outlineLayerIds();
    expect(ids).toHaveLength(3);
    const types = ids.map((id) => map.getLayer(id)?.type).sort();
    expect(types).toEqual(['circle', 'line', 'line']);

    expect(() => outline.mount(asMap(map), SOURCE, data)).not.toThrow();
    expect(outlineLayerIds()).toEqual(ids);
    expect(outlineLayerIds().filter((id) => map.getLayer(id)?.type === 'line')).toHaveLength(2);
    expect(outlineLayerIds().filter((id) => map.getLayer(id)?.type === 'circle')).toHaveLength(1);
  });

  it('draws both outline layers from the source and filters the circle layer to Point geometry', () => {
    const { map, outlineLayerIds, mountAll } = setup();
    mountAll();
    const layers = outlineLayerIds().map((id) => map.getLayer(id));
    for (const layer of layers) expect(layer?.source).toBe(SOURCE);
    const circle = layers.find((l) => l?.type === 'circle');
    expect(circle?.filter).toEqual(['==', ['geometry-type'], 'Point']);
  });

  it('keeps outline layer ids out of interactiveLayerIds()', () => {
    const { registry, outlineLayerIds, mountAll } = setup();
    mountAll();
    const interactive = registry.interactiveLayerIds();
    for (const id of outlineLayerIds()) expect(interactive).not.toContain(id);
  });

  it('adds outline layers on top of the data layers', () => {
    const { map, registry, outlineLayerIds, mountAll } = setup();
    mountAll();
    const order = map.layerIds();
    const lastDataIndex = Math.max(...registry.list().map((d) => order.indexOf(d.id)));
    for (const id of outlineLayerIds()) expect(order.indexOf(id)).toBeGreaterThan(lastDataIndex);
  });
});

describe('selection highlight styling (ui-polish 8.1, 8.2)', () => {
  // Feature: ui-polish, Requirement 8: halo, accent line and point ring are driven by feature-state.
  const paintOf = (map: FakeMap, id: string): Record<string, unknown> => map.getLayer(id)?.paint ?? {};
  const selectedCase = (value: unknown): { selected: number; unselected: number } => {
    expect(Array.isArray(value)).toBe(true);
    const [op, cond, selected, unselected] = value as [string, unknown[], number, number];
    expect(op).toBe('case');
    expect(JSON.stringify(cond)).toContain('feature-state');
    expect(JSON.stringify(cond)).toContain('selected');
    return { selected, unselected };
  };

  it('draws a 3px accent line over a wider, blurred, surface-colored halo', () => {
    const { map, mountAll } = setup();
    mountAll();
    const ids = map.layerIds();
    const halo = paintOf(map, `${SELECTION_LAYER_PREFIX}halo:${SOURCE}`);
    const line = paintOf(map, `${SELECTION_LAYER_PREFIX}line:${SOURCE}`);

    expect(line['line-color']).toBe(lightTokens.color.accent);
    expect(selectedCase(line['line-width']).selected).toBe(3);
    expect(selectedCase(line['line-width']).unselected).toBe(0);

    expect(halo['line-color']).toBe(lightTokens.color.surface);
    expect(selectedCase(halo['line-width']).selected).toBeGreaterThanOrEqual(3 + 3);
    expect(selectedCase(halo['line-width']).unselected).toBe(0);
    expect(halo['line-blur'] as number).toBeGreaterThan(0);

    // The halo sits under the accent line.
    expect(ids.indexOf(`${SELECTION_LAYER_PREFIX}halo:${SOURCE}`)).toBeLessThan(
      ids.indexOf(`${SELECTION_LAYER_PREFIX}line:${SOURCE}`),
    );
  });

  it('enlarges a selected point and adds an accent ring', () => {
    const { map, mountAll } = setup();
    mountAll();
    const circle = paintOf(map, `${SELECTION_LAYER_PREFIX}circle:${SOURCE}`);
    const radius = selectedCase(circle['circle-radius']);
    expect(radius.selected).toBeGreaterThan(radius.unselected);
    expect(circle['circle-stroke-color']).toBe(lightTokens.color.accent);
    expect(selectedCase(circle['circle-stroke-width']).selected).toBeGreaterThan(0);
    expect(selectedCase(circle['circle-stroke-width']).unselected).toBe(0);
  });

  it('keeps one selected feature at a time and clears it on null', () => {
    const { map, outline, mountAll, selectedKeys } = setup();
    mountAll();
    outline.select(asMap(map), '17');
    outline.select(asMap(map), '19');
    expect(selectedKeys()).toEqual([`${SOURCE}:19`]);
    outline.select(asMap(map), null);
    expect(selectedKeys()).toEqual([]);
  });

  it('keeps every selection layer id under the shared prefix', () => {
    const { outlineLayerIds, mountAll } = setup();
    mountAll();
    for (const id of outlineLayerIds()) expect(id.startsWith(SELECTION_LAYER_PREFIX)).toBe(true);
  });
});

describe('style swap (1.4, 2.3, 2.7)', () => {
  it('restores the outline layers and selected: true on 17 after resetStyle, and clicks reach the same handlers', () => {
    const { map, outline, outlineLayerIds, mountAll, selectedKeys } = setup();
    mountAll();
    outline.select(asMap(map), '17');
    expect(selectedKeys()).toEqual([`${SOURCE}:17`]);

    const onSelect = vi.fn();
    const onClear = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['scored', 'income'], onSelect, onClear }));
    const listeners = {
      click: map.listenerCount('click'),
      mousemove: map.listenerCount('mousemove'),
      mouseout: map.listenerCount('mouseout'),
    };
    expect(listeners.click).toBe(1);

    // Style swap: layers, sources and feature state are gone, then style.load fires.
    const loaded = vi.fn();
    map.on('style.load', loaded);
    map.resetStyle();
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(map.layerIds()).toEqual([]);
    expect(selectedKeys()).toEqual([]);

    // What the shell does on every style.load.
    mountAll();
    outline.select(asMap(map), '17');

    expect(outlineLayerIds()).toHaveLength(3);
    expect(selectedKeys()).toEqual([`${SOURCE}:17`]);
    expect(map.getFeatureState({ source: SOURCE, id: 17 })['selected']).toBe(true);

    // Handlers were not re-registered, and they still work.
    expect(map.listenerCount('click')).toBe(listeners.click);
    expect(map.listenerCount('mousemove')).toBe(listeners.mousemove);
    expect(map.listenerCount('mouseout')).toBe(listeners.mouseout);
    map.setRenderedFeatures([{ layerId: 'scored', id: 18 }]);
    map.fire('click', { point: { x: 10, y: 10 } });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(18);
  });
});

describe('visibility switching (3.9)', () => {
  it('applyActiveLayer after outline mount changes visibility only on registry layers', () => {
    const { map, registry, outline, outlineLayerIds, mountAll } = setup();
    mountAll('scored');
    const outlineIds = outlineLayerIds();
    const layoutBefore = outlineIds.map((id) => ({ ...(map.getLayer(id)?.layout ?? {}) }));

    const spy = vi.spyOn(map, 'setLayoutProperty');
    outline.mount(asMap(map), SOURCE, data);
    applyActiveLayer(asMap(map), registry, 'income');

    const touched = spy.mock.calls.map((call) => call[0]);
    expect(touched.length).toBeGreaterThan(0);
    for (const id of touched) expect(outlineIds).not.toContain(id);
    expect(new Set(touched)).toEqual(new Set(['scored', 'income']));
    expect(map.getLayoutProperty('scored', 'visibility')).toBe('none');
    expect(map.getLayoutProperty('income', 'visibility')).toBe('visible');
    expect(outlineIds.map((id) => ({ ...(map.getLayer(id)?.layout ?? {}) }))).toEqual(layoutBefore);
  });
});
