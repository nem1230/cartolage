// Example tests for build.mjs formula, validation, ids, and main(). Invented data only; fetch and writer are mocked.
import { describe, expect, it } from 'vitest';
// @ts-expect-error build.mjs is plain ESM JavaScript outside every tsconfig.
import * as build from './build.mjs';

const {
  BASE_URL,
  PVWATTS_URL,
  FIELD_MAP,
  computeSolarOpportunity,
  clampPercent,
  toNullableNumber,
  buildTracts,
  computeTractPoints,
  joinTractsToLayer,
  validateNoNaN,
  validateNoDuplicateIds,
  assignFeatureIds,
  validateFeatureIds,
  buildManifest,
  main,
  MISSING_VALUE_RULE,
  InvalidObjectIdError,
  InvalidFeatureIdError,
  NaNFieldError,
  DuplicateTractIdError,
  PvwattsCallError,
} = build;

type Ring = number[][];
const square = (x0: number, y0: number, x1: number, y1: number): Ring => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];
const poly = (objectId: number, canopy: number, x0: number, x1: number) => ({
  type: 'Feature',
  properties: { OBJECTID: objectId, TREE_PCT_N: canopy },
  geometry: { type: 'Polygon', coordinates: [square(x0, 0, x1, 1)] },
});
// Joined layers are polygons; the build joins by the Tract's interior point, so a square around x counts.
const pt = (props: Record<string, number>, x: number) => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'Polygon', coordinates: [square(Math.floor(x), 0, Math.floor(x) + 1, 1)] },
});

const okJson = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

// Layer 1: tracts 9, 10, 100 as squares at x 0-1, 2-3, 4-5.
const layer1 = [poly(9, 20, 0, 1), poly(10, 0, 2, 3), poly(100, 40, 4, 5)];

interface Opts {
  layer2?: unknown[];
  layer4?: unknown[];
  layer5?: unknown[];
  layer1?: unknown[];
  pvwattsOk?: boolean;
}

function makeFetch(opts: Opts = {}) {
  const calls: string[] = [];
  const features: Record<number, unknown[]> = {
    1: opts.layer1 ?? layer1,
    2: opts.layer2 ?? [
      pt({ NEW_SFABVE: 60 }, 0.5),
      pt({ NEW_SFABVE: 140 }, 2.5),
      // tract 100 has no layer 2 feature
    ],
    4: opts.layer4 ?? [
      pt({ QMINORITY: 30 }, 0.5),
      pt({ QMINORITY: 50 }, 2.5),
      pt({ QMINORITY: 70 }, 4.5),
    ],
    5: opts.layer5 ?? [
      pt({ PERCAP: 20000 }, 0.5),
      pt({ PERCAP: 30000 }, 2.5),
      pt({ PERCAP: 40000 }, 4.5),
      pt({ PERCAP: 1 }, 99), // outside every tract: never matched
    ],
  };
  const fieldNames: Record<number, string[]> = {
    1: ['OBJECTID', 'TREE_PCT_N'],
    2: ['NEW_SFABVE'],
    4: ['QMINORITY'],
    5: ['PERCAP'],
  };
  const fetchImpl = async (url: string) => {
    calls.push(url);
    if (url.startsWith(PVWATTS_URL)) {
      return opts.pvwattsOk === false
        ? ({ ok: false, status: 500, json: async () => ({}) } as unknown as Response)
        : okJson({ outputs: { ac_annual: 1800 } });
    }
    const m = /\/(\d+)(\?f=pjson|\/query)/.exec(url);
    if (!m) throw new Error(`unexpected url ${url}`);
    const id = Number(m[1]);
    if (m[2] === '?f=pjson') return okJson({ fields: fieldNames[id].map((name) => ({ name })) });
    return okJson({ type: 'FeatureCollection', features: features[id] });
  };
  return { fetchImpl, calls };
}

function makeDeps(opts: Opts = {}) {
  const written = new Map<string, string>();
  const { fetchImpl, calls } = makeFetch(opts);
  const deps = {
    fetchImpl,
    writeFile: async (path: string, text: string) => {
      written.set(path, text);
    },
    env: {} as Record<string, string>,
    now: () => new Date('2026-01-02T03:04:05.000Z'),
    log: () => undefined,
    outDir: '/mem/out',
  };
  return { deps, written, calls };
}

