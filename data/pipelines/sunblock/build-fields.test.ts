// Example tests for build.mjs discovery, query, and join. Invented data only; fetch is mocked.
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

const {
  BASE_URL,
  FIELD_MAP,
  LAYER_IDS,
  buildFieldsUrl,
  buildQueryUrl,
  discoverLayerFields,
  validateFieldMap,
  queryLayerFeatures,
  computeTractPoints,
  joinTractsToLayer,
  formatFieldListing,
  MissingFieldError,
  ExceededTransferLimitError,
  LayerRequestError,
} = build;

type Ring = number[][];
const square = (x0: number, y0: number, x1: number, y1: number): Ring => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
const polyFeature = (id: number, rings: Ring[]) => ({
  type: 'Feature',
  properties: { OBJECTID: id },
  geometry: { type: 'Polygon', coordinates: rings },
});
const pointFeature = (id: number, lng: number, lat: number) => ({
  type: 'Feature',
  properties: { OBJECTID: id },
  geometry: { type: 'Point', coordinates: [lng, lat] },
});

const okJson = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

describe('URL shapes', () => {
  it('builds the field discovery URL', () => {
    expect(buildFieldsUrl('https://example.test/MapServer', 2)).toBe(
      'https://example.test/MapServer/2?f=pjson',
    );
  });
  it('builds the feature query URL', () => {
    expect(buildQueryUrl('https://example.test/MapServer', 4)).toBe(
      'https://example.test/MapServer/4/query?where=1%3D1&outFields=*&outSR=4326&f=geojson',
    );
  });
});

describe('discovery and field validation', () => {
  it('returns field names from a pjson response and requests the discovery URL', async () => {
    const fetchImpl = vi.fn(async () => okJson({ fields: [{ name: 'OBJECTID' }, { name: 'TREE_PCT_N' }] }));
    const result = await discoverLayerFields('https://example.test/MapServer', 1, fetchImpl);
    expect(result).toEqual({ layerId: 1, fields: ['OBJECTID', 'TREE_PCT_N'] });
    expect(fetchImpl).toHaveBeenCalledWith('https://example.test/MapServer/1?f=pjson');
  });

  it('stops before any feature query when NEW_SFABVE is missing on layer 2, listing every layer', async () => {
    const layerFields: Record<number, string[]> = {
      1: ['OBJECTID', 'TREE_PCT_N'],
      2: ['OBJECTID', 'OTHER_FIELD'],
      4: ['OBJECTID', 'QMINORITY'],
      5: ['OBJECTID', 'PERCAP'],
    };
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url);
      const id = Number(/\/(\d+)\?f=pjson/.exec(url)?.[1]);
      return okJson({ fields: layerFields[id].map((name) => ({ name })) });
    });

    const discoveries = [];
    for (const id of LAYER_IDS) discoveries.push(await discoverLayerFields(BASE_URL, id, fetchImpl));

    let error: unknown;
    try {
      for (const d of discoveries) validateFieldMap(d.layerId, d.fields, FIELD_MAP[d.layerId]);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(MissingFieldError);
    const e = error as InstanceType<typeof MissingFieldError>;
    expect(e.layerId).toBe(2);
    expect(e.fieldName).toBe('NEW_SFABVE');
    expect(e.message).toContain('NEW_SFABVE');
    expect(e.message).toContain('OTHER_FIELD');
    expect(urls.every((u) => u.endsWith('?f=pjson'))).toBe(true);
    expect(urls.some((u) => u.includes('/query'))).toBe(false);

    const listing = formatFieldListing(discoveries);
    for (const id of LAYER_IDS) expect(listing).toContain(`Layer ${id} fields:`);
    expect(listing).toContain('TREE_PCT_N');
    expect(listing).toContain('QMINORITY');
    expect(listing).toContain('PERCAP');
  });

  it('accepts a layer whose required fields are all present (tractId null is not required)', () => {
    expect(() => validateFieldMap(5, ['OBJECTID', 'PERCAP'], FIELD_MAP[5])).not.toThrow();
  });
});

describe('request failures name layer id and request type', () => {
  it('network error on discovery', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('socket hang up');
    });
    const err = await discoverLayerFields(BASE_URL, 2, fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LayerRequestError);
    expect((err as Error).message).toContain('Layer 2');
    expect((err as Error).message).toContain('field discovery');
    expect((err as Error).message).toContain('socket hang up');
  });

  it('non-2xx on feature query', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }) as unknown as Response);
    const err = await queryLayerFeatures(BASE_URL, 4, fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LayerRequestError);
    expect((err as Error).message).toContain('Layer 4');
    expect((err as Error).message).toContain('feature query');
    expect((err as Error).message).toContain('503');
  });

  it('invalid JSON on discovery', async () => {
    const fetchImpl = vi.fn(
      async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('Unexpected token <');
          },
        }) as unknown as Response,
    );
    const err = await discoverLayerFields(BASE_URL, 5, fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LayerRequestError);
    expect((err as Error).message).toContain('Layer 5');
    expect((err as Error).message).toContain('field discovery');
    expect((err as Error).message).toContain('not valid JSON');
  });
});

