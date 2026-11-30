import fc from 'fast-check';
import { arbLngLat } from './area';

export type DefectKind = 'null-geometry' | 'out-of-range';

export type GeneratedFeature = GeoJSON.Feature<GeoJSON.Geometry, { id: string }>;
export type GeneratedFeatureCollection = GeoJSON.FeatureCollection<GeoJSON.Geometry, { id: string }>;

const arbPoint: fc.Arbitrary<GeoJSON.Point> = arbLngLat.map((c) => ({
  type: 'Point' as const,
  coordinates: c,
}));

const arbLine: fc.Arbitrary<GeoJSON.LineString> = fc
  .array(arbLngLat, { minLength: 2, maxLength: 4 })
  .map((coordinates) => ({ type: 'LineString' as const, coordinates }));

const arbPolygon: fc.Arbitrary<GeoJSON.Polygon> = fc
  .array(arbLngLat, { minLength: 3, maxLength: 5 })
  .map((ring) => ({ type: 'Polygon' as const, coordinates: [[...ring, ring[0] as number[]]] }));

const arbFeature: fc.Arbitrary<GeneratedFeature> = fc
  .record({
    geometry: fc.oneof(
      { weight: 6, arbitrary: arbPoint },
      { weight: 1, arbitrary: arbLine },
      { weight: 1, arbitrary: arbPolygon },
    ),
    id: fc.string({ minLength: 1, maxLength: 12 }),
  })
  .map(({ geometry, id }): GeneratedFeature => ({
    type: 'Feature',
    geometry,
    properties: { id },
  }));

/** Valid FeatureCollection: every feature has a non-null geometry with in-range [lng, lat]. */
export function arbFeatureCollection(
  opts: { minLength?: number; maxLength?: number } = {},
): fc.Arbitrary<GeneratedFeatureCollection> {
  return fc
    .array(arbFeature, { minLength: opts.minLength ?? 0, maxLength: opts.maxLength ?? 20 })
    .map((features): GeneratedFeatureCollection => ({ type: 'FeatureCollection', features }));
}

/**
 * Returns a copy of `collection` where the feature at `index` (wrapped into range)
 * is replaced by a defective one. An empty collection is returned unchanged.
 */
export function withDefectiveFeature(
  collection: GeoJSON.FeatureCollection,
  index: number,
  kind: DefectKind,
): GeoJSON.FeatureCollection {
  const n = collection.features.length;
  if (n === 0) return { ...collection, features: [] };
  const at = ((Math.trunc(index) % n) + n) % n;
  const original = collection.features[at] as GeoJSON.Feature;
  const defective: GeoJSON.Feature =
    kind === 'null-geometry'
      ? { type: 'Feature', geometry: null as unknown as GeoJSON.Geometry, properties: original.properties }
      : {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [181, 0] },
          properties: original.properties,
        };
  const features = collection.features.slice();
  features[at] = defective;
  return { ...collection, features };
}