describe('computeSolarOpportunity and clampPercent', () => {
  it('computes the worked example', () => {
    expect(
      computeSolarOpportunity({ sfrSharePct: 60, canopyFraction: 0.2, canopyShadeFactor: 0.5 }),
    ).toBeCloseTo(54, 10);
  });
  it('clamps at the boundaries and outside them', () => {
    expect(clampPercent(0)).toBe(0);
    expect(clampPercent(100)).toBe(100);
    expect(clampPercent(-5)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(Number.isNaN(clampPercent(Number.NaN))).toBe(true);
  });
  it('passes null through clampPercent and never clamps it to 0', () => {
    expect(clampPercent(null)).toBeNull();
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(-5)).toBe(0);
  });
  it('returns null solar opportunity when sfr share or canopy is null', () => {
    expect(
      computeSolarOpportunity({ sfrSharePct: null, canopyFraction: 0.2, canopyShadeFactor: 0.5 }),
    ).toBeNull();
    expect(
      computeSolarOpportunity({ sfrSharePct: 60, canopyFraction: null, canopyShadeFactor: 0.5 }),
    ).toBeNull();
  });
  it('toNullableNumber keeps finite numbers and nulls everything else', () => {
    expect(toNullableNumber(0)).toBe(0);
    expect(toNullableNumber(12.5)).toBe(12.5);
    for (const v of [null, undefined, 'x', '5', Number.NaN, Infinity]) {
      expect(toNullableNumber(v)).toBeNull();
    }
  });
});

describe('buildTracts', () => {
  const run = (l1: unknown[], l2: unknown[], l4: unknown[], l5: unknown[]) => {
    const tractPoints = computeTractPoints(l1);
    const matchesByLayer = {
      2: joinTractsToLayer(l1, tractPoints, l2).matches,
      4: joinTractsToLayer(l1, tractPoints, l4).matches,
      5: joinTractsToLayer(l1, tractPoints, l5).matches,
    };
    return buildTracts({
      layer1Features: l1,
      tractPoints,
      matchesByLayer,
      fieldMap: FIELD_MAP,
      canopyShadeFactor: 0.5,
    });
  };

  it('clamps non-null values, computes solar, and leaves unmatched tracts null', () => {
    const l1 = [poly(1, 10, 0, 1), poly(2, 10, 2, 3)];
    const result = run(
      l1,
      [pt({ NEW_SFABVE: 140 }, 0.5)],
      [pt({ QMINORITY: 10 }, 0.5), pt({ QMINORITY: 20 }, 2.5)],
      [pt({ PERCAP: 100 }, 0.5), pt({ PERCAP: 200 }, 2.5)],
    );
    expect(result.tracts[0].sfr_share_pct).toBe(100);
    expect(result.tracts[0].solar_opportunity).toBeCloseTo(100 * (1 - 0.5 * 0.1), 10);
    expect(result.tracts[1].sfr_share_pct).toBeNull();
    expect(result.tracts[1].solar_opportunity).toBeNull();
    expect(result.missingCounts).toEqual({
      canopy_pct: 0,
      income_per_capita: 0,
      bipoc_pct: 0,
      sfr_share_pct: 1,
      solar_opportunity: 1,
    });
    expect(result.joinObjectIdAgreement).toEqual({ layer2: 0, layer4: 0, layer5: 0 });
  });

  it('gives null fields for a tract with no layer 2, 4, or 5 match and validateNoNaN accepts it', () => {
    const { tracts, missingCounts } = run([poly(7, 10, 0, 1)], [], [], []);
    expect(tracts[0]).toMatchObject({
      tract_id: '7',
      canopy_pct: 10,
      income_per_capita: null,
      bipoc_pct: null,
      sfr_share_pct: null,
      solar_opportunity: null,
    });
    expect(missingCounts.income_per_capita).toBe(1);
    expect(() => validateNoNaN(tracts)).not.toThrow();
  });

  it('treats null and non-numeric source values as null, not 0', () => {
    const l2 = [{ ...pt({}, 0.5), properties: { NEW_SFABVE: 'n/a' } }];
    const l4 = [{ ...pt({}, 0.5), properties: { QMINORITY: null } }];
    const { tracts } = run([poly(7, 10, 0, 1)], l2, l4, []);
    expect(tracts[0].sfr_share_pct).toBeNull();
    expect(tracts[0].bipoc_pct).toBeNull();
  });

  it('counts OBJECTID agreement per layer', () => {
    const l1 = [poly(1, 10, 0, 1)];
    const result = run(
      l1,
      [{ ...pt({ NEW_SFABVE: 5 }, 0.5), properties: { OBJECTID: 1, NEW_SFABVE: 5 } }],
      [],
      [],
    );
    expect(result.joinObjectIdAgreement).toEqual({ layer2: 1, layer4: 0, layer5: 0 });
  });
});

