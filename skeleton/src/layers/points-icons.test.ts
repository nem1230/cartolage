import type { Map as MapLibreMap } from 'maplibre-gl';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defineApp } from '../config/define-app';
import { ConfigError } from '../config/types';
import type { AppConfig } from '../config/types';
import type { RasterEnvironment } from '../map/raster';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { lightTokens, nightMapTokens } from '../ui/tokens';
import { iconImageId, iconLayerId, labelLayerId } from './points';
import { createLayerRegistry } from './registry';
import type { LayerDef } from './types';

// Feature: ui-polish, task 7.3. **Validates: Requirements 11.2, 11.3, 11.5, 11.10**

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const svg = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="8"/></svg>';

const points = (kinds: readonly (string | undefined)[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: kinds.map((kind, i) => ({
    type: 'Feature' as const,
    id: i + 1,
    properties: kind === undefined ? { name: `P${i + 1}` } : { kind, name: `P${i + 1}` },
    geometry: { type: 'Point' as const, coordinates: [-112 + i * 0.01, 33.4] },
  })),
});

const def: LayerDef = {
  id: 'pts',
  source: 'src',
  type: 'points',
  legend: { title: 'Points' },
  icon: { property: 'kind', images: { a: { svg }, b: { svg } } },
};
const IMAGE_IDS = [iconImageId('pts', 'a'), iconImageId('pts', 'b')];

function newMap(): FakeMap {
  const map = createFakeMap();
  map.setBaseLayers([
    { id: 'bg', type: 'background' },
    { id: 'place-labels', type: 'symbol' },
  ]);
  return map;
}

interface TestEnv {
  env: RasterEnvironment;
  /** Decoded SVG markup of every image that was drawn, in order. */
  drawn: string[];
}

function rasterEnv(failLoad = false): TestEnv {
  const drawn: string[] = [];
  const env: RasterEnvironment = {
    loadImage(src) {
      if (failLoad) return Promise.reject(new Error('decode failed'));
      drawn.push(decodeURIComponent(src.slice(src.indexOf(',') + 1)));
      return Promise.resolve({} as CanvasImageSource);
    },
    createCanvas() {
      return {
        getContext: () =>
          ({
            drawImage: () => undefined,
            getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(0) }),
          }) as unknown as CanvasRenderingContext2D,
      };
    },
  };
  return { env, drawn };
}

/** Makes `addImage` throw for the ids `shouldFail` accepts, and counts every call. */
function instrumentAddImage(map: FakeMap, shouldFail: (id: string) => boolean = () => false): string[] {
  const calls: string[] = [];
  const original = map.addImage.bind(map);
  map.addImage = (id, data, options) => {
    calls.push(id);
    if (shouldFail(id)) throw new Error(`addImage failed for ${id}`);
    return original(id, data, options);
  };
  return calls;
}

/** Just enough of the MapLibre expression language for the expressions the registry writes. */
function evaluate(expr: unknown, properties: Record<string, unknown>): unknown {
  if (!Array.isArray(expr)) return expr;
  const [op, ...args] = expr as [string, ...unknown[]];
  switch (op) {
    case 'get':
      return properties[args[0] as string] ?? null;
    case 'coalesce':
      for (const arg of args) {
        const value = evaluate(arg, properties);
        if (value !== null && value !== undefined) return value;
      }
      return null;
    case 'to-string': {
      const value = evaluate(args[0], properties);
      return value === null || value === undefined ? '' : String(value);
    }
    case 'match': {
      const input = evaluate(args[0], properties);
      const rest = args.slice(1);
      for (let i = 0; i + 1 < rest.length; i += 2) {
        const label = rest[i];
        if (Array.isArray(label) ? label.includes(input) : label === input) return evaluate(rest[i + 1], properties);
      }
      return evaluate(rest[rest.length - 1], properties);
    }
    default:
      throw new Error(`Unsupported expression operator "${op}"`);
  }
}

