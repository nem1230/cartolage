import type { LngLat } from '../area/index';

type Ring = LngLat[];

function isPosition(p: unknown): p is LngLat {
  if (!Array.isArray(p) || p.length < 2) return false;
  const [lng, lat] = p as unknown[];
  return (
    typeof lng === 'number' && typeof lat === 'number' &&
    Number.isFinite(lng) && Number.isFinite(lat) &&
    lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
  );
}

function toRing(raw: unknown): Ring {
  if (!Array.isArray(raw)) return [];
  const ring: Ring = [];
  for (const p of raw as unknown[]) if (isPosition(p)) ring.push([p[0], p[1]]);
  return ring;
}

/** Twice the absolute area of a ring, by the shoelace formula (degrees squared; only used to rank rings). */
function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i] as LngLat;
    const b = ring[(i + 1) % ring.length] as LngLat;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum);
}

/** Longitudes where the horizontal line at `lat` crosses a ring edge. */
function crossingsAt(rings: readonly Ring[], lat: number): number[] {
  const xs: number[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i] as LngLat;
      const b = ring[(i + 1) % ring.length] as LngLat;
      // Half-open rule so a vertex on the line counts once.
      if (a[1] > lat === b[1] > lat) continue;
      xs.push(a[0] + ((lat - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  return xs.sort((p, q) => p - q);
}

function insideEvenOdd(rings: readonly Ring[], point: LngLat): boolean {
  let crossings = 0;
  for (const x of crossingsAt(rings, point[1])) if (x > point[0]) crossings += 1;
  return crossings % 2 === 1;
}

/**
 * An interior point of one polygon (outer ring first, then holes). Tries the bounding box center;
 * when that falls outside (concave shape, hole), uses the middle of the widest interior span of
 * the horizontal line through the center. Falls back to the first vertex of a degenerate ring.
 */
function interiorPoint(rings: readonly Ring[]): LngLat | null {
  const outer = rings[0];
  const first = outer?.[0];
  if (outer === undefined || first === undefined) return null;
  let minLng = first[0];
  let maxLng = first[0];
  let minLat = first[1];
  let maxLat = first[1];
  for (const [lng, lat] of outer) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  const center: LngLat = [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
  if (insideEvenOdd(rings, center)) return center;

  const xs = crossingsAt(rings, center[1]);
  let best: LngLat | null = null;
  let bestWidth = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const left = xs[i] as number;
    const right = xs[i + 1] as number;
    if (right - left > bestWidth) {
      bestWidth = right - left;
      best = [(left + right) / 2, center[1]];
    }
  }
  return best ?? first;
}

function polygonRings(coordinates: unknown): Ring[] {
  if (!Array.isArray(coordinates)) return [];
  return (coordinates as unknown[]).map(toRing).filter((r) => r.length > 0);
}

function lineMidpoint(coordinates: unknown): LngLat | null {
  const line = toRing(coordinates);
  return line[Math.floor(line.length / 2)] ?? null;
}

/**
 * A point to anchor a tooltip on: the coordinate of a point feature, a middle vertex of a line,
 * an interior point of the largest polygon (by outer-ring area). Returns `[lng, lat]`, or `null`
 * for missing, empty, or invalid geometry. Never throws.
 */
export function representativePoint(geometry: unknown, depth = 0): LngLat | null {
  if (depth > 4 || typeof geometry !== 'object' || geometry === null) return null;
  const g = geometry as { type?: unknown; coordinates?: unknown; geometries?: unknown };
  try {
    switch (g.type) {
      case 'Point':
        return isPosition(g.coordinates) ? [g.coordinates[0], g.coordinates[1]] : null;
      case 'MultiPoint':
        return Array.isArray(g.coordinates) ? (toRing(g.coordinates)[0] ?? null) : null;
      case 'LineString':
        return lineMidpoint(g.coordinates);
      case 'MultiLineString':
        return Array.isArray(g.coordinates) ? lineMidpoint((g.coordinates as unknown[])[0]) : null;
      case 'Polygon':
        return interiorPoint(polygonRings(g.coordinates));
      case 'MultiPolygon': {
        if (!Array.isArray(g.coordinates)) return null;
        let largest: Ring[] | null = null;
        let largestArea = -1;
        for (const poly of g.coordinates as unknown[]) {
          const rings = polygonRings(poly);
          const outer = rings[0];
          if (outer === undefined) continue;
          const area = ringArea(outer);
          if (area > largestArea) {
            largestArea = area;
            largest = rings;
          }
        }
        return largest === null ? null : interiorPoint(largest);
      }
      case 'GeometryCollection': {
        if (!Array.isArray(g.geometries)) return null;
        for (const sub of g.geometries as unknown[]) {
          const p = representativePoint(sub, depth + 1);
          if (p !== null) return p;
        }
        return null;
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}
