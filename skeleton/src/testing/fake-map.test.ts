import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from './fake-map';

// Feature: light-mode-layers-invisible. **Validates: Requirements 2.1, 3.1**

describe('FakeMap style loading state', () => {
  it('isStyleLoaded() is true by default and getStyle() is defined', () => {
    const map = createFakeMap();
    expect(map.isStyleLoaded()).toBe(true);
    expect(map.getStyle()).toBeDefined();
    expect(map.strictStyleLoading).toBe(false);
  });

  it('setStyleLoaded(true) flips the flag and fires idle; false fires nothing', () => {
    const map = createFakeMap();
    const idle = vi.fn();
    map.on('idle', idle);
    map.setStyleLoaded(false);
    expect(map.isStyleLoaded()).toBe(false);
    expect(idle).not.toHaveBeenCalled();
    map.setStyleLoaded(true);
    expect(map.isStyleLoaded()).toBe(true);
    expect(idle).toHaveBeenCalledTimes(1);
  });

  it('strict mode throws on addSource and addLayer while not loaded, and works once loaded', () => {
    const map = createFakeMap();
    map.strictStyleLoading = true;
    map.setStyleLoaded(false);
    expect(() => map.addSource('s', { type: 'geojson' })).toThrow('Style is not done loading');
    expect(() => map.addLayer({ id: 'l', type: 'fill', source: 's' })).toThrow('Style is not done loading');
    map.setStyleLoaded(true);
    map.addSource('s', { type: 'geojson' });
    map.addLayer({ id: 'l', type: 'fill', source: 's' });
    expect(map.layerIds()).toEqual(['l']);
  });

  it('non-strict mode does not throw while not loaded', () => {
    const map = createFakeMap();
    map.setStyleLoaded(false);
    expect(() => map.addSource('s', { type: 'geojson' })).not.toThrow();
  });
});

// Feature: ui-polish. **Validates: Requirements 5.6, 8.8, 11.7**

describe('FakeMap layer ordering', () => {
  it('addLayer puts a layer on top, or just below beforeId', () => {
    const map = createFakeMap();
    map.addLayer({ id: 'a', type: 'fill' });
    map.addLayer({ id: 'labels', type: 'symbol' });
    map.addLayer({ id: 'data', type: 'fill' }, 'labels');
    expect(map.layerIds()).toEqual(['a', 'data', 'labels']);
  });

  it('an unknown beforeId fires error and adds nothing', () => {
    const map = createFakeMap();
    const onError = vi.fn();
    map.on('error', onError);
    map.addLayer({ id: 'x', type: 'fill' }, 'ghost');
    expect(map.layerIds()).toEqual([]);
    expect(map.errors).toHaveLength(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('moveLayer and removeLayer keep the order consistent', () => {
    const map = createFakeMap();
    for (const id of ['a', 'b', 'c']) map.addLayer({ id, type: 'fill' });
    map.moveLayer('c', 'a');
    expect(map.layerIds()).toEqual(['c', 'a', 'b']);
    map.moveLayer('c');
    expect(map.layerIds()).toEqual(['a', 'b', 'c']);
    map.removeLayer('b');
    expect(map.layerIds()).toEqual(['a', 'c']);
    expect(map.getStyle()).toEqual({ layers: [map.getLayer('a'), map.getLayer('c')] });
  });
});

describe('FakeMap paint properties', () => {
  it('setPaintProperty stores the value and records the call', () => {
    const map = createFakeMap();
    map.addLayer({ id: 'water', type: 'fill', paint: { 'fill-color': '#000000' } });
    map.setPaintProperty('water', 'fill-color', '#ffffff');
    expect(map.getPaintProperty('water', 'fill-color')).toBe('#ffffff');
    expect(map.paintCalls).toEqual([{ layerId: 'water', name: 'fill-color', value: '#ffffff' }]);
  });

  it('throws for a missing layer', () => {
    const map = createFakeMap();
    expect(() => map.setPaintProperty('ghost', 'fill-color', '#fff')).toThrow();
  });
});

describe('FakeMap images', () => {
  it('addImage, hasImage and removeImage', () => {
    const map = createFakeMap();
    map.addImage('icon', { width: 1 }, { pixelRatio: 2 });
    expect(map.hasImage('icon')).toBe(true);
    expect(map.imageIds()).toEqual(['icon']);
    expect(map.getImageSpec('icon')?.options).toEqual({ pixelRatio: 2 });
    expect(() => map.addImage('icon', {})).toThrow(/already exists/);
    map.removeImage('icon');
    map.removeImage('icon');
    expect(map.hasImage('icon')).toBe(false);
  });

  it('a style reset drops images', () => {
    const map = createFakeMap();
    map.addImage('icon', {});
    map.resetStyle();
    expect(map.hasImage('icon')).toBe(false);
  });
});

describe('FakeMap style.load replay', () => {
  it('resetStyle re-creates base layers below everything else, then fires style.load', () => {
    const map = createFakeMap();
    map.setBaseLayers([
      { id: 'bg', type: 'background' },
      { id: 'labels', type: 'symbol' },
    ]);
    map.addLayer({ id: 'data', type: 'fill' }, 'labels');
    expect(map.layerIds()).toEqual(['bg', 'data', 'labels']);
    let seen: string[] = [];
    map.on('style.load', () => {
      seen = map.layerIds();
    });
    map.resetStyle();
    expect(seen).toEqual(['bg', 'labels']);
    expect(map.styleLoadCount).toBe(1);
  });

  it('replayStyleLoad fires the event without clearing anything', () => {
    const map = createFakeMap();
    const onLoad = vi.fn();
    map.on('style.load', onLoad);
    map.addLayer({ id: 'a', type: 'fill' });
    map.replayStyleLoad();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(map.layerIds()).toEqual(['a']);
    expect(map.styleLoadCount).toBe(1);
  });

  it('setBaseLayers replaces earlier base layers and keeps other layers above them', () => {
    const map = createFakeMap();
    map.setBaseLayers([{ id: 'old', type: 'background' }]);
    map.addLayer({ id: 'data', type: 'fill' });
    map.setBaseLayers([{ id: 'new', type: 'background' }]);
    expect(map.layerIds()).toEqual(['new', 'data']);
  });
});

describe('FakeMap camera recording', () => {
  it('records each call with its duration', () => {
    const map = createFakeMap();
    map.easeTo({ center: [0, 0], duration: 400 });
    map.fitBounds([[0, 0], [1, 1]], { duration: 0, padding: 8 });
    map.flyTo({ center: [1, 1] });
    map.jumpTo({ center: [2, 2] });
    expect(map.cameraCalls.map((c) => [c.method, c.duration])).toEqual([
      ['easeTo', 400],
      ['fitBounds', 0],
      ['flyTo', undefined],
      ['jumpTo', 0],
    ]);
    expect(map.cameraCalls[1]?.options).toEqual({ duration: 0, padding: 8 });
  });
});
