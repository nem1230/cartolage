// Example tests for the Detours demo-data build script. Invented Overpass elements only;
// fetch and the file writer are mocked, so nothing touches the network or the disk.
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

const {
  OVERPASS_URL,
  MAX_PER_CATEGORY,
  buildOverpassQuery,
  mapCategory,
  toPlaceFeature,
  buildPlacesFile,
  main,
} = build;

type Tags = Record<string, string>;
interface Element {
  type: string;
  id: number;
  lat?: unknown;
  lon?: unknown;
  tags?: Tags;
}

const NOW = new Date('2026-12-01T00:00:00Z');

const node = (id: number, tags: Tags, lon: unknown = -112.07, lat: unknown = 33.45): Element => ({
  type: 'node',
  id,
  lat,
  lon,
  tags,
});

const TAGS: Array<[string, string, 'food' | 'attractions']> = [
  ['amenity', 'restaurant', 'food'],
  ['amenity', 'cafe', 'food'],
  ['tourism', 'museum', 'attractions'],
  ['tourism', 'gallery', 'attractions'],
  ['tourism', 'attraction', 'attractions'],
  ['tourism', 'viewpoint', 'attractions'],
  ['leisure', 'park', 'attractions'],
];

function okResponse(elements: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ elements }) };
}

function makeDeps(fetchImpl: unknown) {
  const writes: Array<{ path: string; text: string }> = [];
  const logs: string[] = [];
  return {
    writes,
    logs,
    deps: {
      fetchImpl,
      writeFile: async (path: string, text: string) => {
        writes.push({ path, text });
      },
      now: () => NOW,
      log: (msg: string) => {
        logs.push(msg);
      },
      outPath: '/virtual/places.geojson',
    },
  };
}

describe('buildOverpassQuery', () => {
  it('names all seven tags and the 60 mi radius in meters', () => {
    const query: string = buildOverpassQuery();
    for (const [key, value] of TAGS) {
      expect(query).toContain(`["${key}"="${value}"]`);
    }
    const bbox = 'node(32.58,-113.11,34.32,-111.03)';
    expect(query).toContain(bbox);
    expect(query.split(bbox).length - 1).toBe(7);
  });
});

describe('mapCategory', () => {
  it.each(TAGS)('maps %s=%s to %s', (key, value, category) => {
    expect(mapCategory({ [key]: value })).toBe(category);
  });

  it('returns null for unmapped or missing tags', () => {
    expect(mapCategory({ shop: 'bakery' })).toBeNull();
    expect(mapCategory(undefined)).toBeNull();
  });
});

describe('toPlaceFeature', () => {
  it('builds a demo Place with [lng, lat] coordinates', () => {
    const feature = toPlaceFeature(node(7, { name: 'Test Cafe', amenity: 'cafe' }, -112.1, 33.5), NOW, 0);
    expect(feature.geometry).toEqual({ type: 'Point', coordinates: [-112.1, 33.5] });
    expect(feature.properties).toMatchObject({
      name: 'Test Cafe',
      category: 'food',
      osm_id: 7,
      demo_data: true,
    });
  });

  it('drops elements with no name or a blank name', () => {
    expect(toPlaceFeature(node(1, { amenity: 'cafe' }), NOW, 0)).toBeNull();
    expect(toPlaceFeature(node(2, { name: '   ', amenity: 'cafe' }), NOW, 1)).toBeNull();
  });

  it('drops elements with invalid coordinates', () => {
    const tags = { name: 'X', amenity: 'cafe' };
    expect(toPlaceFeature(node(3, tags, 200, 33), NOW, 0)).toBeNull();
    expect(toPlaceFeature(node(4, tags, -112, 95), NOW, 1)).toBeNull();
    expect(toPlaceFeature(node(5, tags, null, null), NOW, 2)).toBeNull();
    expect(toPlaceFeature(node(6, tags, Number.NaN, 33), NOW, 3)).toBeNull();
  });
});