describe('icon fallback', () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason);
  };
  beforeEach(() => {
    unhandled.length = 0;
    process.on('unhandledRejection', onUnhandled);
  });
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
  });

  it('registers each mapped image once and draws mapped values with their icon', async () => {
    const map = newMap();
    const addCalls = instrumentAddImage(map);
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    registry.mount(asMap(map), 'src', points(['a', 'b']));
    await settle();

    expect(addCalls.sort()).toEqual([...IMAGE_IDS].sort());
    expect(map.getLayer(iconLayerId('pts'))?.type).toBe('symbol');
    const iconImage = map.getLayer(iconLayerId('pts'))?.layout?.['icon-image'];
    expect(evaluate(iconImage, { kind: 'a' })).toBe(iconImageId('pts', 'a'));
    expect(evaluate(iconImage, { kind: 'b' })).toBe(iconImageId('pts', 'b'));
  });

  it('keeps the circle for a feature whose value has no mapping or no value at all', async () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    registry.mount(asMap(map), 'src', points(['a', 'zzz', undefined]));
    await settle();

    const iconImage = map.getLayer(iconLayerId('pts'))?.layout?.['icon-image'];
    expect(evaluate(iconImage, { kind: 'zzz' })).toBe('');
    expect(evaluate(iconImage, {})).toBe('');
    const opacity = map.getLayer('pts')?.paint?.['circle-opacity'];
    expect(evaluate(opacity, { kind: 'a' })).toBe(0);
    expect(evaluate(opacity, { kind: 'zzz' })).toBe(1);
    expect(evaluate(opacity, {})).toBe(1);
    expect(map.errors).toEqual([]);
  });

  it('keeps the plain circle layer, with no error and no unhandled rejection, when every addImage fails', async () => {
    const map = newMap();
    instrumentAddImage(map, () => true);
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    expect(() => registry.mount(asMap(map), 'src', points(['a', 'b']))).not.toThrow();
    await settle();
    await settle();

    expect(map.getLayer(iconLayerId('pts'))).toBeUndefined();
    expect(map.getLayer('pts')?.type).toBe('circle');
    expect(map.getLayer('pts')?.paint?.['circle-opacity']).toBeUndefined();
    expect(map.getLayer('pts')?.paint?.['circle-stroke-opacity']).toBeUndefined();
    expect(map.imageIds()).toEqual([]);
    expect(map.errors).toEqual([]);
    expect(unhandled).toEqual([]);
  });

  it('keeps the plain circle layer when rasterization fails', async () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv(true).env });
    registry.register(def);
    expect(() => registry.mount(asMap(map), 'src', points(['a', 'b']))).not.toThrow();
    await settle();
    await settle();

    expect(map.getLayer(iconLayerId('pts'))).toBeUndefined();
    expect(map.getLayer('pts')?.paint?.['circle-opacity']).toBeUndefined();
    expect(map.errors).toEqual([]);
    expect(unhandled).toEqual([]);
  });

  it('draws icons for the images that registered and keeps circles for the one that failed', async () => {
    const map = newMap();
    instrumentAddImage(map, (id) => id === iconImageId('pts', 'a'));
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    registry.mount(asMap(map), 'src', points(['a', 'b']));
    await settle();

    const iconImage = map.getLayer(iconLayerId('pts'))?.layout?.['icon-image'];
    expect(evaluate(iconImage, { kind: 'a' })).toBe('');
    expect(evaluate(iconImage, { kind: 'b' })).toBe(iconImageId('pts', 'b'));
    const opacity = map.getLayer('pts')?.paint?.['circle-opacity'];
    expect(evaluate(opacity, { kind: 'a' })).toBe(1);
    expect(evaluate(opacity, { kind: 'b' })).toBe(0);
    expect(unhandled).toEqual([]);
  });
});

