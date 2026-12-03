import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import type { RasterEnvironment } from '../map/raster';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { lightTokens, nightMapTokens } from '../ui/tokens';
import type { DesignTokens } from '../ui/tokens';
import { iconImageId, iconLayerId } from './points';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

// Regression: after a Theme switch MapLibre applies the new basemap in place, so images added with
// `addImage` stay on the map. The new registry used to skip them (same id), so the new Theme's
// icons never showed. An image drawn from a different source or colors must be replaced.

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const DATA: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [0, 1].map((i) => ({
    type: 'Feature' as const,
    id: i + 1,
    properties: { kind: String(i) },
    geometry: { type: 'Point' as const, coordinates: [-112 + i * 0.01, 33.4] },
  })),
};

const iconSvg = (shape: string): string =>
  `<svg viewBox="0 0 24 24"><path d="${shape}" fill="none" stroke="currentColor"/></svg>`;

function defWith(shapes: { '0': string; '1': string }): LayerDef {
  return {
    id: 'pts',
    source: 'src',
    type: 'points',
    legend: { title: 'Points' },
    icon: { property: 'kind', images: { '0': { svg: iconSvg(shapes['0']) }, '1': { svg: iconSvg(shapes['1']) } } },
  };
}

function newMap(): FakeMap {
  const map = createFakeMap();
  map.setBaseLayers([
    { id: 'bg', type: 'background' },
    { id: 'place-labels', type: 'symbol' },
  ]);
  return map;
}

function rasterEnv(): { env: RasterEnvironment; drawn: string[] } {
  const drawn: string[] = [];
  const env: RasterEnvironment = {
    loadImage(src) {
      drawn.push(decodeURIComponent(src.slice(src.indexOf(',') + 1)));
      return Promise.resolve({} as CanvasImageSource);
    },
    createCanvas() {
      return {
        getContext: () =>
          ({
            drawImage: () => undefined,
            getImageData: (_x: number, _y: number, w: number, h: number) => ({
              width: w,
              height: h,
              data: new Uint8ClampedArray(0),
            }),
          }) as unknown as CanvasRenderingContext2D,
      };
    },
  };
  return { env, drawn };
}

function track(map: FakeMap): { added: string[]; removed: string[] } {
  const added: string[] = [];
  const removed: string[] = [];
  const add = map.addImage.bind(map);
  const remove = map.removeImage.bind(map);
  map.addImage = (id, data, options) => {
    added.push(id);
    return add(id, data, options);
  };
  map.removeImage = (id) => {
    removed.push(id);
    return remove(id);
  };
  return { added, removed };
}

async function mountWith(map: FakeMap, tokens: DesignTokens, def: LayerDef, env: RasterEnvironment): Promise<void> {
  const registry = createLayerRegistry(tokens, { rasterEnvironment: env });
  registry.register(def);
  registry.mount(asMap(map), 'src', DATA);
  await settle();
}

const IDS = [iconImageId('pts', '0'), iconImageId('pts', '1')];

describe('icons after a Theme switch that keeps the map images', () => {
  it('replaces the images under the same ids, drawn with the new Theme colors', async () => {
    const map = newMap();
    const calls = track(map);
    const { env, drawn } = rasterEnv();
    const def = defWith({ '0': 'M2 2h20', '1': 'M2 22h20' });

    await mountWith(map, lightTokens, def, env);
    expect(calls.added).toEqual(IDS);
    expect(drawn.every((m) => m.includes(lightTokens.color.text))).toBe(true);

    // Theme switch: a new registry for the same map, with the old images still on it.
    drawn.length = 0;
    await mountWith(map, nightMapTokens, def, env);
    expect(calls.removed.sort()).toEqual([...IDS].sort());
    expect(calls.added.slice(2).sort()).toEqual([...IDS].sort());
    expect(drawn).toHaveLength(2);
    expect(drawn.every((m) => m.includes(nightMapTokens.color.text))).toBe(true);
    expect(map.imageIds().sort()).toEqual([...IDS].sort());
    expect(map.getLayer(iconLayerId('pts'))?.type).toBe('symbol');
  });

  it('shows the new icons once the layers are rebuilt after the style change', async () => {
    const map = newMap();
    const calls = track(map);
    const { env } = rasterEnv();
    const def = defWith({ '0': 'M2 2h20', '1': 'M2 22h20' });
    await mountWith(map, lightTokens, def, env);
    await mountWith(map, nightMapTokens, def, env);
    const addedBefore = calls.added.length;

    // The in-place style change drops the data layers and the source but keeps the images.
    for (const id of [iconLayerId('pts'), 'pts']) map.removeLayer(id);
    map.removeSource('src');
    await mountWith(map, nightMapTokens, def, env);

    expect(calls.added).toHaveLength(addedBefore); // nothing drawn again
    expect(map.getLayer(iconLayerId('pts'))?.type).toBe('symbol');
    expect(map.imageIds().sort()).toEqual([...IDS].sort());
  });

  it('replaces an image when the icon source changes, even with the same colors', async () => {
    const map = newMap();
    const calls = track(map);
    const { env, drawn } = rasterEnv();
    await mountWith(map, lightTokens, defWith({ '0': 'M2 2h20', '1': 'M2 22h20' }), env);
    drawn.length = 0;
    await mountWith(map, lightTokens, defWith({ '0': 'M3 3h18', '1': 'M2 22h20' }), env);
    expect(calls.removed).toEqual([IDS[0]]);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toContain('M3 3h18');
  });

  it('leaves unchanged images alone when a registry is rebuilt with the same icons and colors', async () => {
    const map = newMap();
    const calls = track(map);
    const { env, drawn } = rasterEnv();
    const def = defWith({ '0': 'M2 2h20', '1': 'M2 22h20' });
    await mountWith(map, lightTokens, def, env);
    drawn.length = 0;
    const addedBefore = calls.added.length;
    await mountWith(map, lightTokens, def, env);
    expect(calls.removed).toEqual([]);
    expect(calls.added).toHaveLength(addedBefore);
    expect(drawn).toEqual([]);
  });

  it('does not replace an image that someone else put on the map', async () => {
    const map = newMap();
    const calls = track(map);
    map.addImage(IDS[0] as string, {});
    const { env } = rasterEnv();
    await mountWith(map, nightMapTokens, defWith({ '0': 'M2 2h20', '1': 'M2 22h20' }), env);
    expect(calls.removed).toEqual([]);
  });
});
