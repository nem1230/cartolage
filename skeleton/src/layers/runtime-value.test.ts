import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { lightTokens } from '../ui/tokens';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

const CLASS_COUNT = 5;

const def: LayerDef = {
  id: 'live',
  source: 'src',
  type: 'runtime-value',
  range: { min: 0, max: 100 },
  legend: { title: 'Live', classes: CLASS_COUNT },
};

function feature(id: unknown): GeoJSON.Feature {
  return {
    type: 'Feature',
    ...(id === undefined ? {} : { id: id as number }),
    geometry: { type: 'Point', coordinates: [-112.07, 33.44] },
    properties: {},
  };
}

function collection(...ids: unknown[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: ids.map(feature) };
}

function stubMap() {
  const stub = {
    getSource: vi.fn(() => undefined),
    addSource: vi.fn(),
    getLayer: vi.fn(() => undefined),
    addLayer: vi.fn(),
    setLayoutProperty: vi.fn(),
    setFeatureState: vi.fn(),
  };
  return { stub, map: stub as unknown as MapLibreMap };
}

/** Last class written per feature id. */
function classesById(stub: ReturnType<typeof stubMap>['stub']): Map<number, number> {
  const out = new Map<number, number>();
  for (const [target, state] of stub.setFeatureState.mock.calls as unknown as [
    { id: number },
    { class: number },
  ][]) {
    out.set(target.id, state.class);
  }
  return out;
}

function setup() {
  const registry = createLayerRegistry(lightTokens);
  registry.register(def);
  return { registry, ...stubMap() };
}

describe('runtime-value layer', () => {
  it('register() without range throws RangeError', () => {
    const registry = createLayerRegistry(lightTokens);
    const { range: _range, ...noRange } = def;
    void _range;
    expect(() => registry.register(noRange)).toThrow(RangeError);
  });

  it('mounts one fill layer with a step color expression and no promoteId', () => {
    const { registry, stub, map } = setup();
    registry.mount(map, 'src', collection(1, 2));
    expect(stub.addSource.mock.calls[0]?.[1]).not.toHaveProperty('promoteId');
    expect(stub.addLayer).toHaveBeenCalledTimes(1);
    const layer = stub.addLayer.mock.calls[0]?.[0] as { id: string; type: string; paint: Record<string, unknown> };
    expect(layer).toMatchObject({ id: 'live', type: 'fill' });
    const expr = layer.paint['fill-color'] as unknown[];
    expect(expr[0]).toBe('step');
    expect(expr[1]).toEqual(['coalesce', ['feature-state', 'class'], -1]);
    expect(expr[2]).toBe(lightTokens.color.noData);
  });

  it('writes feature state with the integer id', () => {
    const { registry, stub, map } = setup();
    registry.mount(map, 'src', collection(7));
    registry.setRuntimeValues(map, 'live', { '7': 50 });
    expect(stub.setFeatureState).toHaveBeenLastCalledWith({ source: 'src', id: 7 }, { class: 2 });
  });

  it('skips string, fractional, and missing ids without throwing', () => {
    const { registry, stub, map } = setup();
    registry.mount(map, 'src', collection('a', 1.5, undefined, 4));
    expect(() => registry.setRuntimeValues(map, 'live', { a: 10, '1.5': 10, '4': 10 })).not.toThrow();
    expect([...classesById(stub).keys()]).toEqual([4]);
  });

  it('applies values supplied before mount(), and again after a second mount()', () => {
    const { registry, stub, map } = setup();
    registry.setRuntimeValues(map, 'live', { '1': 90 });
    expect(stub.setFeatureState).not.toHaveBeenCalled();

    registry.mount(map, 'src', collection(1));
    expect(stub.setFeatureState).toHaveBeenCalledTimes(1);
    expect(classesById(stub).get(1)).toBe(CLASS_COUNT - 1);

    registry.mount(map, 'src', collection(1));
    expect(stub.setFeatureState).toHaveBeenCalledTimes(2);
    expect(classesById(stub).get(1)).toBe(CLASS_COUNT - 1);
  });

  it('puts missing and non-finite values in class -1', () => {
    const { registry, stub, map } = setup();
    registry.mount(map, 'src', collection(1, 2, 3, 4));
    registry.setRuntimeValues(map, 'live', { '2': NaN, '3': Infinity, '4': null });
    const classes = classesById(stub);
    expect(classes.get(1)).toBe(-1);
    expect(classes.get(2)).toBe(-1);
    expect(classes.get(3)).toBe(-1);
    expect(classes.get(4)).toBe(-1);
  });

  it('puts out-of-range finite values in the lowest or highest class', () => {
    const { registry, stub, map } = setup();
    registry.mount(map, 'src', collection(1, 2));
    registry.setRuntimeValues(map, 'live', { '1': -500, '2': 5000 });
    const classes = classesById(stub);
    expect(classes.get(1)).toBe(0);
    expect(classes.get(2)).toBe(CLASS_COUNT - 1);
  });

  it('keeps legend breaks and class colors identical for different data arguments', () => {
    const { registry } = setup();
    const a = registry.legend('live', collection(1));
    const b = registry.legend('live', {
      type: 'FeatureCollection',
      features: [{ ...feature(2), properties: { x: 12345 } }],
    });
    expect(b).toEqual(a);
    expect(a.classes).toHaveLength(CLASS_COUNT + 1);
    expect(a.classes[a.classes.length - 1]?.noData).toBe(true);
  });
});