describe('queryLayerFeatures', () => {
  it('returns the features array and requests the query URL', async () => {
    const features = [pointFeature(1, 0, 0)];
    const fetchImpl = vi.fn(async () => okJson({ type: 'FeatureCollection', features }));
    await expect(queryLayerFeatures('https://example.test/MapServer', 1, fetchImpl)).resolves.toEqual(features);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://example.test/MapServer/1/query?where=1%3D1&outFields=*&outSR=4326&f=geojson',
    );
  });

  it('throws ExceededTransferLimitError naming the layer', async () => {
    const fetchImpl = vi.fn(async () => okJson({ features: [], exceededTransferLimit: true }));
    const err = await queryLayerFeatures(BASE_URL, 2, fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExceededTransferLimitError);
    expect((err as Error).message).toContain('Layer 2');
  });

  it('detects exceededTransferLimit inside properties', async () => {
    const fetchImpl = vi.fn(async () =>
      okJson({ features: [], properties: { exceededTransferLimit: true } }),
    );
    await expect(queryLayerFeatures(BASE_URL, 5, fetchImpl)).rejects.toBeInstanceOf(ExceededTransferLimitError);
  });
});

describe('computeTractPoints and joinTractsToLayer', () => {
  const A = polyFeature(1, [square(0, 0, 10, 10)]);
  const B = polyFeature(2, [square(10, 0, 20, 10)]);
  const tracts = [A, B];

  it('computes one [lng, lat] point per Tract, aligned and inside its polygon', () => {
    const points = computeTractPoints(tracts);
    expect(points).toHaveLength(2);
    const [a, b] = points.map((p: { geometry: { coordinates: number[] } }) => p.geometry.coordinates);
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[0]).toBeLessThanOrEqual(10);
    expect(b[0]).toBeGreaterThanOrEqual(10);
    expect(b[0]).toBeLessThanOrEqual(20);
  });

  it('matches each Tract to the layer polygon containing its point, in Tract order', () => {
    const la = polyFeature(1, [square(-1, -1, 10.5, 11)]);
    const lb = polyFeature(2, [square(10.5, -1, 21, 11)]);
    const r = joinTractsToLayer(tracts, computeTractPoints(tracts), [lb, la]);
    expect(r.matches[0]).toBe(la);
    expect(r.matches[1]).toBe(lb);
    expect(r.objectIdAgreement).toBe(2);
  });

  it('matches both Polygon and MultiPolygon layer features (either member)', () => {
    const multi = {
      type: 'Feature',
      properties: { OBJECTID: 7 },
      geometry: { type: 'MultiPolygon', coordinates: [[square(0, 0, 10, 10)], [square(30, 0, 40, 10)]] },
    };
    const tractFirst = polyFeature(1, [square(1, 1, 9, 9)]);
    const tractSecond = polyFeature(2, [square(31, 1, 39, 9)]);
    const poly = polyFeature(3, [square(50, 0, 60, 10)]);
    const tractPoly = polyFeature(3, [square(51, 1, 59, 9)]);
    const t = [tractFirst, tractSecond, tractPoly];
    const r = joinTractsToLayer(t, computeTractPoints(t), [multi, poly]);
    expect(r.matches[0]).toBe(multi);
    expect(r.matches[1]).toBe(multi);
    expect(r.matches[2]).toBe(poly);
  });

  it('keeps the first containing feature in response order', () => {
    const first = polyFeature(10, [square(-5, -5, 15, 15)]);
    const second = polyFeature(11, [square(-1, -1, 11, 11)]);
    const r = joinTractsToLayer([A], computeTractPoints([A]), [first, second]);
    expect(r.matches[0]).toBe(first);
    expect(joinTractsToLayer([A], computeTractPoints([A]), [second, first]).matches[0]).toBe(second);
  });

  it('does not match a Tract point inside a layer polygon hole', () => {
    const donut = polyFeature(5, [square(0, 0, 30, 30), square(10, 10, 20, 20)]);
    const inHole = polyFeature(5, [square(14, 14, 16, 16)]);
    const r = joinTractsToLayer([inHole], computeTractPoints([inHole]), [donut]);
    expect(r.matches).toEqual([null]);
    expect(r.objectIdAgreement).toBe(0);
  });

  it('gives null for a Tract outside every layer polygon', () => {
    const far = polyFeature(9, [square(100, 50, 101, 51)]);
    const r = joinTractsToLayer([far], computeTractPoints([far]), [A, B]);
    expect(r.matches).toEqual([null]);
  });

  it('skips null-geometry layer features', () => {
    const nullGeom = { type: 'Feature', properties: { OBJECTID: 1 }, geometry: null };
    const good = polyFeature(2, [square(0, 0, 20, 10)]);
    const r = joinTractsToLayer(tracts, computeTractPoints(tracts), [nullGeom, good]);
    expect(r.matches[0]).toBe(good);
    expect(r.matches[1]).toBe(good);
  });

  it('counts objectIdAgreement only for equal OBJECTIDs and keeps joining when some differ', () => {
    const agrees = polyFeature(1, [square(-1, -1, 10.5, 11)]);
    const differs = polyFeature(99, [square(10.5, -1, 21, 11)]);
    const r = joinTractsToLayer(tracts, computeTractPoints(tracts), [agrees, differs]);
    expect(r.matches[0]).toBe(agrees);
    expect(r.matches[1]).toBe(differs);
    expect(r.objectIdAgreement).toBe(1);
  });
});
