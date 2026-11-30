import { describe, expect, it } from 'vitest';
import { InvalidCoordinateError } from './types';
import type { LngLat } from './types';
import { assertLngLat, convertDistance, distanceBetween } from './distance';

const PHOENIX: LngLat = [-112.074, 33.4484];
// One degree of latitude due north of Phoenix: R * pi / 180 with R = 6371.0088 km.
const ONE_DEG_NORTH: LngLat = [-112.074, 34.4484];
const KM_PER_DEGREE = (6371.0088 * Math.PI) / 180; // ~111.195
const MI_PER_KM = 1 / 1.609344;

// Independent haversine reference for a second, off-axis point.
function referenceHaversineKm(a: LngLat, b: LngLat): number {
  const rad = (d: number): number => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

describe('distanceBetween', () => {
  it('measures one degree of latitude from Phoenix in km', () => {
    expect(distanceBetween(PHOENIX, ONE_DEG_NORTH, 'km')).toBeCloseTo(KM_PER_DEGREE, 2);
  });

  it('measures one degree of latitude from Phoenix in mi', () => {
    expect(distanceBetween(PHOENIX, ONE_DEG_NORTH, 'mi')).toBeCloseTo(KM_PER_DEGREE * MI_PER_KM, 2);
  });

  it('matches a reference haversine for an off-axis point in both units', () => {
    const other: LngLat = [-111.94, 33.4255];
    const km = referenceHaversineKm(PHOENIX, other);
    expect(distanceBetween(PHOENIX, other, 'km')).toBeCloseTo(km, 2);
    expect(distanceBetween(PHOENIX, other, 'mi')).toBeCloseTo(km * MI_PER_KM, 2);
  });

  it('returns 0 for identical points', () => {
    expect(distanceBetween(PHOENIX, PHOENIX, 'km')).toBe(0);
  });
});

describe('convertDistance', () => {
  it('converts 1 mi to 1.609344 km and back', () => {
    expect(convertDistance(1, 'mi', 'km')).toBeCloseTo(1.609344, 9);
    expect(convertDistance(1.609344, 'km', 'mi')).toBeCloseTo(1, 9);
  });
});

describe('invalid LngLat', () => {
  function capture(p: number[]): InvalidCoordinateError {
    try {
      assertLngLat(p);
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidCoordinateError);
      return e as InvalidCoordinateError;
    }
    throw new Error('expected assertLngLat to throw');
  }

  it('names lng when longitude is out of range', () => {
    const err = capture([181, 33]);
    expect(err.component).toBe('lng');
    expect(err.value).toBe(181);
    expect(err.message).toContain('lng');
  });

  it('names lat when latitude is out of range', () => {
    const err = capture([-112, 91]);
    expect(err.component).toBe('lat');
    expect(err.value).toBe(91);
    expect(err.message).toContain('lat');
  });

  it('names lat for a swapped [lat, lng] Phoenix pair', () => {
    expect(capture([33.4484, -112.074]).component).toBe('lat');
  });

  it('rejects NaN and is thrown by distanceBetween', () => {
    expect(capture([Number.NaN, 0]).component).toBe('lng');
    expect(() => distanceBetween([0, Number.NaN], PHOENIX, 'km')).toThrow(InvalidCoordinateError);
  });

  it('accepts boundary values', () => {
    expect(() => assertLngLat([180, 90])).not.toThrow();
    expect(() => assertLngLat([-180, -90])).not.toThrow();
  });
});
