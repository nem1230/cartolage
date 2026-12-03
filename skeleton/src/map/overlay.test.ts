import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { createMapOverlayMounter, resolveMapOverlay, sanitizeMapOverlay } from './overlay';
import type { MapOverlaySpec } from './overlay';
import type { RasterEnvironment } from './raster';

// Feature: ui-polish, task 8.1. **Validates: Requirements 18.7, 18.8, 22.4, 22.5**

const SVG = '<svg viewBox="0 0 24 24"><path d="M2 2h4" stroke="currentColor"/></svg>';

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function fakeEnv(fail = false): RasterEnvironment {
  return {
    loadImage: () => (fail ? Promise.reject(new Error('decode failed')) : Promise.resolve({} as CanvasImageSource)),
    createCanvas: (width, height) => ({
      getContext: () =>
        ({
          drawImage: () => undefined,
          getImageData: () => ({ width, height, data: new Uint8ClampedArray(0) }),
        }) as unknown as CanvasRenderingContext2D,
    }),
  };
}

/** A fake map with a basemap (one label layer), a data layer, and sources that support `setData`. */
function setup() {
  const map = createFakeMap();
  map.setBaseLayers([
    { id: 'bg', type: 'background' },
    { id: 'roads', type: 'line' },
    { id: 'labels', type: 'symbol' },
  ]);
  const setData = vi.fn();
  const addSource = map.addSource.bind(map);
  map.addSource = (id, spec) => {
    addSource(id, {
      ...spec,
      setData: (data: unknown) => {
        setData(id, data);
        const current = map.getSource(id);
        if (current !== undefined) current.data = data;
      },
    });
    return map;
  };
  return { map, setData };
}

const fc = (n: number): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: n }, (_, i) => ({
    type: 'Feature',
    properties: { i },
    geometry: { type: 'Point', coordinates: [i, i] },
  })),
});

const layer = (id: string, source: string): LayerSpecification =>
  ({ id, type: 'circle', source }) as LayerSpecification;

function spec(over: Partial<MapOverlaySpec> = {}): MapOverlaySpec {
  return { sources: { 'ov-src': fc(1) }, layers: [layer('ov-a', 'ov-src'), layer('ov-b', 'ov-src')], ...over };
}

