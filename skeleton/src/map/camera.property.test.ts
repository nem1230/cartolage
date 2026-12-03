import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { cameraPaddingForLayout, moveCameraToFeature } from './camera';
import type { CameraLayout, CameraPadding } from './camera';

// Feature: ui-polish, Property 8: Reduced-motion camera duration is zero
// **Validates: Requirements 8.7, 8.8**
const NUM_RUNS = 100;

type Pos = unknown[];

/** In-range [lng, lat], biased toward the antimeridian, the poles, and the equator. */
const validPositionArb: fc.Arbitrary<Pos> = fc.tuple(
  fc.oneof(
    fc.double({ min: -180, max: 180, noNaN: true }),
    fc.constantFrom(-180, 180, 179.9999, -179.9999, 0),
  ),
  fc.oneof(
    fc.double({ min: -90, max: 90, noNaN: true }),
    fc.constantFrom(-90, 90, 89.9999, -89.9999, 0),
  ),
);

/** Positions that are malformed or out of range. */
const invalidPositionArb: fc.Arbitrary<Pos> = fc.oneof(
  fc.constant<Pos>([]),
  fc.constant<Pos>([1]),
  fc.constant<Pos>([Number.NaN, 5]),
  fc.constant<Pos>([5, Number.NaN]),
  fc.constant<Pos>([Number.POSITIVE_INFINITY, 0]),
  fc.constant<Pos>([0, Number.NEGATIVE_INFINITY]),
  fc.constant<Pos>(['-112', '33']),
  fc.constant<Pos>([null, undefined]),
  fc.tuple(fc.double({ min: 180.001, max: 1e6, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true })),
  fc.tuple(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: -1e6, max: -90.001, noNaN: true })),
);

const anyPositionArb: fc.Arbitrary<Pos> = fc.oneof(validPositionArb, invalidPositionArb);

interface Geometry {
  type: string;
  coordinates?: unknown;
  geometries?: unknown;
}

/** Geometry built from the given position arbitrary: Point, LineString, Polygon, Multi*, and nested collections. */
function geometryArb(position: fc.Arbitrary<Pos>): fc.Arbitrary<Geometry> {
  const line = fc.array(position, { maxLength: 6 });
  const ring = fc.array(position, { maxLength: 6 });
  const simple: fc.Arbitrary<Geometry> = fc.oneof(
    position.map((coordinates) => ({ type: 'Point', coordinates })),
    line.map((coordinates) => ({ type: 'LineString', coordinates })),
    fc.array(ring, { maxLength: 3 }).map((coordinates) => ({ type: 'Polygon', coordinates })),
    fc.array(position, { maxLength: 4 }).map((coordinates) => ({ type: 'MultiPoint', coordinates })),
    fc.array(line, { maxLength: 3 }).map((coordinates) => ({ type: 'MultiLineString', coordinates })),
    fc
      .array(fc.array(ring, { maxLength: 2 }), { maxLength: 3 })
      .map((coordinates) => ({ type: 'MultiPolygon', coordinates })),
  );
  const collection = fc
    .array(fc.oneof(simple, fc.array(simple, { maxLength: 3 }).map((geometries) => ({ type: 'GeometryCollection', geometries }))), {
      maxLength: 4,
    })
    .map((geometries): Geometry => ({ type: 'GeometryCollection', geometries }));
  return fc.oneof(simple, collection);
}

/** Geometry with at least one valid position, so the camera must move. */
const movableGeometryArb: fc.Arbitrary<Geometry> = fc
  .tuple(validPositionArb, geometryArb(anyPositionArb))
  .map(([anchor, rest]) => ({
    type: 'GeometryCollection',
    geometries: [{ type: 'Point', coordinates: anchor }, rest],
  }));

/** Anything a caller might pass as a feature, including missing and malformed geometry. */
const anyFeatureArb: fc.Arbitrary<unknown> = fc.oneof(
  geometryArb(anyPositionArb).map((geometry) => ({ type: 'Feature', properties: {}, geometry })),
  fc.constantFrom<unknown>(
    null,
    undefined,
    {},
    { type: 'Feature', properties: {}, geometry: null },
    { type: 'Feature', properties: {}, geometry: 'nope' },
    { type: 'Feature', properties: {}, geometry: { type: 'Point' } },
    { type: 'Feature', properties: {}, geometry: { type: 'GeometryCollection', geometries: 'x' } },
  ),
);

