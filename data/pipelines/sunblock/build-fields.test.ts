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
  joinByPointInPolygon,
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

describe('joinByPointInPolygon', () => {
  const A = polyFeature(1, [square(0, 0, 10, 10)]);
  const B = polyFeature(2, [square(10, 0, 20, 10)]);

  it('matches a feature whose representative point is inside a layer 1 polygon', () => {
    const joined = polyFeature(1, [square(2, 2, 4, 4)]);
    const r = joinByPointInPolygon([A, B], [joined]);
    expect(r.byTractIndex.get(0)).toBe(joined);
    expect(r.excludedCount).toBe(0);
  });

  it('matches both Polygon and MultiPolygon layer 1 features (either member)', () => {
    const multi = {
      type: 'Feature',
      properties: { OBJECTID: 7 },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [[square(0, 0, 10, 10)], [square(30, 0, 40, 10)]],
      },
    };
    const inFirstMember = pointFeature(7, 5, 5);
    const inSecondMember = pointFeature(8, 35, 5);
    const poly = polyFeature(3, [square(50, 0, 60, 10)]);
    const inPoly = pointFeature(9, 55, 5);
    const r = joinByPointInPolygon([multi, poly], [inFirstMember, inSecondMember, inPoly]);
    // Both multi members map to index 0; the first in response order is kept.
    expect(r.byTractIndex.get(0)).toBe(inFirstMember);
    expect(r.byTractIndex.get(1)).toBe(inPoly);
    expect(r.excludedCount).toBe(0);

    const second = joinByPointInPolygon([multi], [inSecondMember]);
    expect(second.byTractIndex.get(0)).toBe(inSecondMember);
  });

  it('resolves a point on a shared edge to the earlier layer 1 polygon', () => {
    const onEdge = pointFeature(1, 10, 5);
    expect(joinByPointInPolygon([A, B], [onEdge]).byTractIndex.get(0)).toBe(onEdge);
    expect(joinByPointInPolygon([B, A], [onEdge]).byTractIndex.get(0)).toBe(onEdge);
    expect(joinByPointInPolygon([B, A], [onEdge]).byTractIndex.has(1)).toBe(false);
  });

  it('does not match a point inside a hole', () => {
    const donut = polyFeature(5, [square(0, 0, 30, 30), square(10, 10, 20, 20)]);
    const inHole = pointFeature(5, 15, 15);
    const r = joinByPointInPolygon([donut], [inHole]);
    expect(r.byTractIndex.size).toBe(0);
    expect(r.excludedCount).toBe(1);
  });

  it('counts a feature outside every polygon once in excludedCount', () => {
    const r = joinByPointInPolygon([A, B], [pointFeature(9, 100, 50)]);
    expect(r.byTractIndex.size).toBe(0);
    expect(r.excludedCount).toBe(1);
  });

  it('counts a null-geometry feature as unmatched', () => {
    const nullGeom = { type: 'Feature', properties: { OBJECTID: 1 }, geometry: null };
    const good = pointFeature(2, 15, 5);
    const r = joinByPointInPolygon([A, B], [nullGeom, good]);
    expect(r.excludedCount).toBe(1);
    expect(r.byTractIndex.get(1)).toBe(good);
  });

  it('counts objectIdAgreement only for equal OBJECTIDs and keeps joining when some differ', () => {
    const agrees = pointFeature(1, 5, 5); // matches A (OBJECTID 1)
    const differs = pointFeature(99, 15, 5); // matches B (OBJECTID 2)
    const r = joinByPointInPolygon([A, B], [agrees, differs]);
    expect(r.byTractIndex.size).toBe(2);
    expect(r.objectIdAgreement).toBe(1);
    expect(r.excludedCount).toBe(0);
  });
});