describe('validateNoNaN and validateNoDuplicateIds', () => {
  const good = {
    tract_id: '1',
    canopy_pct: 1,
    income_per_capita: 1,
    bipoc_pct: 1,
    sfr_share_pct: 1,
    solar_opportunity: 1,
  };
  it('names the tract and field for NaN', () => {
    expect(() => validateNoNaN([{ ...good, tract_id: '42', bipoc_pct: Number.NaN }])).toThrow(
      /Tract 42.*bipoc_pct/,
    );
  });
  it('accepts null in numeric fields', () => {
    expect(() =>
      validateNoNaN([{ ...good, income_per_capita: null, solar_opportunity: null }]),
    ).not.toThrow();
  });
  it('rejects a null tract_id and a null Feature.id, naming the field', () => {
    expect(() => validateNoNaN([{ ...good, tract_id: null }])).toThrow(/tract_id/);
    expect(() => validateNoNaN([{ ...good, tract_id: '5', id: null }])).toThrow(/Tract 5.*"id"/);
    expect(() => validateNoNaN([{ ...good, tract_id: null }])).toThrow(NaNFieldError);
  });
  it('names the duplicate id', () => {
    expect(() => validateNoDuplicateIds([good, { ...good }])).toThrow(DuplicateTractIdError);
    expect(() => validateNoDuplicateIds([good, { ...good }])).toThrow(/"1"/);
  });
});

describe('assignFeatureIds and validateFeatureIds', () => {
  it('assigns 1..N in numeric order regardless of input order', () => {
    const out = assignFeatureIds([{ tract_id: '100' }, { tract_id: '9' }, { tract_id: '10' }]);
    expect(out.map((t: { tract_id: string; id: number }) => [t.tract_id, t.id])).toEqual([
      ['9', 1],
      ['10', 2],
      ['100', 3],
    ]);
  });
  it.each(['abc', '', '1.5', '07'])('throws InvalidObjectIdError for %j', (value) => {
    expect(() => assignFeatureIds([{ tract_id: value }])).toThrow(InvalidObjectIdError);
    expect(() => assignFeatureIds([{ tract_id: value }])).toThrow(
      new RegExp(value === '' ? '""' : `"${value}"`),
    );
  });
  it('accepts unique positive integers', () => {
    expect(() => validateFeatureIds([{ id: 1 }, { id: 2 }])).not.toThrow();
  });
  it.each([
    ['duplicate', [{ id: 1 }, { id: 1 }]],
    ['zero', [{ id: 0 }]],
    ['negative', [{ id: -1 }]],
    ['fractional', [{ id: 1.5 }]],
    ['non-numeric', [{ id: 'x' }]],
  ])('throws for %s ids', (_name, tracts) => {
    expect(() => validateFeatureIds(tracts)).toThrow(InvalidFeatureIdError);
  });
});

describe('buildManifest', () => {
  it('records sources, assumptions, join agreement, and missing counts', () => {
    const src = { url: 'u', retrievedAt: 't' };
    const missingCounts = {
      canopy_pct: 0,
      income_per_capita: 1,
      bipoc_pct: 2,
      sfr_share_pct: 3,
      solar_opportunity: 3,
    };
    const m = buildManifest({
      sources: { layer1: src, layer2: src, layer4: src, layer5: src, pvwatts: src },
      canopyShadeFactor: 0.5,
      targetCanopyPercentage: 25,
      kWhPerKw: 1800,
      tractCount: 3,
      joinObjectIdAgreement: { layer2: 2, layer4: 3, layer5: 1 },
      missingCounts,
    });
    expect(Object.keys(m.sources).sort()).toEqual(['layer1', 'layer2', 'layer4', 'layer5', 'pvwatts']);
    expect(m.assumptions.canopyShadeFactor).toBe(0.5);
    expect(m.assumptions.targetCanopyPercentage.value).toBe(25);
    expect(m.assumptions.targetCanopyPercentage.source).toBeTruthy();
    expect(m.assumptions.kWhPerKw).toEqual({ value: 1800, unit: expect.any(String) });
    expect(m.tractCount).toBe(3);
    expect(m.joinObjectIdAgreement).toEqual({ layer2: 2, layer4: 3, layer5: 1 });
    expect(m.missingCounts).toEqual(missingCounts);
    expect(m.missingValueRule).toBe(MISSING_VALUE_RULE);
    expect(typeof m.missingValueRule).toBe('string');
    expect('excludedFeatureCount' in m).toBe(false);
    expect('missingLayer2Rule' in m).toBe(false);
  });
});