const featureOf = (geometry: Geometry): GeoJSON.Feature =>
  ({ type: 'Feature', properties: {}, geometry }) as unknown as GeoJSON.Feature;

const layoutArb: fc.Arbitrary<CameraLayout> = fc.record({
  mode: fc.constantFrom('cards' as const, 'sheet' as const),
  sheetHeight: fc.constantFrom('peek' as const, 'half' as const, 'full' as const),
});

const viewportHeightArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 1, max: 5000, noNaN: true }),
  fc.constantFrom(0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
);

const paddingArb: fc.Arbitrary<CameraPadding> = fc.record({
  top: fc.integer({ min: 0, max: 2000 }),
  right: fc.integer({ min: 0, max: 2000 }),
  bottom: fc.integer({ min: 0, max: 2000 }),
  left: fc.integer({ min: 0, max: 2000 }),
});

function freshMap() {
  const fake = createFakeMap();
  return { fake, map: fake as unknown as MapLibreMap };
}

describe('Property 8: Reduced-motion camera duration is zero', () => {
  it('every camera move has duration 0 under Reduced_Motion', () => {
    fc.assert(
      fc.property(movableGeometryArb, paddingArb, (geometry, padding) => {
        const { fake, map } = freshMap();
        moveCameraToFeature(map, featureOf(geometry), { padding, reducedMotion: true });
        expect(fake.cameraCalls).toHaveLength(1);
        for (const call of fake.cameraCalls) expect(call.duration).toBe(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('every camera move lasts 1-1000 ms without Reduced_Motion', () => {
    fc.assert(
      fc.property(movableGeometryArb, paddingArb, (geometry, padding) => {
        const { fake, map } = freshMap();
        moveCameraToFeature(map, featureOf(geometry), { padding, reducedMotion: false });
        expect(fake.cameraCalls).toHaveLength(1);
        for (const call of fake.cameraCalls) {
          expect(call.duration).toBeGreaterThanOrEqual(1);
          expect(call.duration).toBeLessThanOrEqual(1000);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('always applies the given padding, derived from the layout, to every move', () => {
    fc.assert(
      fc.property(
        movableGeometryArb,
        layoutArb,
        viewportHeightArb,
        fc.boolean(),
        (geometry, layout, viewportHeightPx, reducedMotion) => {
          const padding = cameraPaddingForLayout(layout, viewportHeightPx);
          for (const side of Object.values(padding)) {
            expect(Number.isFinite(side)).toBe(true);
            expect(side).toBeGreaterThanOrEqual(0);
          }
          const { fake, map } = freshMap();
          moveCameraToFeature(map, featureOf(geometry), { padding, reducedMotion });
          expect(fake.cameraCalls).toHaveLength(1);
          for (const call of fake.cameraCalls) expect(call.options['padding']).toEqual(padding);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws on any geometry, and moves at most once with valid, padded, correctly timed options', () => {
    fc.assert(
      fc.property(anyFeatureArb, paddingArb, fc.boolean(), (feature, padding, reducedMotion) => {
        const { fake, map } = freshMap();
        expect(() => moveCameraToFeature(map, feature as GeoJSON.Feature, { padding, reducedMotion })).not.toThrow();
        expect(fake.cameraCalls.length).toBeLessThanOrEqual(1);
        for (const call of fake.cameraCalls) {
          expect(call.options['padding']).toEqual(padding);
          if (reducedMotion) {
            expect(call.duration).toBe(0);
          } else {
            expect(call.duration).toBeGreaterThanOrEqual(1);
            expect(call.duration).toBeLessThanOrEqual(1000);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('never throws when the map itself throws', () => {
    fc.assert(
      fc.property(movableGeometryArb, paddingArb, fc.boolean(), (geometry, padding, reducedMotion) => {
        const boom = () => {
          throw new Error('boom');
        };
        const map = { fitBounds: boom, easeTo: boom } as unknown as MapLibreMap;
        expect(() => moveCameraToFeature(map, featureOf(geometry), { padding, reducedMotion })).not.toThrow();
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
