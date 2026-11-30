import fc from 'fast-check';
import type { AreaQuery, BBox, DistanceUnit, LngLat } from '../area';

const lngValue = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(-180, 180, 0) },
  { weight: 5, arbitrary: fc.double({ min: -180, max: 180, noNaN: true }) },
);
const latValue = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(-90, 90, 0) },
  { weight: 5, arbitrary: fc.double({ min: -90, max: 90, noNaN: true }) },
);

/** In-range [lng, lat], including edge values ±180, ±90 and 0. */
export const arbLngLat: fc.Arbitrary<LngLat> = fc
  .tuple(lngValue, latValue)
  .map(([lng, lat]): LngLat => [lng + 0, lat + 0]); // `+ 0` normalizes -0 to 0

const badLng = fc.oneof(
  fc.double({ min: 180.000001, max: 1e6, noNaN: true }),
  fc.double({ min: -1e6, max: -180.000001, noNaN: true }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
);
const badLat = fc.oneof(
  fc.double({ min: 90.000001, max: 1e6, noNaN: true }),
  fc.double({ min: -1e6, max: -90.000001, noNaN: true }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity),
);

/** [lng, lat] where at least one component is out of range or non-finite. */
export const arbInvalidLngLat: fc.Arbitrary<[number, number]> = fc.oneof(
  fc.tuple(badLng, latValue),
  fc.tuple(lngValue, badLat),
  fc.tuple(badLng, badLat),
);

export const arbUnit: fc.Arbitrary<DistanceUnit> = fc.constantFrom<DistanceUnit>('mi', 'km');

/** Radius query with radius in (0, 20000] of its unit. */
export const arbRadiusQuery: fc.Arbitrary<Extract<AreaQuery, { kind: 'radius' }>> = fc
  .record({
    center: arbLngLat,
    radius: fc.double({ min: 1e-6, max: 20000, noNaN: true }),
    unit: arbUnit,
  })
  .map(({ center, radius, unit }) => ({ kind: 'radius' as const, center, radius, unit }));

/** Valid bbox with minLng <= maxLng and minLat <= maxLat. */
export const arbBBox: fc.Arbitrary<BBox> = fc
  .tuple(lngValue, lngValue, latValue, latValue)
  .map(([a, b, c, d]): BBox => [Math.min(a, b) + 0, Math.min(c, d) + 0, Math.max(a, b) + 0, Math.max(c, d) + 0]);

export type PointFeature = GeoJSON.Feature<GeoJSON.Point, { id: string }>;

export const arbPointFeature: fc.Arbitrary<PointFeature> = fc
  .record({ coordinates: arbLngLat, id: fc.string({ minLength: 1, maxLength: 12 }) })
  .map(({ coordinates, id }): PointFeature => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: { id },
  }));

/** Point features with unique `properties.id`. */
export const arbPointFeatures: fc.Arbitrary<PointFeature[]> = fc.uniqueArray(arbPointFeature, {
  maxLength: 30,
  selector: (f) => f.properties.id,
});
