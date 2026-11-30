import turfDistance from '@turf/distance';
import type { DistanceUnit, LngLat } from './types';
import { InvalidCoordinateError } from './types';

const KM_PER_MI = 1.609344;

export function assertLngLat(p: readonly number[]): asserts p is LngLat {
  const lng = p[0] as number;
  const lat = p[1] as number;
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new InvalidCoordinateError('lng', lng);
  }
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new InvalidCoordinateError('lat', lat);
  }
}

export function distanceBetween(a: LngLat, b: LngLat, unit: DistanceUnit): number {
  assertLngLat(a);
  assertLngLat(b);
  return turfDistance(a, b, { units: unit === 'mi' ? 'miles' : 'kilometers' });
}

export function convertDistance(value: number, from: DistanceUnit, to: DistanceUnit): number {
  if (from === to) return value;
  return from === 'mi' ? value * KM_PER_MI : value / KM_PER_MI;
}
