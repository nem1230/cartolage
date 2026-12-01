import circle from '@turf/circle';
import type { AreaQuery } from './types';

const OUTLINE_STEPS = 64;

/** A geodesic circle for radius areas; `null` for every other kind. */
export function areaOutline(area: AreaQuery): GeoJSON.Feature<GeoJSON.Polygon> | null {
  if (area.kind !== 'radius') return null;
  try {
    return circle(area.center, area.radius, {
      steps: OUTLINE_STEPS,
      units: area.unit === 'mi' ? 'miles' : 'kilometers',
    });
  } catch {
    return null;
  }
}