describe('main()', () => {
  it('writes both files with integer ids, unchanged coordinates, and a full manifest', async () => {
    const { deps, written, calls } = makeDeps();
    await main(deps);
    expect([...written.keys()].sort()).toEqual(['/mem/out/manifest.json', '/mem/out/tracts.geojson']);
    expect(calls.every((u) => u.startsWith(BASE_URL) || u.startsWith(PVWATTS_URL))).toBe(true);

    const fc = JSON.parse(written.get('/mem/out/tracts.geojson') as string);
    expect(fc.features.map((f: { id: number }) => f.id)).toEqual([1, 2, 3]);
    expect(fc.features.map((f: { properties: { tract_id: string } }) => f.properties.tract_id)).toEqual([
      '9',
      '10',
      '100',
    ]);
    expect(fc.features[0].geometry.coordinates).toEqual([square(0, 0, 1, 1)]);
    expect(fc.features[1].properties.sfr_share_pct).toBe(100); // 140 clamped
    expect(fc.features[2].properties.sfr_share_pct).toBeNull(); // no layer 2 feature
    expect(fc.features[2].properties.solar_opportunity).toBeNull();
    expect(fc.features[0].properties.solar_opportunity).toBeCloseTo(54, 10); // worked number

    const manifest = JSON.parse(written.get('/mem/out/manifest.json') as string);
    expect(manifest.tractCount).toBe(3);
    expect('excludedFeatureCount' in manifest).toBe(false);
    expect('missingLayer2Rule' in manifest).toBe(false);
    expect(manifest.missingCounts).toEqual({
      canopy_pct: 0,
      income_per_capita: 0,
      bipoc_pct: 0,
      sfr_share_pct: 1,
      solar_opportunity: 1,
    });
    expect(Object.keys(manifest.joinObjectIdAgreement).sort()).toEqual(['layer2', 'layer4', 'layer5']);
    expect(manifest.missingValueRule).toBe(MISSING_VALUE_RULE);
    expect(manifest.assumptions.kWhPerKw.value).toBe(1800);
    expect(manifest.sources.layer1.retrievedAt).toBe('2026-01-02T03:04:05.000Z');
  });

  it('writes nothing when PVWatts fails', async () => {
    const { deps, written } = makeDeps({ pvwattsOk: false });
    await expect(main(deps)).rejects.toThrow(PvwattsCallError);
    expect(written.size).toBe(0);
  });

  it('writes both files with null fields when tracts have no layer 4 or 5 match', async () => {
    const { deps, written } = makeDeps({
      layer4: [pt({ QMINORITY: 30 }, 0.5)],
      layer5: [],
    });
    await main(deps);
    expect(written.size).toBe(2);
    const text = written.get('/mem/out/tracts.geojson') as string;
    expect(text).not.toMatch(/NaN/);
    expect(text).toContain('"bipoc_pct":null');
    expect(text).toContain('"income_per_capita":null');
    const fc = JSON.parse(text);
    expect(fc.features[0].properties.bipoc_pct).toBe(30);
    expect(fc.features[1].properties.bipoc_pct).toBeNull();
    expect(fc.features[1].properties.income_per_capita).toBeNull();
    const manifest = JSON.parse(written.get('/mem/out/manifest.json') as string);
    expect(manifest.missingCounts.bipoc_pct).toBe(2);
    expect(manifest.missingCounts.income_per_capita).toBe(3);
  });

  it('turns a non-finite source value into null instead of NaN', async () => {
    const { deps, written } = makeDeps({ layer1: [poly(9, Number.NaN, 0, 1)] });
    await main(deps);
    const text = written.get('/mem/out/tracts.geojson') as string;
    expect(text).not.toMatch(/NaN/);
    expect(JSON.parse(text).features[0].properties.canopy_pct).toBeNull();
  });

  it('writes nothing when a tract has no OBJECTID', async () => {
    const noId = { ...poly(9, 20, 0, 1), properties: { TREE_PCT_N: 20 } };
    const { deps, written } = makeDeps({ layer1: [noId] });
    await expect(main(deps)).rejects.toThrow(/tract_id/);
    expect(written.size).toBe(0);
  });
});
