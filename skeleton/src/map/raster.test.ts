import { describe, expect, it } from 'vitest';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { createFakeMap } from '../testing/fake-map';
import { defaultOrnaments } from '../ui/ornament/defaults';
import {
  attachMapOrnaments,
  createMapOrnamentRegistrar,
  mapOrnamentItems,
  MAP_ORNAMENT_ROLES,
  ornamentImageId,
  rasterizeOrnament,
  resolveSvgColors,
} from './raster';
import type { MapOrnamentSource, RasterEnvironment } from './raster';

// Feature: ui-polish, task 9.2. **Validates: Requirements 24.6, 24.7, 24.8, 11.4**

const asMap = (m: unknown): MapLibreMap => m as MapLibreMap;
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const SVG =
  '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="8"/>' +
  '<path d="M2 2h4" stroke="var(--cl-ornament-accent, currentColor)"/></svg>';

interface FakeEnv {
  env: RasterEnvironment;
  sources: string[];
  canvases: Array<{ width: number; height: number }>;
}

function fakeEnv(opts: { failLoad?: boolean; noContext?: boolean; failIf?: (src: string) => boolean } = {}): FakeEnv {
  const sources: string[] = [];
  const canvases: Array<{ width: number; height: number }> = [];
  const env: RasterEnvironment = {
    loadImage(src) {
      sources.push(src);
      if (opts.failLoad === true || opts.failIf?.(src) === true) return Promise.reject(new Error('decode failed'));
      return Promise.resolve({} as CanvasImageSource);
    },
    createCanvas(width, height) {
      canvases.push({ width, height });
      return {
        getContext: () =>
          opts.noContext === true
            ? null
            : ({
                drawImage: () => undefined,
                getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(0) }),
              } as unknown as CanvasRenderingContext2D),
      };
    },
  };
  return { env, sources, canvases };
}

const decoded = (src: string): string => decodeURIComponent(src.slice(src.indexOf(',') + 1));

