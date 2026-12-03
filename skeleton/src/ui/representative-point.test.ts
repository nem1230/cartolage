import { describe, expect, it } from 'vitest';
import { representativePoint } from './representative-point';

/** Even-odd containment for the test, independent of the module under test. */
function inside(ring: [number, number][], [x, y]: [number, number]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

describe('representativePoint (Req 7.2)', () => {
  it('returns the coordinate of a point', () => {
    expect(representativePoint({ type: 'Point', coordinates: [-112.074, 33.4484] })).toEqual([-112.074, 33.4484]);
  });

  it('returns the bbox center of a convex polygon, in [lng, lat] order', () => {
    const ring: [number, number][] = [[-112.2, 33.4], [-112.0, 33.4], [-112.0, 33.6], [-112.2, 33.6], [-112.2, 33.4]];
    const p = representativePoint({ type: 'Polygon', coordinates: [ring] });
    expect(p?.[0]).toBeCloseTo(-112.1);
    expect(p?.[1]).toBeCloseTo(33.5);
  });

  it('stays inside a concave polygon whose bbox center is outside it', () => {
    // A "U" opening upward: the bbox center (2, 2) lies in the notch.
    const ring: [number, number][] = [[0, 0], [4, 0], [4, 4], [3, 4], [3, 1], [1, 1], [1, 4], [0, 4], [0, 0]];
    const p = representativePoint({ type: 'Polygon', coordinates: [ring] });
    expect(p).not.toBeNull();
    expect(inside(ring, p!)).toBe(true);
  });

  it('avoids a hole at the bbox center', () => {
    const outer: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    const hole: [number, number][] = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
    const p = representativePoint({ type: 'Polygon', coordinates: [outer, hole] })!;
    expect(inside(outer, p) && !inside(hole, p)).toBe(true);
  });

  it('uses the largest polygon of a MultiPolygon', () => {
    const small: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    const big: [number, number][] = [[10, 10], [20, 10], [20, 20], [10, 20], [10, 10]];
    const p = representativePoint({ type: 'MultiPolygon', coordinates: [[small], [big]] })!;
    expect(inside(big, p)).toBe(true);
  });

  it('returns a vertex for a line and the first member of a collection', () => {
    expect(representativePoint({ type: 'LineString', coordinates: [[0, 0], [1, 1], [2, 2]] })).toEqual([1, 1]);
    expect(
      representativePoint({
        type: 'GeometryCollection',
        geometries: [{ type: 'Point', coordinates: [5, 6] }],
      }),
    ).toEqual([5, 6]);
  });

  it('returns null for missing, empty, or invalid geometry without throwing', () => {
    for (const g of [
      null,
      undefined,
      {},
      { type: 'Point', coordinates: [] },
      { type: 'Point', coordinates: [500, 10] },
      { type: 'Polygon', coordinates: [] },
      { type: 'Polygon', coordinates: [[]] },
      { type: 'MultiPolygon', coordinates: 'x' },
      { type: 'Unknown', coordinates: [1, 2] },
    ]) {
      expect(representativePoint(g)).toBeNull();
    }
  });
});
