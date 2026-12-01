import { describe, it } from 'vitest';
import fc from 'fast-check';
import { distanceBetween } from '@cartolage/skeleton';
import type { DistanceUnit, LngLat } from '@cartolage/skeleton';
import { enrichAndFilter } from './detours-adapter';

// Feature: detours, Property 1: Radius filter correctness, shared by live and demo (RP-D1)
// **Validates: Requirements 7.1, 7.4, 4.4**

const EPS = 1e-9;

const arbLngLat: fc.Arbitrary<LngLat> = fc.tuple(
  fc.oneof(
    fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
    fc.constantFrom(-180, 180, -179.99, 179.99, 0),
  ),
  fc.oneof(
    fc.double({ min: -90, max: 90, noNaN: true, noDefaultInfinity: true }),
    fc.constantFrom(-90, 90, -89.9, 89.9, 0),
  ),
);

// Points near the center (so many land inside the radius) mixed with global points.
function arbPointNear(center: LngLat): fc.Arbitrary<LngLat> {
  return fc
    .tuple(fc.double({ min: -1.5, max: 1.5, noNaN: true }), fc.double({ min: -1.5, max: 1.5, noNaN: true }))
    .map(([dx, dy]): LngLat => {
      const lng = Math.max(-180, Math.min(180, center[0] + dx));
      const lat = Math.max(-90, Math.min(90, center[1] + dy));
      return [lng, lat];
    });
}

const arbScenario = fc
  .record({
    center: arbLngLat,
    unit: fc.constantFrom<DistanceUnit>('mi', 'km'),
    radius: fc.double({ min: 5, max: 60, noNaN: true }),
    demo: fc.boolean(),
    useBoundary: fc.boolean(),
  })
  .chain((s) =>
    fc
      .array(
        fc.record({
          at: fc.oneof(arbLngLat, arbPointNear(s.center)),
          category: fc.constantFrom('food', 'attractions'),
          rating: fc.double({ min: 1, max: 5, noNaN: true }),
          numReviews: fc.integer({ min: 0, max: 5000 }),
        }),
        { maxLength: 30 },
      )
      .map((points) => ({ ...s, points })),
  );

describe('RP-D1 radius filter', () => {
  it('keeps exactly the places within the radius, for live and demo shapes', () => {
    fc.assert(
      fc.property(arbScenario, (s) => {
        let radius = s.radius;
        // Boundary case: set the radius to the exact distance of one generated point when in [5, 60].
        const first = s.points[0];
        if (s.useBoundary && first) {
          const d = distanceBetween(s.center, first.at, s.unit);
          if (d >= 5 && d <= 60) radius = d;
        }

        const features: GeoJSON.Feature[] = s.points.map((p, i) => ({
          type: 'Feature',
          id: i + 1,
          geometry: { type: 'Point', coordinates: [p.at[0], p.at[1]] },
          properties: {
            ...(s.demo ? { osm_id: 1000 + i } : { location_id: `loc-${i}` }),
            name: `Place ${i}`,
            category: p.category,
            rating: p.rating,
            num_reviews: p.numReviews,
            review_dates: i % 2 === 0 ? null : [],
            demo_data: s.demo,
          },
        }));

        const out = enrichAndFilter(
          { type: 'FeatureCollection', features },
          { kind: 'radius', center: s.center, radius, unit: s.unit },
        );

        const keptIds = new Set(out.features.map((f) => f.id));
        for (const f of features) {
          const coords = (f.geometry as GeoJSON.Point).coordinates;
          const d = distanceBetween(s.center, [coords[0] as number, coords[1] as number], s.unit);
          if (keptIds.has(f.id)) {
            if (!(d <= radius + EPS)) return false;
          } else if (!(d > radius - EPS)) {
            return false;
          }
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });
});
