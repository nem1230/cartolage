import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { pickFeatureId } from './pick';

// Failing-first tests, written before `pick.ts` exists.
// Validates: Requirements 1.6, 2.4, 2.6, 3.5, 3.7

const POINT = { x: 10, y: 20 };

function mapWithLayers(hidden: readonly string[] = []) {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  for (const id of ['layer-a', 'layer-b', 'layer-c']) {
    map.addLayer({
      id,
      type: 'fill',
      source: 'areas',
      ...(hidden.includes(id) ? { layout: { visibility: 'none' } } : {}),
    });
  }
  return map;
}

describe('pickFeatureId layer selection', () => {
  it('queries only layers that are not hidden', () => {
    const map = mapWithLayers(['layer-b']);
    map.setRenderedFeatures([{ layerId: 'layer-a', id: 1 }]);

    pickFeatureId(map, POINT, ['layer-a', 'layer-b', 'layer-c']);

    expect(map.queryCalls).toEqual([{ point: POINT, layers: ['layer-a', 'layer-c'] }]);
  });

  it("treats an explicit 'visible' layout value as visible", () => {
    const map = mapWithLayers();
    map.setLayoutProperty('layer-a', 'visibility', 'visible');

    pickFeatureId(map, POINT, ['layer-a']);

    expect(map.queryCalls[0]?.layers).toEqual(['layer-a']);
  });

  it('queries a duplicated layer id once', () => {
    const map = mapWithLayers();

    pickFeatureId(map, POINT, ['layer-a', 'layer-b', 'layer-a', 'layer-a']);

    expect(map.queryCalls).toHaveLength(1);
    expect(map.queryCalls[0]?.layers).toEqual(['layer-a', 'layer-b']);
  });

  it('skips ids that are not on the map', () => {
    const map = mapWithLayers();

    expect(() => pickFeatureId(map, POINT, ['missing-layer', 'layer-a'])).not.toThrow();

    expect(map.queryCalls[0]?.layers).toEqual(['layer-a']);
  });

  it.each([
    ['an empty id list', [], []],
    ['only missing ids', ['missing-layer'], []],
    ['only hidden layers', ['layer-a', 'layer-b'], ['layer-a', 'layer-b']],
  ])('returns null without querying for %s', (_name, ids, hidden) => {
    const map = mapWithLayers(hidden);
    map.setRenderedFeatures([
      { layerId: 'layer-a', id: 1 },
      { layerId: 'layer-b', id: 2 },
    ]);

    expect(pickFeatureId(map, POINT, ids)).toBeNull();
    expect(map.queryCalls).toEqual([]);
  });
});

describe('pickFeatureId feature ids', () => {
  it('returns the id of the only feature', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', id: 17 }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe(17);
  });

  it('accepts a feature id of 0', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', id: 0 }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe(0);
  });

  it('falls back to a string properties.id', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', properties: { id: 'zone-9' } }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe('zone-9');
  });

  it('falls back to a number properties.id, including 0', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', properties: { id: 0 } }]);
    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe(0);

    map.setRenderedFeatures([{ layerId: 'layer-a', properties: { id: 42 } }]);
    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe(42);
  });

  it('prefers feature.id over properties.id', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', id: 3, properties: { id: 'other' } }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBe(3);
  });

  it.each([
    ['no id and no properties.id', { properties: {} }],
    ['null properties', { properties: null }],
    ['a properties.id that is not a string or number', { properties: { id: { nested: true } } }],
  ])('returns null for a feature with %s', (_name, extra) => {
    const map = mapWithLayers();
    map.setRenderedFeatures([{ layerId: 'layer-a', ...extra }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBeNull();
  });

  it('returns null when nothing is rendered', () => {
    const map = mapWithLayers();

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBeNull();
  });

  it('skips a feature without an id and returns the next one', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([
      { layerId: 'layer-a', properties: {} },
      { layerId: 'layer-b', id: 8 },
    ]);

    expect(pickFeatureId(map, POINT, ['layer-a', 'layer-b'])).toBe(8);
  });

  it('returns the topmost feature when different features overlap', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([
      { layerId: 'layer-b', id: 3 },
      { layerId: 'layer-a', id: 9 },
    ]);

    expect(pickFeatureId(map, POINT, ['layer-a', 'layer-b'])).toBe(3);
  });

  it('returns one id when several layers report the same feature', () => {
    const map = mapWithLayers();
    map.setRenderedFeatures([
      { layerId: 'layer-a', id: 17 },
      { layerId: 'layer-b', id: 17 },
      { layerId: 'layer-c', id: 17 },
    ]);

    expect(pickFeatureId(map, POINT, ['layer-a', 'layer-b', 'layer-c'])).toBe(17);
  });
});

describe('pickFeatureId with an engine that ignores the layers option', () => {
  it('ignores features from hidden layers', () => {
    const map = mapWithLayers(['layer-b', 'layer-c']);
    map.ignoreLayersOption = true;
    map.setRenderedFeatures([
      { layerId: 'layer-b', id: 90 },
      { layerId: 'layer-c', id: 91 },
    ]);

    // layer-a is visible but draws nothing at the point.
    expect(pickFeatureId(map, POINT, ['layer-a', 'layer-b', 'layer-c'])).toBeNull();
  });

  it('returns the visible feature even when hidden-layer features come first', () => {
    const map = mapWithLayers(['layer-b']);
    map.ignoreLayersOption = true;
    map.setRenderedFeatures([
      { layerId: 'layer-b', id: 90 },
      { layerId: 'layer-a', id: 5 },
    ]);

    expect(pickFeatureId(map, POINT, ['layer-a', 'layer-b'])).toBe(5);
  });

  it('ignores features from layers that were not asked about', () => {
    const map = mapWithLayers();
    map.ignoreLayersOption = true;
    map.setRenderedFeatures([{ layerId: 'layer-c', id: 77 }]);

    expect(pickFeatureId(map, POINT, ['layer-a'])).toBeNull();
  });
});
