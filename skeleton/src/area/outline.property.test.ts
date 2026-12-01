import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arbBBox, arbRadiusQuery } from '../testing/area';
import { distanceBetween } from './distance';
import { areaOutline } from './outline';
import type { AreaQuery, LngLat } from './types';

const REL_TOLERANCE = 1e-3;
const ABS_TOLERANCE = 1e-6;
const ANTIPODE_MARGIN = 0.999;
const EPS = Number.EPSILON;
const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_MI = 1.609344;
const CONDITIONING_SAFETY = 16;

const POLYGON_QUERY: AreaQuery = {
  kind: 'polygon',
  polygon: {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ],
    ],
  },
};
const ADMIN_QUERY: AreaQuery = { kind: 'adminUnits', unitType: 'zone', ids: ['a', 'b'] };

describe('areaOutline properties', () => {
  // Feature: skeleton-core, Property: areaOutline vertices lie on the requested radius, and only radius areas have an outline
  // **Validates: Requirements 5.4**
  it('radius outlines are closed rings whose vertices lie on the radius', () => {
    fc.assert(
      fc.property(arbRadiusQuery, (query) => {
        const outline = areaOutline(query);
        expect(outline).not.toBeNull();
        if (outline === null) return;
        expect(outline.geometry.type).toBe('Polygon');
        const ring = outline.geometry.coordinates[0] as number[][];
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
        // Great-circle distance cannot exceed half the circumference, so a radius
        // beyond that describes a circle around the antipode and "distance == radius"
        // no longer holds. For those, only the ring structure above is required.
        const maxGreatCircle = distanceBetween([0, 0], [180, 0], query.unit);
        if (query.radius > maxGreatCircle * ANTIPODE_MARGIN) return;
        // Numerical-conditioning limit: turf computes vertex latitude as asin(sin(lat)),
        // whose double-precision error is about EPS / cos(lat). Within a few meters of a
        // pole (or with a tiny radius centered on it) that error exceeds a fixed
        // absolute tolerance. Instead of skipping, widen the tolerance by that bound,
        // using the angular distance from the pole to the farthest vertex as cos(lat).
        const radiusKm = query.unit === 'mi' ? query.radius * KM_PER_MI : query.radius;
        const poleAngleRad =
          ((90 - Math.abs(query.center[1])) * Math.PI) / 180 + radiusKm / EARTH_RADIUS_KM;
        const conditioningKm = (CONDITIONING_SAFETY * EARTH_RADIUS_KM * EPS) / poleAngleRad;
        const conditioning = query.unit === 'mi' ? conditioningKm / KM_PER_MI : conditioningKm;
        const tolerance = Math.max(ABS_TOLERANCE, REL_TOLERANCE * query.radius, conditioning);
        for (const vertex of ring) {
          // Outline longitudes may fall just outside ±180 near the antimeridian; wrap
          // to the equivalent in-range meridian (same point) before measuring.
          const [lng, lat] = vertex as [number, number];
          const wrapped: LngLat = [((((lng + 180) % 360) + 360) % 360) - 180, lat];
          const d = distanceBetween(query.center, wrapped, query.unit);
          expect(Math.abs(d - query.radius)).toBeLessThanOrEqual(tolerance);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property: areaOutline vertices lie on the requested radius, and only radius areas have an outline
  // **Validates: Requirements 5.4**
  it('non-radius areas have no outline and never throw', () => {
    fc.assert(
      fc.property(arbBBox, (bbox) => {
        expect(areaOutline({ kind: 'bbox', bbox })).toBeNull();
        expect(areaOutline(POLYGON_QUERY)).toBeNull();
        expect(areaOutline(ADMIN_QUERY)).toBeNull();
      }),
      { numRuns: 200 },
    );
  });
});
