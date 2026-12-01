import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arbBBox, arbPointFeatures, type PointFeature } from '../testing/area';
import { filterByBBox } from './filters';
import type { BBox } from './types';

const inside = (f: PointFeature, [minLng, minLat, maxLng, maxLat]: BBox): boolean => {
  const [lng, lat] = f.geometry.coordinates;
  return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
};

/** Features placed exactly on the bbox corners and edges, to exercise inclusive edges. */
const edgeFeatures = (bbox: BBox): PointFeature[] => {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  const coords: Array<[number, number]> = [
    [minLng, minLat],
    [minLng, maxLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, midLat],
    [maxLng, midLat],
    [midLng, minLat],
    [midLng, maxLat],
  ];
  return coords.map(([lng, lat], i): PointFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: { id: `edge-${i}` },
  }));
};

describe('filterByBBox properties', () => {
  // Feature: skeleton-core, Property 2: Bbox filter correctness
  // **Validates: Requirements 1.5**
  it('returns exactly the features inside the bbox, edges inclusive', () => {
    fc.assert(
      fc.property(arbBBox, arbPointFeatures, (bbox, features) => {
        const all = [...features, ...edgeFeatures(bbox)];
        const result = filterByBBox(all, bbox);
        const expected = all.filter((f) => inside(f, bbox));
        expect(result).toEqual(expected);
        // Edge-placed features are always included.
        for (const e of edgeFeatures(bbox)) expect(result).toContainEqual(e);
        // Excluded features are strictly outside.
        for (const f of all) {
          if (!result.includes(f)) expect(inside(f, bbox)).toBe(false);
        }
      }),
      { numRuns: 200 },
    );
  });
});
