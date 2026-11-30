import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arbInvalidLngLat, arbLngLat, arbUnit } from '../testing/area';
import { assertLngLat, distanceBetween } from './distance';
import type { LngLat } from './types';
import { InvalidCoordinateError } from './types';

const PHOENIX: LngLat = [-112.074, 33.4484];

const isBadLng = (v: number): boolean => !Number.isFinite(v) || v < -180 || v > 180;

/** The component `assertLngLat` must name: lng is checked first, then lat. */
function expectedComponent(p: [number, number]): 'lng' | 'lat' {
  return isBadLng(p[0]) ? 'lng' : 'lat';
}

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('coordinates', () => {
  // Feature: skeleton-core, Property 4: Invalid coordinates are rejected
  // **Validates: Requirements 1.7, 1.8**
  it('Property 4: invalid LngLat makes assertLngLat throw InvalidCoordinateError naming the component', () => {
    fc.assert(
      fc.property(arbInvalidLngLat, (p) => {
        const err = catchError(() => assertLngLat(p));
        expect(err).toBeInstanceOf(InvalidCoordinateError);
        const e = err as InvalidCoordinateError;
        const component = expectedComponent(p);
        expect(e.component).toBe(component);
        expect(Object.is(e.value, component === 'lng' ? p[0] : p[1])).toBe(true);
        expect(e.message).toContain(component);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 4: Invalid coordinates are rejected
  it('Property 4: distanceBetween throws InvalidCoordinateError when either point is invalid', () => {
    fc.assert(
      fc.property(arbInvalidLngLat, arbLngLat, arbUnit, fc.boolean(), (bad, good, unit, badFirst) => {
        const a = (badFirst ? bad : good) as LngLat;
        const b = (badFirst ? good : bad) as LngLat;
        const err = catchError(() => distanceBetween(a, b, unit));
        expect(err).toBeInstanceOf(InvalidCoordinateError);
        expect((err as InvalidCoordinateError).component).toBe(expectedComponent(bad));
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 4: Invalid coordinates are rejected
  it('Property 4: valid LngLat (including ±180/±90) never throws and distances are finite', () => {
    fc.assert(
      fc.property(arbLngLat, arbLngLat, arbUnit, (a, b, unit) => {
        expect(() => assertLngLat(a)).not.toThrow();
        const d = distanceBetween(a, b, unit);
        expect(Number.isFinite(d)).toBe(true);
        expect(d).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 4: Invalid coordinates are rejected
  it('Property 4: edge coordinates are accepted', () => {
    for (const p of [[180, 90], [-180, -90], [180, -90], [-180, 90]] as LngLat[]) {
      expect(() => assertLngLat(p)).not.toThrow();
      expect(Number.isFinite(distanceBetween(p, PHOENIX, 'km'))).toBe(true);
    }
  });
});
