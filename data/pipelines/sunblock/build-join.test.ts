// Tests for the reversed spatial join (computeTractPoints, joinTractsToLayer, buildTracts).
// Invented data only; no network.
import { describe, expect, it } from 'vitest';

// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

type LngLat = [number, number];
type Ring = LngLat[];
type Geometry =
  | { type: 'Polygon'; coordinates: Ring[] }
  | { type: 'MultiPolygon'; coordinates: Ring[][] };
interface TestFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: Geometry | null;
}

const { computeTractPoints, joinTractsToLayer, buildTracts, FIELD_MAP } = build as {
  computeTractPoints: (f: TestFeature[]) => unknown[];
  joinTractsToLayer: (
    l1: TestFeature[],
    points: unknown[],
    layer: TestFeature[],
  ) => { matches: (TestFeature | null)[]; objectIdAgreement: number };
  buildTracts: (args: {
    layer1Features: TestFeature[];
    tractPoints: unknown[];
    matchesByLayer: Record<number, (TestFeature | null)[]>;
    fieldMap: unknown;
    canopyShadeFactor: number;
  }) => {
    tracts: Record<string, unknown>[];
    joinObjectIdAgreement: { layer2: number; layer4: number; layer5: number };
    missingCounts: Record<string, number>;
  };
  FIELD_MAP: unknown;
};

function square(x: number, y: number, size = 1): Ring {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ];
}

function poly(ring: Ring, ...holes: Ring[]): Geometry {
  return { type: 'Polygon', coordinates: [ring, ...holes] };
}

function feature(geometry: Geometry | null, properties: Record<string, unknown>): TestFeature {
  return { type: 'Feature', properties, geometry };
}

function tract(objectId: number, x: number, canopy: unknown = 10): TestFeature {
  return feature(poly(square(x, 0)), { OBJECTID: objectId, TREE_PCT_N: canopy });
}

const CANOPY_SHADE_FACTOR = 0.5;

function run(
  layer1Features: TestFeature[],
  layers: { 2?: TestFeature[]; 4?: TestFeature[]; 5?: TestFeature[] },
) {
  const tractPoints = computeTractPoints(layer1Features);
  const matchesByLayer: Record<number, (TestFeature | null)[]> = {};
  const agreement: Record<number, number> = {};
  for (const id of [2, 4, 5] as const) {
    const joined = joinTractsToLayer(layer1Features, tractPoints, layers[id] ?? []);
    matchesByLayer[id] = joined.matches;
    agreement[id] = joined.objectIdAgreement;
  }
  const built = buildTracts({
    layer1Features,
    tractPoints,
    matchesByLayer,
    fieldMap: FIELD_MAP,
    canopyShadeFactor: CANOPY_SHADE_FACTOR,
  });
  return { tractPoints, matchesByLayer, agreement, built };
}

describe('offset layers join', () => {
  // Layer polygons are shifted by (+0.2, +0.2) from the Tract squares, so none coincide with a Tract,
  // yet each Tract's representative point lies inside exactly one layer polygon.
  const tracts = [tract(101, 0), tract(102, 2), tract(103, 4)];
  const layer2 = [0, 2, 4].map((x, i) =>
    feature(poly(square(x + 0.2, 0.2)), { OBJECTID: 101 + i, NEW_SFABVE: 20 + i * 10 }),
  );
  const layer5 = [0, 2, 4].map((x, i) =>
    feature(poly(square(x + 0.2, 0.2)), { OBJECTID: 101 + i, PERCAP: 30000 + i * 1000 }),
  );

  it('gives every Tract its own value from each offset layer (none lost, none shared)', () => {
    const { built } = run(tracts, { 2: layer2, 5: layer5 });
    expect(built.tracts.map((t) => t.sfr_share_pct)).toEqual([20, 30, 40]);
    expect(built.tracts.map((t) => t.income_per_capita)).toEqual([30000, 31000, 32000]);
    expect(new Set(built.tracts.map((t) => t.income_per_capita)).size).toBe(3);
  });

  it('reproduces the reported bug: offset layer-5 polygon with matching OBJECTID still yields the value', () => {
    const one = [tract(7, 0)];
    const offset5 = [feature(poly(square(0.3, 0.3)), { OBJECTID: 7, PERCAP: 41234 })];
    const { built, agreement } = run(one, { 5: offset5 });
    expect(built.tracts[0]?.income_per_capita).toBe(41234);
    expect(agreement[5]).toBe(1);
    expect(built.joinObjectIdAgreement.layer5).toBe(1);
  });

  it('gives null (not 0, not NaN) when a Tract point lies in no layer polygon', () => {
    const { built } = run(tracts, { 2: layer2.slice(0, 2), 5: layer5 });
    expect(built.tracts[2]?.sfr_share_pct).toBeNull();
    expect(built.tracts[2]?.solar_opportunity).toBeNull();
    expect(built.tracts[2]?.income_per_capita).toBe(32000);
    expect(built.tracts[0]?.sfr_share_pct).toBe(20);
  });
});

