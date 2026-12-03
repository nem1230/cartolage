import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { applyBasemapOverrides } from './basemap-overrides';
import { addBelowLabels, firstLabelLayerId } from './label-order';

type StubLayer = { id: string; type: string };

function stubMap(layers: StubLayer[], paintFails: (layerId: string, prop: string) => boolean = () => false) {
  const addLayer = vi.fn();
  const setPaintProperty = vi.fn((layerId: string, prop: string, _value: unknown) => {
    if (paintFails(layerId, prop)) throw new Error('bad property');
  });
  const map = {
    getStyle: () => ({ layers }),
    getLayer: (id: string) => layers.find((l) => l.id === id),
    addLayer,
    setPaintProperty,
  } as unknown as MapLibreMap;
  return { map, addLayer, setPaintProperty };
}

const spec = { id: 'data', type: 'fill', source: 's' } as LayerSpecification;

describe('firstLabelLayerId', () => {
  it('returns the first symbol layer id', () => {
    const { map } = stubMap([
      { id: 'bg', type: 'background' },
      { id: 'roads', type: 'line' },
      { id: 'place-labels', type: 'symbol' },
      { id: 'poi-labels', type: 'symbol' },
    ]);
    expect(firstLabelLayerId(map)).toBe('place-labels');
  });

  it('returns undefined when there is no symbol layer', () => {
    const { map } = stubMap([{ id: 'bg', type: 'background' }]);
    expect(firstLabelLayerId(map)).toBeUndefined();
  });

  it('returns undefined when the style is not readable', () => {
    const map = {
      getStyle: () => {
        throw new Error('Style is not done loading');
      },
    } as unknown as MapLibreMap;
    expect(firstLabelLayerId(map)).toBeUndefined();
  });
});

describe('addBelowLabels', () => {
  it('inserts before the first label layer', () => {
    const { map, addLayer } = stubMap([
      { id: 'roads', type: 'line' },
      { id: 'labels', type: 'symbol' },
    ]);
    addBelowLabels(map, spec);
    expect(addLayer).toHaveBeenCalledWith(spec, 'labels');
  });

  it('adds to the top of the stack when there is no symbol layer', () => {
    const { map, addLayer } = stubMap([{ id: 'roads', type: 'line' }]);
    addBelowLabels(map, spec);
    expect(addLayer).toHaveBeenCalledWith(spec, undefined);
  });
});

describe('applyBasemapOverrides', () => {
  it('applies every property of existing layers', () => {
    const { map, setPaintProperty } = stubMap([
      { id: 'background', type: 'background' },
      { id: 'water', type: 'fill' },
    ]);
    applyBasemapOverrides(map, {
      background: { 'background-color': '#111111' },
      water: { 'fill-color': '#222222', 'fill-opacity': 0.5 },
    });
    expect(setPaintProperty).toHaveBeenCalledTimes(3);
    expect(setPaintProperty).toHaveBeenCalledWith('background', 'background-color', '#111111');
    expect(setPaintProperty).toHaveBeenCalledWith('water', 'fill-opacity', 0.5);
  });

  it('skips missing layers without calling setPaintProperty for them', () => {
    const { map, setPaintProperty } = stubMap([{ id: 'water', type: 'fill' }]);
    applyBasemapOverrides(map, { ghost: { 'fill-color': '#000000' }, water: { 'fill-color': '#222222' } });
    expect(setPaintProperty).toHaveBeenCalledTimes(1);
    expect(setPaintProperty).toHaveBeenCalledWith('water', 'fill-color', '#222222');
  });

  it('skips a rejected property and still applies the rest', () => {
    const { map, setPaintProperty } = stubMap(
      [{ id: 'water', type: 'fill' }],
      (_id, prop) => prop === 'bogus',
    );
    expect(() =>
      applyBasemapOverrides(map, { water: { bogus: 1, 'fill-color': '#222222' } }),
    ).not.toThrow();
    expect(setPaintProperty).toHaveBeenCalledWith('water', 'fill-color', '#222222');
  });

  it('does not throw when getLayer itself throws', () => {
    const map = {
      getLayer: () => {
        throw new Error('no style');
      },
    } as unknown as MapLibreMap;
    expect(() => applyBasemapOverrides(map, { water: { 'fill-color': '#000000' } })).not.toThrow();
  });
});
