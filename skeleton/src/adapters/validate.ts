import { assertLngLat } from '../area/index';
import { AdapterValidationError } from './errors';

function checkPosition(adapterId: string, index: number, pos: unknown): void {
  if (!Array.isArray(pos) || pos.length < 2) {
    throw new AdapterValidationError(adapterId, index, 'coordinate is not a [lng, lat] pair');
  }
  try {
    assertLngLat(pos as number[]);
  } catch (e) {
    throw new AdapterValidationError(
      adapterId,
      index,
      e instanceof Error ? e.message : 'invalid coordinate',
    );
  }
}

function checkCoords(adapterId: string, index: number, coords: unknown, depth: number): void {
  if (!Array.isArray(coords)) {
    throw new AdapterValidationError(adapterId, index, 'coordinates is not an array');
  }
  if (depth === 0) {
    checkPosition(adapterId, index, coords);
    return;
  }
  for (const c of coords) checkCoords(adapterId, index, c, depth - 1);
}

const DEPTH: Record<string, number> = {
  Point: 0,
  MultiPoint: 1,
  LineString: 1,
  MultiLineString: 2,
  Polygon: 2,
  MultiPolygon: 3,
};

export function validateFeatureCollection(
  adapterId: string,
  fc: unknown,
): GeoJSON.FeatureCollection {
  if (typeof fc !== 'object' || fc === null) {
    throw new AdapterValidationError(adapterId, null, 'result is not an object');
  }
  const obj = fc as { type?: unknown; features?: unknown };
  if (obj.type !== 'FeatureCollection') {
    throw new AdapterValidationError(adapterId, null, 'type is not "FeatureCollection"');
  }
  if (!Array.isArray(obj.features)) {
    throw new AdapterValidationError(adapterId, null, 'features is not an array');
  }
  obj.features.forEach((feature: unknown, i: number) => {
    if (typeof feature !== 'object' || feature === null) {
      throw new AdapterValidationError(adapterId, i, 'feature is not an object');
    }
    const geom = (feature as { geometry?: unknown }).geometry;
    if (typeof geom !== 'object' || geom === null) {
      throw new AdapterValidationError(adapterId, i, 'geometry is null or missing');
    }
    const g = geom as { type?: unknown; coordinates?: unknown };
    const depth = typeof g.type === 'string' ? DEPTH[g.type] : undefined;
    if (depth === undefined) {
      throw new AdapterValidationError(
        adapterId,
        i,
        `unsupported geometry type: ${String(g.type)}`,
      );
    }
    checkCoords(adapterId, i, g.coordinates, depth);
  });
  return fc as GeoJSON.FeatureCollection;
}