describe('joinTractsToLayer', () => {
  const t = [tract(1, 0)];

  it('resolves a point on the shared edge of two polygons to the earlier one in response order', () => {
    const left = feature(poly(square(0, 0)), { OBJECTID: 91, V: 'left' });
    const right = feature(poly(square(1, 0)), { OBJECTID: 92, V: 'right' });
    const edgePoint = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [1, 0.5] } };
    expect(joinTractsToLayer(t, [edgePoint], [left, right]).matches[0]).toBe(left);
    expect(joinTractsToLayer(t, [edgePoint], [right, left]).matches[0]).toBe(right);
  });

  it('matches a MultiPolygon feature for a point in either member', () => {
    const multi = feature(
      { type: 'MultiPolygon', coordinates: [[square(10, 10)], [square(20, 10)]] },
      { OBJECTID: 5 },
    );
    const pointAt = (c: LngLat) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: c },
    });
    const { matches } = joinTractsToLayer(
      [tract(1, 0), tract(2, 0)],
      [pointAt([10.5, 10.5]), pointAt([20.5, 10.5])],
      [multi],
    );
    expect(matches).toEqual([multi, multi]);
  });

  it('does not match a point inside a hole', () => {
    const donut = feature(poly(square(0, 0, 10), square(4, 4, 2)), { OBJECTID: 1 });
    const inHole = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [5, 5] } };
    const inRing = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [1, 1] } };
    const { matches } = joinTractsToLayer([tract(1, 0), tract(2, 0)], [inHole, inRing], [donut]);
    expect(matches).toEqual([null, donut]);
  });

  it('skips a layer feature with null geometry', () => {
    const nullGeom = feature(null, { OBJECTID: 1, V: 'bad' });
    const good = feature(poly(square(0.2, 0.2)), { OBJECTID: 1, V: 'good' });
    const points = computeTractPoints(t);
    expect(joinTractsToLayer(t, points, [nullGeom, good]).matches[0]).toBe(good);
    expect(joinTractsToLayer(t, points, [nullGeom]).matches[0]).toBeNull();
  });

  it('counts OBJECTID agreement per layer and does not stop when some differ', () => {
    const tracts = [tract(1, 0), tract(2, 2), tract(3, 4)];
    const layerA = [
      feature(poly(square(0.2, 0.2)), { OBJECTID: 1, NEW_SFABVE: 10 }),
      feature(poly(square(2.2, 0.2)), { OBJECTID: 999, NEW_SFABVE: 20 }),
      feature(poly(square(4.2, 0.2)), { OBJECTID: 3, NEW_SFABVE: 30 }),
    ];
    const layerB = [
      feature(poly(square(0.2, 0.2)), { OBJECTID: 50, QMINORITY: 1 }),
      feature(poly(square(2.2, 0.2)), { OBJECTID: 51, QMINORITY: 2 }),
      feature(poly(square(4.2, 0.2)), { OBJECTID: 52, QMINORITY: 3 }),
    ];
    const { agreement, built } = run(tracts, { 2: layerA, 4: layerB });
    expect(agreement[2]).toBe(2);
    expect(agreement[4]).toBe(0);
    expect(built.joinObjectIdAgreement).toEqual({ layer2: 2, layer4: 0, layer5: 0 });
    expect(built.tracts.map((x) => x.sfr_share_pct)).toEqual([10, 20, 30]);
    expect(built.tracts.map((x) => x.bipoc_pct)).toEqual([1, 2, 3]);
  });
});

describe('buildTracts missing values', () => {
  it('turns null, "n/a", and NaN source values into null', () => {
    const tracts = [tract(1, 0), tract(2, 2), tract(3, 4)];
    const l5 = [
      feature(poly(square(0.2, 0.2)), { OBJECTID: 1, PERCAP: null }),
      feature(poly(square(2.2, 0.2)), { OBJECTID: 2, PERCAP: 'n/a' }),
      feature(poly(square(4.2, 0.2)), { OBJECTID: 3, PERCAP: Number.NaN }),
    ];
    const { built } = run(tracts, { 5: l5 });
    for (const t of built.tracts) expect(t.income_per_capita).toBeNull();
  });

  it('gives null solar_opportunity when canopy_pct or sfr_share_pct is null', () => {
    const tracts = [tract(1, 0, 10), tract(2, 2, null), tract(3, 4, 10)];
    const l2 = [
      feature(poly(square(0.2, 0.2)), { OBJECTID: 1, NEW_SFABVE: 50 }),
      feature(poly(square(2.2, 0.2)), { OBJECTID: 2, NEW_SFABVE: 50 }),
      feature(poly(square(4.2, 0.2)), { OBJECTID: 3, NEW_SFABVE: null }),
    ];
    const { built } = run(tracts, { 2: l2 });
    expect(built.tracts[0]?.solar_opportunity).toBeCloseTo(50 * (1 - 0.5 * 0.1), 10);
    expect(built.tracts[1]?.canopy_pct).toBeNull();
    expect(built.tracts[1]?.solar_opportunity).toBeNull();
    expect(built.tracts[2]?.sfr_share_pct).toBeNull();
    expect(built.tracts[2]?.solar_opportunity).toBeNull();
  });

  it('counts the nulls per field in missingCounts', () => {
    const tracts = [tract(1, 0, 10), tract(2, 2, null), tract(3, 4, 10)];
    const l2 = [
      feature(poly(square(0.2, 0.2)), { OBJECTID: 1, NEW_SFABVE: 50 }),
      feature(poly(square(2.2, 0.2)), { OBJECTID: 2, NEW_SFABVE: 50 }),
    ];
    const l5 = [feature(poly(square(0.2, 0.2)), { OBJECTID: 1, PERCAP: 1000 })];
    const { built } = run(tracts, { 2: l2, 5: l5 });
    expect(built.missingCounts).toEqual({
      canopy_pct: 1,
      income_per_capita: 2,
      bipoc_pct: 3,
      sfr_share_pct: 1,
      solar_opportunity: 2,
    });
  });
});