describe('buildPlacesFile', () => {
  it('caps each category at 100 and numbers ids sequentially from 1', () => {
    const elements: Element[] = [];
    for (let i = 1; i <= 130; i++) elements.push(node(i, { name: `Eatery ${i}`, amenity: 'restaurant' }));
    for (let i = 1001; i <= 1120; i++) elements.push(node(i, { name: `Spot ${i}`, tourism: 'museum' }));
    const { featureCollection, counts } = buildPlacesFile(elements, NOW);
    expect(MAX_PER_CATEGORY).toBe(100);
    expect(counts).toEqual({ food: 100, attractions: 100 });
    expect(featureCollection.features).toHaveLength(200);
    expect(featureCollection.features.map((f: { id: number }) => f.id)).toEqual(
      Array.from({ length: 200 }, (_, i) => i + 1),
    );
    // Element order is kept: the first 100 food elements survive.
    const foodIds = featureCollection.features
      .filter((f: { properties: { category: string } }) => f.properties.category === 'food')
      .map((f: { properties: { osm_id: number } }) => f.properties.osm_id);
    expect(foodIds[0]).toBe(1);
    expect(foodIds[99]).toBe(100);
  });

  it('keeps ids sequential when invalid elements are dropped in between', () => {
    const elements: Element[] = [
      node(1, { name: 'A', amenity: 'cafe' }),
      node(2, { amenity: 'cafe' }),
      node(3, { name: 'C', amenity: 'cafe' }, 500, 33),
      node(4, { name: 'D', leisure: 'park' }),
    ];
    const { featureCollection } = buildPlacesFile(elements, NOW);
    expect(featureCollection.features.map((f: { id: number }) => f.id)).toEqual([1, 2]);
  });
});

describe('main', () => {
  it('sends exactly one request with the Overpass URL, a User-Agent and the query', async () => {
    const fetchImpl = vi.fn(async () => okResponse([node(1, { name: 'A', amenity: 'cafe' })]));
    const { deps } = makeDeps(fetchImpl);
    await main(deps);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe(OVERPASS_URL);
    expect(url).toBe('https://overpass-api.de/api/interpreter');
    expect(init.headers['User-Agent']).toBeTruthy();
    expect(new URLSearchParams(init.body).get('data')).toBe(buildOverpassQuery());
  });

  it('writes one file and prints the per-category counts', async () => {
    const elements: Element[] = [
      node(1, { name: 'A', amenity: 'restaurant' }),
      node(2, { name: 'B', amenity: 'cafe' }),
      node(3, { name: 'C', tourism: 'viewpoint' }),
      node(4, { amenity: 'cafe' }),
    ];
    const { deps, writes, logs } = makeDeps(vi.fn(async () => okResponse(elements)));
    const result = await main(deps);
    expect(result.exitCode).toBe(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.path).toBe('/virtual/places.geojson');
    expect(logs).toContain('food: 2');
    expect(logs).toContain('attractions: 1');
  });

  it('writes no Tripadvisor-shaped field', async () => {
    const { deps, writes } = makeDeps(
      vi.fn(async () => okResponse([node(1, { name: 'A', amenity: 'restaurant' })])),
    );
    await main(deps);
    const text = writes[0]?.text ?? '';
    expect(text.toLowerCase()).not.toContain('tripadvisor');
    for (const key of ['location_id', 'web_url', 'rating_image_url', 'icon_url', 'reviews']) {
      expect(text).not.toContain(`"${key}"`);
    }
    const props = JSON.parse(text).features[0].properties;
    expect(Object.keys(props).sort()).toEqual(
      ['category', 'demo_data', 'name', 'num_reviews', 'osm_id', 'rating', 'review_dates'].sort(),
    );
  });

  it('exits non-zero on a non-OK status, prints it, and writes nothing', async () => {
    const { deps, writes, logs } = makeDeps(
      vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })),
    );
    const result = await main(deps);
    expect(result.exitCode).not.toBe(0);
    expect(logs.join('\n')).toContain('429');
    expect(writes).toHaveLength(0);
  });

  it('exits non-zero on a network error and writes nothing', async () => {
    const { deps, writes, logs } = makeDeps(
      vi.fn(async () => {
        throw new Error('socket hang up');
      }),
    );
    const result = await main(deps);
    expect(result.exitCode).not.toBe(0);
    expect(logs.join('\n')).toContain('socket hang up');
    expect(writes).toHaveLength(0);
  });
});