describe('re-registration after a style reload', () => {
  /** Layer ids and icon expression, to compare the map before and after a reload. */
  const snapshot = (map: FakeMap): unknown => ({
    layers: map.layerIds(),
    icon: map.getLayer(iconLayerId('pts'))?.layout?.['icon-image'],
    opacity: map.getLayer('pts')?.paint?.['circle-opacity'],
  });

  it('re-registers the icons once after the style is replaced and draws the same icons', async () => {
    const map = newMap();
    const addCalls = instrumentAddImage(map);
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    const data = points(['a', 'b']);
    registry.mount(asMap(map), 'src', data);
    await settle();
    const before = snapshot(map);
    expect(map.imageIds().sort()).toEqual([...IMAGE_IDS].sort());

    map.resetStyle(); // clears layers, sources and images, then fires style.load
    expect(map.imageIds()).toEqual([]);
    registry.mount(asMap(map), 'src', data);
    await settle();

    expect(snapshot(map)).toEqual(before);
    expect(map.imageIds().sort()).toEqual([...IMAGE_IDS].sort());
    expect(addCalls).toHaveLength(IMAGE_IDS.length * 2);
    expect(map.errors).toEqual([]);
  });

  it('skips images the style already has, so a repeated style.load does not raise a duplicate-image error', async () => {
    const map = newMap();
    const addCalls = instrumentAddImage(map);
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    const data = points(['a', 'b']);
    registry.mount(asMap(map), 'src', data);
    await settle();
    const before = snapshot(map);

    map.replayStyleLoad(); // nothing cleared; the images are still there
    expect(() => registry.mount(asMap(map), 'src', data)).not.toThrow();
    await settle();

    expect(addCalls).toHaveLength(IMAGE_IDS.length);
    expect(snapshot(map)).toEqual(before);
    expect(map.errors).toEqual([]);
  });

  // A different Theme (other colors) replaces the images instead; see points-icons-theme.test.ts.
  it('skips images that are present, with the same colors, when the layer is mounted by a new registry', async () => {
    const map = newMap();
    const first = rasterEnv();
    const addCalls = instrumentAddImage(map);
    const one = createLayerRegistry(lightTokens, { rasterEnvironment: first.env });
    one.register(def);
    one.mount(asMap(map), 'src', points(['a', 'b']));
    await settle();

    map.removeLayer(iconLayerId('pts'));
    map.removeLayer('pts');
    map.removeSource('src');
    const second = rasterEnv();
    const two = createLayerRegistry(lightTokens, { rasterEnvironment: second.env });
    two.register(def);
    expect(() => two.mount(asMap(map), 'src', points(['a', 'b']))).not.toThrow();
    await settle();

    expect(addCalls).toHaveLength(IMAGE_IDS.length);
    expect(second.drawn).toEqual([]);
    expect(map.getLayer(iconLayerId('pts'))?.type).toBe('symbol');
    expect(map.errors).toEqual([]);
  });

  it('after a Theme switch draws the same icons, in the new Theme colors, with no stale image ids', async () => {
    const map = newMap();
    const light = rasterEnv();
    const lightRegistry = createLayerRegistry(lightTokens, { rasterEnvironment: light.env });
    lightRegistry.register(def);
    const data = points(['a', 'b']);
    lightRegistry.mount(asMap(map), 'src', data);
    await settle();
    const before = snapshot(map);
    expect(light.drawn.every((markup) => markup.includes(lightTokens.color.text))).toBe(true);

    // The Shell builds a new registry from the new tokens and the engine drops the old style.
    map.resetStyle();
    const night = rasterEnv();
    const nightRegistry = createLayerRegistry(nightMapTokens, { rasterEnvironment: night.env });
    nightRegistry.register(def);
    nightRegistry.mount(asMap(map), 'src', data);
    await settle();

    expect(snapshot(map)).toEqual(before);
    expect(map.imageIds().sort()).toEqual([...IMAGE_IDS].sort());
    expect(night.drawn).toHaveLength(IMAGE_IDS.length);
    expect(night.drawn.every((markup) => markup.includes(nightMapTokens.color.text))).toBe(true);
    expect(night.drawn.some((markup) => markup.includes(lightTokens.color.text))).toBe(false);
    // Every icon image the icon layer references exists on the new style.
    const iconImage = map.getLayer(iconLayerId('pts'))?.layout?.['icon-image'];
    for (const kind of ['a', 'b']) expect(map.hasImage(evaluate(iconImage, { kind }) as string)).toBe(true);
    expect(map.errors).toEqual([]);
  });

  it('keeps the circle layer working when the reload happens before the images finish rendering', async () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens, { rasterEnvironment: rasterEnv().env });
    registry.register(def);
    const data = points(['a', 'b']);
    registry.mount(asMap(map), 'src', data);
    map.resetStyle(); // the style is replaced while the images are still rendering
    await settle();
    expect(() => registry.mount(asMap(map), 'src', data)).not.toThrow();
    await settle();
    expect(map.getLayer('pts')?.type).toBe('circle');
    expect(map.errors).toEqual([]);
  });
});

describe('label for missing values', () => {
  it('draws no text for a feature whose label property is missing, null, or empty', () => {
    const map = newMap();
    const registry = createLayerRegistry(lightTokens);
    registry.register({ id: 'pts', source: 'src', type: 'points', legend: { title: 'Points' }, label: { property: 'name' } });
    expect(() => registry.mount(asMap(map), 'src', points(['a']))).not.toThrow();

    const textField = map.getLayer(labelLayerId('pts'))?.layout?.['text-field'];
    expect(evaluate(textField, { name: 'Alpha' })).toBe('Alpha');
    expect(evaluate(textField, {})).toBe('');
    expect(evaluate(textField, { name: null })).toBe('');
    expect(evaluate(textField, { name: '' })).toBe('');
    expect(map.errors).toEqual([]);
  });
});

describe('cluster setting validation in the app config', () => {
  interface Thing {
    id: string;
  }
  const config = (cluster: { maxZoom: number; radiusPx: number }): AppConfig<Thing> => ({
    id: 'sample',
    title: 'Sample',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [{ id: 'things', label: 'Things', attribution: 'Invented', fixture: async () => ({ type: 'FeatureCollection', features: [] }) }],
    layers: [{ id: 'dots', source: 'things', type: 'points', legend: { title: 'Dots' }, cluster }],
    scoring: {
      id: 'model',
      factors: [{ id: 'f', label: 'F', value: () => 1, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 1 }],
    },
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.['id']) }),
    collection: { bucketLabels: ['One'] },
    demoBannerText: 'Demo data in use.',
  });

  it('accepts the range limits', () => {
    expect(() => defineApp(config({ maxZoom: 0, radiusPx: 1 }))).not.toThrow();
    expect(() => defineApp(config({ maxZoom: 24, radiusPx: 200 }))).not.toThrow();
  });

  it('rejects an out-of-range setting, naming the layer and the setting', () => {
    let error: unknown;
    try {
      defineApp(config({ maxZoom: 30, radiusPx: 500 }));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const issues = (error as ConfigError).issues;
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatch(/"dots".*cluster\.maxZoom/);
    expect(issues[1]).toMatch(/"dots".*cluster\.radiusPx/);
  });
});