describe('resolveSvgColors', () => {
  it('replaces currentColor and the accent variable (with or without fallback) by real colors', () => {
    const out = resolveSvgColors(
      '<svg fill="currentColor"><path stroke="var(--cl-ornament-accent, currentColor)"/><path fill="var(--cl-ornament-accent)"/></svg>',
      '#111111',
      '#22aa33',
    );
    expect(out).not.toMatch(/currentColor|var\(/i);
    expect(out).toContain('fill="#111111"');
    expect(out).toContain('stroke="#22aa33"');
    expect(out).toContain('fill="#22aa33"');
  });

  it('uses the main color for the accent when none is given', () => {
    expect(resolveSvgColors('<svg stroke="var(--cl-ornament-accent, currentColor)"/>', '#123456')).toContain('#123456');
  });
});

describe('rasterizeOrnament', () => {
  it('draws at size x pixelRatio with colors resolved and the root tag sized', async () => {
    const { env, sources, canvases } = fakeEnv();
    const data = await rasterizeOrnament(SVG, { width: 24, height: 20 }, 2, { color: '#101010', accentColor: '#ff8800', env });
    expect(data.width).toBe(48);
    expect(data.height).toBe(40);
    expect(canvases).toEqual([{ width: 48, height: 40 }]);
    const markup = decoded(sources[0] ?? '');
    expect(markup).not.toMatch(/currentColor|var\(/i);
    expect(markup).toContain('#101010');
    expect(markup).toContain('#ff8800');
    expect(markup).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="48" height="40"/);
  });

  it('rejects instead of throwing for bad input, decode failure, or no 2D context', async () => {
    const good = fakeEnv();
    await expect(rasterizeOrnament('<div/>', { width: 8, height: 8 }, 2, { env: good.env })).rejects.toThrow();
    await expect(rasterizeOrnament('<svg><script>x()</script></svg>', { width: 8, height: 8 }, 2, { env: good.env })).rejects.toThrow();
    await expect(rasterizeOrnament(SVG, { width: 0, height: 8 }, 2, { env: good.env })).rejects.toThrow();
    await expect(rasterizeOrnament(SVG, { width: 8, height: 8 }, 0, { env: good.env })).rejects.toThrow();
    await expect(rasterizeOrnament(SVG, { width: 8, height: 8 }, 2, { color: 'red;}</svg>', env: good.env })).rejects.toThrow();
    await expect(rasterizeOrnament(SVG, { width: 8, height: 8 }, 2, { env: fakeEnv({ failLoad: true }).env })).rejects.toThrow('decode failed');
    await expect(rasterizeOrnament(SVG, { width: 8, height: 8 }, 2, { env: fakeEnv({ noContext: true }).env })).rejects.toThrow();
  });

  it('rejects without a DOM when no environment is given', async () => {
    if (typeof document !== 'undefined') return;
    await expect(rasterizeOrnament(SVG, { width: 8, height: 8 }, 2)).rejects.toThrow();
  });
});

describe('createMapOrnamentRegistrar', () => {
  const items = [
    { id: 'a', svg: SVG, size: { width: 24, height: 24 } },
    { id: 'b', svg: SVG, size: { width: 16, height: 16 } },
  ];

  it('registers each image at pixelRatio 2 and skips ids the map already has', async () => {
    const map = createFakeMap();
    map.addImage('a', 'existing');
    const registrar = createMapOrnamentRegistrar();
    await registrar.ensure(asMap(map), items, { env: fakeEnv().env });
    expect(map.imageIds()).toEqual(['a', 'b']);
    expect(map.getImageSpec('a')?.data).toBe('existing');
    expect(map.getImageSpec('b')?.options).toEqual({ pixelRatio: 2 });
    // A second call does not throw a duplicate-image error.
    await registrar.ensure(asMap(map), items, { env: fakeEnv().env });
    expect(map.imageIds()).toEqual(['a', 'b']);
  });

  it('release removes only the images it added and tolerates ids that are already gone', async () => {
    const map = createFakeMap();
    map.addImage('a', 'existing');
    const registrar = createMapOrnamentRegistrar();
    await registrar.ensure(asMap(map), items, { env: fakeEnv().env });
    map.removeImage('b');
    registrar.release(asMap(map));
    expect(map.imageIds()).toEqual(['a']);
    expect(() => registrar.release(asMap(map))).not.toThrow();
  });

  it('drops work that finishes after release', async () => {
    const map = createFakeMap();
    const registrar = createMapOrnamentRegistrar();
    const pending = registrar.ensure(asMap(map), items, { env: fakeEnv().env });
    registrar.release(asMap(map));
    await pending;
    expect(map.imageIds()).toEqual([]);
  });

  it('registers the items that work and rejects when one fails', async () => {
    const map = createFakeMap();
    const registrar = createMapOrnamentRegistrar();
    const env = fakeEnv({ failIf: (src) => src.includes('width%3D%2232%22') }).env;
    await expect(registrar.ensure(asMap(map), items, { env })).rejects.toThrow('decode failed');
    expect(map.imageIds()).toEqual(['a']);
  });
});

describe('mapOrnamentItems', () => {
  it('returns one id per map role and theme, with the asset size or 24x24', () => {
    for (const theme of ['light', 'night'] as const) {
      const items = mapOrnamentItems(theme);
      expect(items.map((i) => i.id)).toEqual(MAP_ORNAMENT_ROLES.map((r) => ornamentImageId(theme, r)));
      items.forEach((item, i) => {
        const role = MAP_ORNAMENT_ROLES[i] as (typeof MAP_ORNAMENT_ROLES)[number];
        expect(item.svg).toBe(defaultOrnaments[theme][role].svg);
        expect(item.size).toEqual(defaultOrnaments[theme][role].mapSize ?? { width: 24, height: 24 });
      });
    }
  });

  it('uses an app override for its role and theme', () => {
    const svg = '<svg viewBox="0 0 24 24"><path d="M0 0h24"/></svg>';
    const items = mapOrnamentItems('night', { night: { clusterMarker: { svg, mapSize: { width: 30, height: 30 } } } });
    const cluster = items.find((i) => i.id === ornamentImageId('night', 'clusterMarker'));
    expect(cluster).toEqual({ id: ornamentImageId('night', 'clusterMarker'), svg, size: { width: 30, height: 30 } });
  });
});

describe('attachMapOrnaments', () => {
  function setup(env: RasterEnvironment) {
    const map = createFakeMap();
    const source: MapOrnamentSource = { theme: 'light', color: '#222222', accentColor: '#118844', env };
    const detach = attachMapOrnaments(asMap(map), () => source);
    return { map, source, detach };
  }
  const idsFor = (theme: 'light' | 'night'): string[] => MAP_ORNAMENT_ROLES.map((r) => ornamentImageId(theme, r));

  it('registers the active theme images on style.load', async () => {
    const { map } = setup(fakeEnv().env);
    map.resetStyle();
    await flush();
    expect(map.imageIds().sort()).toEqual(idsFor('light').sort());
  });

  it('after a theme switch only the new theme ids remain, and a duplicate style.load adds no duplicates', async () => {
    const { map, source } = setup(fakeEnv().env);
    map.resetStyle();
    await flush();
    // resetStyle clears images, like setStyle; the old ids are released and the new ones registered.
    source.theme = 'night';
    map.resetStyle();
    map.replayStyleLoad();
    await flush();
    expect(map.imageIds().sort()).toEqual(idsFor('night').sort());
    expect(map.errors).toEqual([]);
  });

  it('removes light images when the theme switches without the style clearing them', async () => {
    const { map, source } = setup(fakeEnv().env);
    map.resetStyle();
    await flush();
    source.theme = 'night';
    map.replayStyleLoad();
    await flush();
    expect(map.imageIds().sort()).toEqual(idsFor('night').sort());
  });

  it('on raster failure registers nothing, throws nothing, and leaves no unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      const { map } = setup(fakeEnv({ failLoad: true }).env);
      expect(() => map.resetStyle()).not.toThrow();
      await flush();
      expect(map.imageIds()).toEqual([]);
      expect(map.errors).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    expect(unhandled).toEqual([]);
  });

  it('falls back silently when the environment has no canvas or image support', async () => {
    const { map } = setup(fakeEnv({ noContext: true }).env);
    expect(() => map.resetStyle()).not.toThrow();
    await flush();
    expect(map.imageIds()).toEqual([]);
  });

  it('keeps going when the source callback or the map throws', () => {
    const map = createFakeMap();
    attachMapOrnaments(asMap(map), () => {
      throw new Error('boom');
    });
    expect(() => map.resetStyle()).not.toThrow();
  });

  it('detach stops listening and removes the images', async () => {
    const { map, detach } = setup(fakeEnv().env);
    map.resetStyle();
    await flush();
    detach();
    expect(map.imageIds()).toEqual([]);
    expect(map.listenerCount('style.load')).toBe(0);
  });
});
