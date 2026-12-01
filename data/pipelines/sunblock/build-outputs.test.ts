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
  buildTracts,
  validateNoNaN,
  validateNoDuplicateIds,
  assignFeatureIds,
  validateFeatureIds,
  buildManifest,
  main,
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
const pt = (props: Record<string, number>, x: number) => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'Point', coordinates: [x, 0.5] },
});

const okJson = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

// Layer 1: tracts 9, 10, 100 as squares at x 0-1, 2-3, 4-5.
const layer1 = [poly(9, 20, 0, 1), poly(10, 0, 2, 3), poly(100, 40, 4, 5)];

interface Opts {
  layer2?: unknown[];
  layer4?: unknown[];
  layer5?: unknown[];
  pvwattsOk?: boolean;
}

function makeFetch(opts: Opts = {}) {
  const calls: string[] = [];
  const features: Record<number, unknown[]> = {
    1: layer1,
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
      pt({ PERCAP: 1 }, 99), // outside every tract: excluded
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
});

describe('buildTracts', () => {
  const join = (entries: [number, unknown][], excludedCount: number, objectIdAgreement: number) => ({
    byTractIndex: new Map(entries),
    excludedCount,
    objectIdAgreement,
  });

  it('defaults sfr_share_pct to 0, clamps it, and sums counts', () => {
    const l1 = [poly(1, 10, 0, 1), poly(2, 10, 2, 3)];
    const result = buildTracts({
      layer1Features: l1,
      joinsByLayer: {
        2: join([[0, pt({ NEW_SFABVE: 140 }, 0.5)]], 1, 0),
        4: join(
          [
            [0, pt({ QMINORITY: 10 }, 0.5)],
            [1, pt({ QMINORITY: 20 }, 2.5)],
          ],
          2,
          1,
        ),
        5: join(
          [
            [0, pt({ PERCAP: 100 }, 0.5)],
            [1, pt({ PERCAP: 200 }, 2.5)],
          ],
          3,
          2,
        ),
      },
      fieldMap: FIELD_MAP,
      canopyShadeFactor: 0.5,
    });
    expect(result.tracts[0].sfr_share_pct).toBe(100);
    expect(result.tracts[0].solar_opportunity).toBeCloseTo(100 * (1 - 0.5 * 0.1), 10);
    expect(result.tracts[1].sfr_share_pct).toBe(0);
    expect(result.excludedFeatureCount).toBe(6);
    expect(result.objectIdAgreement).toBe(3);
  });

  it('leaves missing layer 4/5 data undefined-ish so validateNoNaN stops the run', () => {
    const l1 = [poly(7, 10, 0, 1)];
    const { tracts } = buildTracts({
      layer1Features: l1,
      joinsByLayer: { 2: join([], 0, 0), 4: join([], 0, 0), 5: join([], 0, 0) },
      fieldMap: FIELD_MAP,
      canopyShadeFactor: 0.5,
    });
    expect(() => validateNoNaN(tracts)).toThrow(NaNFieldError);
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
  it('records sources, assumptions, and counts', () => {
    const src = { url: 'u', retrievedAt: 't' };
    const m = buildManifest({
      sources: { layer1: src, layer2: src, layer4: src, layer5: src, pvwatts: src },
      canopyShadeFactor: 0.5,
      targetCanopyPercentage: 25,
      kWhPerKw: 1800,
      tractCount: 3,
      excludedFeatureCount: 1,
      joinObjectIdAgreement: 2,
    });
    expect(Object.keys(m.sources).sort()).toEqual(['layer1', 'layer2', 'layer4', 'layer5', 'pvwatts']);
    expect(m.assumptions.canopyShadeFactor).toBe(0.5);
    expect(m.assumptions.targetCanopyPercentage.value).toBe(25);
    expect(m.assumptions.targetCanopyPercentage.source).toBeTruthy();
    expect(m.assumptions.kWhPerKw).toEqual({ value: 1800, unit: expect.any(String) });
    expect(m.tractCount).toBe(3);
    expect(m.excludedFeatureCount).toBe(1);
    expect(m.joinObjectIdAgreement).toBe(2);
    expect(typeof m.missingLayer2Rule).toBe('string');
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
    expect(fc.features[2].properties.sfr_share_pct).toBe(0); // no layer 2 feature

    const manifest = JSON.parse(written.get('/mem/out/manifest.json') as string);
    expect(manifest.tractCount).toBe(3);
    expect(manifest.excludedFeatureCount).toBe(1);
    expect(manifest.assumptions.kWhPerKw.value).toBe(1800);
    expect(manifest.sources.layer1.retrievedAt).toBe('2026-01-02T03:04:05.000Z');
  });

  it('writes nothing when PVWatts fails', async () => {
    const { deps, written } = makeDeps({ pvwattsOk: false });
    await expect(main(deps)).rejects.toThrow(PvwattsCallError);
    expect(written.size).toBe(0);
  });

  it('writes nothing when a tract has no layer 4 data', async () => {
    const { deps, written } = makeDeps({
      layer4: [{ type: 'Feature', properties: { QMINORITY: 30 }, geometry: { type: 'Point', coordinates: [0.5, 0.5] } }],
    });
    await expect(main(deps)).rejects.toThrow(NaNFieldError);
    expect(written.size).toBe(0);
  });
});