describe('createMapOverlayMounter', () => {
  it('mounts sources and layers on top of the stack, above the basemap labels and data layers', () => {
    const { map } = setup();
    map.addLayer({ id: 'data-1', type: 'fill' }, 'labels');
    expect(createMapOverlayMounter().mount(asMap(map), spec())).toBe(true);
    expect(map.layerIds()).toEqual(['bg', 'roads', 'data-1', 'labels', 'ov-a', 'ov-b']);
    expect(map.getSource('ov-src')).toBeDefined();
  });

  it('puts the layers on top when the style has no label layer', () => {
    const map = createFakeMap();
    map.setBaseLayers([{ id: 'bg', type: 'background' }]);
    createMapOverlayMounter().mount(asMap(map), spec());
    expect(map.layerIds()).toEqual(['bg', 'ov-a', 'ov-b']);
  });

  it('keeps the selection outline above the overlay', () => {
    const { map } = setup();
    map.addLayer({ id: 'cl-selected-line:s', type: 'line' }, 'labels');
    createMapOverlayMounter().mount(asMap(map), spec());
    expect(map.layerIds()).toEqual(['bg', 'roads', 'labels', 'ov-a', 'ov-b', 'cl-selected-line:s']);
  });

  it('is idempotent: mounting the same spec twice adds nothing', () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    const s = spec();
    mounter.mount(asMap(map), s);
    mounter.mount(asMap(map), s);
    expect(map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual(['ov-a', 'ov-b']);
  });

  it('re-mounts once per style.load without duplicating layers', () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    const s = spec();
    mounter.mount(asMap(map), s);
    map.resetStyle();
    expect(map.layerIds()).not.toContain('ov-a');
    mounter.mount(asMap(map), s);
    map.replayStyleLoad();
    mounter.mount(asMap(map), s);
    expect(map.layerIds()).toEqual(['bg', 'roads', 'labels', 'ov-a', 'ov-b']);
    expect(map.getSource('ov-src')).toBeDefined();
  });

  it('updates source data with setData and leaves the layers alone', () => {
    const { map, setData } = setup();
    const mounter = createMapOverlayMounter();
    mounter.mount(asMap(map), spec());
    const next = fc(3);
    mounter.mount(asMap(map), spec({ sources: { 'ov-src': next } }));
    expect(setData).toHaveBeenCalledTimes(1);
    expect(setData).toHaveBeenCalledWith('ov-src', next);
    expect(map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual(['ov-a', 'ov-b']);
  });

  it('removes layers, sources and images that a changed spec no longer has', async () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    const env = fakeEnv();
    const size = { width: 8, height: 8 };
    mounter.mount(
      asMap(map),
      spec({
        sources: { 'ov-src': fc(1), 'ov-old': fc(1) },
        layers: [layer('ov-a', 'ov-src'), layer('ov-gone', 'ov-old')],
        images: [{ id: 'ov-img', svg: SVG, size }],
      }),
      { env },
    );
    await flush();
    expect(map.hasImage('ov-img')).toBe(true);

    mounter.mount(asMap(map), spec({ sources: { 'ov-src': fc(1) }, layers: [layer('ov-a', 'ov-src')] }), { env });
    expect(map.layerIds()).toEqual(['bg', 'roads', 'labels', 'ov-a']);
    expect(map.getSource('ov-old')).toBeUndefined();
    expect(map.hasImage('ov-img')).toBe(false);
  });

  it('keeps layer order when a layer is added in the middle', () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    mounter.mount(asMap(map), spec());
    mounter.mount(
      asMap(map),
      spec({ layers: [layer('ov-a', 'ov-src'), layer('ov-mid', 'ov-src'), layer('ov-b', 'ov-src')] }),
    );
    expect(map.layerIds()).toEqual(['bg', 'roads', 'labels', 'ov-a', 'ov-mid', 'ov-b']);
  });

  it('registers images once and again after a style swap, without duplicate-image errors', async () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    const env = fakeEnv();
    const s = spec({ images: [{ id: 'ov-img', svg: SVG, size: { width: 8, height: 8 } }] });
    mounter.mount(asMap(map), s, { env });
    mounter.mount(asMap(map), s, { env });
    await flush();
    expect(map.imageIds()).toEqual(['ov-img']);
    expect(map.getImageSpec('ov-img')?.options).toEqual({ pixelRatio: 2 });

    map.resetStyle();
    expect(map.imageIds()).toEqual([]);
    mounter.mount(asMap(map), s, { env });
    await flush();
    expect(map.imageIds()).toEqual(['ov-img']);
  });

  it('still mounts layers when an image fails, with no throw and no unhandled rejection', async () => {
    const { map } = setup();
    const onUnhandled = vi.fn();
    process.on('unhandledRejection', onUnhandled);
    try {
      const s = spec({ images: [{ id: 'ov-img', svg: SVG, size: { width: 8, height: 8 } }] });
      expect(() => createMapOverlayMounter().mount(asMap(map), s, { env: fakeEnv(true) })).not.toThrow();
      await flush();
      expect(map.layerIds()).toContain('ov-a');
      expect(map.imageIds()).toEqual([]);
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('does not touch a source or layer it did not add', () => {
    const { map } = setup();
    map.addSource('ov-src', { type: 'geojson', data: 'foreign' });
    map.addLayer({ id: 'ov-a', type: 'fill' }, 'labels');
    createMapOverlayMounter().mount(asMap(map), spec());
    expect(map.getSource('ov-src')?.data).toBe('foreign');
    expect(map.getLayer('ov-a')?.type).toBe('fill');
  });

  it('returns false while the style is not ready and succeeds on retry', () => {
    const { map } = setup();
    map.strictStyleLoading = true;
    map.setStyleLoaded(false);
    const mounter = createMapOverlayMounter();
    expect(mounter.mount(asMap(map), spec())).toBe(false);
    map.setStyleLoaded(true);
    expect(mounter.mount(asMap(map), spec())).toBe(true);
    expect(map.layerIds()).toContain('ov-b');
  });

  it('never throws on a bad spec', () => {
    const { map } = setup();
    const mounter = createMapOverlayMounter();
    const bad: unknown[] = [
      null,
      undefined,
      42,
      { sources: 'x', layers: 'y' },
      { sources: { a: { type: 'nope' } }, layers: [null, { id: 1 }, { id: 'ok', type: 'circle', source: 'missing' }] },
      { sources: {}, layers: [], images: [{ id: 'i', svg: '<b/>', size: { width: -1, height: 0 } }] },
    ];
    for (const s of bad) expect(() => mounter.mount(asMap(map), s as MapOverlaySpec)).not.toThrow();
    const cyclic: Record<string, unknown> = { id: 'cyc', type: 'circle', source: 'ov-src' };
    cyclic['self'] = cyclic;
    expect(() => mounter.mount(asMap(map), spec({ layers: [cyclic as unknown as LayerSpecification] }))).not.toThrow();
  });

  it('clear removes everything it added and nothing else', async () => {
    const { map } = setup();
    map.addLayer({ id: 'data-1', type: 'fill' }, 'labels');
    const mounter = createMapOverlayMounter();
    const env = fakeEnv();
    mounter.mount(asMap(map), spec({ images: [{ id: 'ov-img', svg: SVG, size: { width: 8, height: 8 } }] }), { env });
    await flush();
    mounter.clear(asMap(map));
    expect(map.layerIds()).toEqual(['bg', 'roads', 'data-1', 'labels']);
    expect(map.getSource('ov-src')).toBeUndefined();
    expect(map.imageIds()).toEqual([]);
  });
});

describe('sanitizeMapOverlay / resolveMapOverlay', () => {
  it('drops malformed entries and duplicate ids, keeps good ones', () => {
    const clean = sanitizeMapOverlay({
      sources: { good: fc(0), bad: { type: 'FeatureCollection' } },
      layers: [layer('a', 'good'), layer('a', 'good'), { id: 'b' }],
      images: [{ id: 'i', svg: SVG, size: { width: 4, height: 4 } }, { id: 'j', svg: SVG }],
    });
    expect(Object.keys(clean.sources)).toEqual(['good']);
    expect(clean.layers.map((l) => l.id)).toEqual(['a']);
    expect(clean.images?.map((i) => i.id)).toEqual(['i']);
  });

  it('gives an empty spec when the callback is missing or throws, and passes the context through', () => {
    const items: never[] = [];
    expect(resolveMapOverlay(undefined, { theme: 'light', items }).layers).toEqual([]);
    expect(
      resolveMapOverlay(() => {
        throw new Error('boom');
      }, { theme: 'night', items }).layers,
    ).toEqual([]);
    const builder = vi.fn(() => spec());
    expect(resolveMapOverlay(builder, { theme: 'night', items }).layers).toHaveLength(2);
    expect(builder).toHaveBeenCalledWith({ theme: 'night', items });
  });
});
