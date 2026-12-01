import { distanceBetween } from './distance';
import type { BBox, DistanceUnit, LngLat } from './types';

export function filterByRadius<F extends GeoJSON.Feature<GeoJSON.Point>>(
  features: readonly F[],
  center: LngLat,
  radius: number,
  unit: DistanceUnit,
): F[] {
  return features.filter(
    (f) => distanceBetween(center, f.geometry.coordinates as LngLat, unit) <= radius,
  );
}

export function filterByBBox<F extends GeoJSON.Feature<GeoJSON.Point>>(
  features: readonly F[],
  bbox: BBox,
): F[] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return features.filter((f) => {
    const [lng, lat] = f.geometry.coordinates;
    return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
  });
}
