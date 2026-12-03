import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateFeatureCollection } from '@cartolage/skeleton';
import { sunblockScoringModel } from '../scoring-model';
import {
  SUNBLOCK_DATA_LABEL,
  buildDateFromManifest,
  createSunblockAdapter,
  sunblockDataLabel,
} from './sunblock-adapter';
import { toTractItem, tractLabel } from './tract-item';
import type { TractItem, TractProperties } from './tract-item';

const RECOMMENDATIONS = ['Plant trees', 'Rooftop solar', 'Both', 'Built shade', 'Protect canopy'];

const SQUARE: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-111.9, 33.4],
      [-111.895, 33.4],
      [-111.895, 33.405],
      [-111.9, 33.4],
    ],
  ],
};

/** Sample tracts with missing values. Invented data. */
function nullableCollection(): GeoJSON.FeatureCollection<GeoJSON.Polygon, TractProperties> {
  const base = sampleCollection();
  const nullProps = {
    income_per_capita: null,
    bipoc_pct: null,
    canopy_pct: null,
    solar_opportunity: null,
    sfr_share_pct: null,
  };
  base.features.push(
    { type: 'Feature', id: 30, geometry: SQUARE, properties: { tract_id: '50', ...nullProps } },
    // Only % people of color is present.
    {
      type: 'Feature',
      id: 31,
      geometry: SQUARE,
      properties: { tract_id: '51', ...nullProps, bipoc_pct: 55 },
    },
    // Canopy present, solar missing.
    {
      type: 'Feature',
      id: 32,
      geometry: SQUARE,
      properties: { tract_id: '52', ...nullProps, canopy_pct: 10, income_per_capita: 30000 },
    },
    // Solar present, canopy missing.
    {
      type: 'Feature',
      id: 33,
      geometry: SQUARE,
      properties: { tract_id: '53', ...nullProps, solar_opportunity: 60, income_per_capita: 30000 },
    },
  );
  return base;
}

/** Invented sample tracts. Ids are deliberately non-contiguous. */
function sampleCollection(): GeoJSON.FeatureCollection<GeoJSON.Polygon, TractProperties> {
  const rows: Array<[number, string, number, number, number, number]> = [
    // id, tract_id, canopy, income, bipoc, solar
    [3, '17', 5, 18000, 80, 70],
    [8, '22', 30, 60000, 20, 20],
    [11, '31', 12, 25000, 65, 30],
    [20, '40', 2, 70000, 15, 85],
    [21, '41', 18, 40000, 45, 50],
  ];
  return {
    type: 'FeatureCollection',
    features: rows.map(([id, tract, canopy, income, bipoc, solar], i) => ({
      type: 'Feature',
      id,
      properties: {
        tract_id: tract,
        canopy_pct: canopy,
        income_per_capita: income,
        bipoc_pct: bipoc,
        sfr_share_pct: 50,
        solar_opportunity: solar,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-112 + i * 0.01, 33.4],
            [-112 + i * 0.01 + 0.005, 33.4],
            [-112 + i * 0.01 + 0.005, 33.405],
            [-112 + i * 0.01, 33.4],
          ],
        ],
      },
    })),
  };
}

function stubFetch(impl: () => Promise<unknown>): void {
  vi.stubGlobal('fetch', vi.fn(impl));
}

function stubFetchJson(body: unknown): void {
  stubFetch(async () => ({ ok: true, status: 200, json: async () => body }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createSunblockAdapter', () => {
  it('satisfies the adapter contract (attribution, fixture present, valid output)', async () => {
    stubFetchJson(sampleCollection());
    const adapter = createSunblockAdapter(sunblockScoringModel);
    expect(adapter.attribution.trim()).not.toBe('');
    expect(adapter.fixture).toBeTypeOf('function');
    const fc = await adapter.fixture!();
    expect(() => validateFeatureCollection(adapter.id, fc)).not.toThrow();
  });

  it('has no fetch field and declares dataMode live', () => {
    const adapter = createSunblockAdapter(sunblockScoringModel);
    expect(adapter.fetch).toBeUndefined();
    expect('fetch' in adapter).toBe(false);
    expect(adapter.dataMode).toBe('live');
  });

  it('attaches a finite score and exactly one recommendation to every feature, leaving ids unchanged', async () => {
    const source = sampleCollection();
    const originalIds = source.features.map((f) => f.id);
    stubFetchJson(source);
    const fc = await createSunblockAdapter(sunblockScoringModel).fixture!();
    expect(fc.features).toHaveLength(5);
    expect(fc.features.map((f) => f.id)).toEqual(originalIds);
    for (const f of fc.features) {
      const p = f.properties as TractProperties;
      expect(Number.isFinite(p.priority_score)).toBe(true);
      expect(RECOMMENDATIONS).toContain(p.recommendation_type);
      expect(typeof p.recommendation_reason).toBe('string');
      expect(p.recommendation_reason!.length).toBeGreaterThan(0);
    }
  });

  it('rejects when the request fails', async () => {
    stubFetch(async () => ({ ok: false, status: 404, json: async () => ({}) }));
    await expect(createSunblockAdapter(sunblockScoringModel).fixture!()).rejects.toThrow(/404/);
  });

  it('rejects when fetch itself throws', async () => {
    stubFetch(async () => {
      throw new Error('network down');
    });
    await expect(createSunblockAdapter(sunblockScoringModel).fixture!()).rejects.toThrow(/network down/);
  });

  it('rejects on invalid JSON', async () => {
    stubFetch(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    }));
    await expect(createSunblockAdapter(sunblockScoringModel).fixture!()).rejects.toThrow(/parse/);
  });
});

/** Invented manifest in the shape the build script writes. */
const MANIFEST = {
  sources: {
    layer1: { url: 'https://example.invalid/1', retrievedAt: '2026-12-01T18:15:08.723Z' },
    layer2: { url: 'https://example.invalid/2', retrievedAt: '2026-12-01T18:15:08.723Z' },
    pvwatts: { url: 'https://example.invalid/pv', retrievedAt: '2026-12-02T00:30:00.000Z' },
  },
};

/** Answers the tracts file and the manifest by URL. A null manifest answers 404. */
function stubFiles(tracts: unknown, manifest: unknown | null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/data/manifest.json') {
        return manifest === null
          ? { ok: false, status: 404, json: async () => ({}) }
          : { ok: true, status: 200, json: async () => manifest };
      }
      return { ok: true, status: 200, json: async () => tracts };
    }),
  );
}

describe('buildDateFromManifest', () => {
  it('takes the latest retrievedAt among the sources, as a UTC calendar day', () => {
    expect(buildDateFromManifest(MANIFEST)).toBe('2026-12-02');
    expect(buildDateFromManifest({ sources: { a: { retrievedAt: '2026-12-01T23:59:59.000Z' } } })).toBe('2026-12-01');
  });
  it('is undefined without usable dates', () => {
    expect(buildDateFromManifest(null)).toBeUndefined();
    expect(buildDateFromManifest({})).toBeUndefined();
    expect(buildDateFromManifest({ sources: {} })).toBeUndefined();
    expect(buildDateFromManifest({ sources: { a: { retrievedAt: 'not a date' }, b: { retrievedAt: 5 }, c: null } })).toBeUndefined();
    expect(buildDateFromManifest(sampleCollection())).toBeUndefined();
  });
});

describe('sunblockDataLabel', () => {
  it('says real data, a City of Phoenix snapshot, and when it was built', () => {
    expect(sunblockDataLabel('2026-12-01')).toBe('Real data · City of Phoenix snapshot, built 2026-12-01');
    expect(sunblockDataLabel(undefined)).toBe(SUNBLOCK_DATA_LABEL);
  });
});

describe('createSunblockAdapter data label', () => {
  it('declares live mode and a label that names the snapshot and its build date after a load', async () => {
    stubFiles(sampleCollection(), MANIFEST);
    const adapter = createSunblockAdapter(sunblockScoringModel);
    expect(adapter.dataMode).toBe('live');
    expect(typeof adapter.dataLabel).toBe('function');
    // Before any load there is no date to show.
    expect((adapter.dataLabel as () => string | undefined)()).toBe(SUNBLOCK_DATA_LABEL);
    await adapter.fixture!();
    expect((adapter.dataLabel as () => string | undefined)()).toBe(
      'Real data · City of Phoenix snapshot, built 2026-12-02',
    );
  });
  it('keeps the label without a date when the manifest is missing, and still loads the tracts', async () => {
    stubFiles(sampleCollection(), null);
    const adapter = createSunblockAdapter(sunblockScoringModel);
    const fc = await adapter.fixture!();
    expect(fc.features).toHaveLength(5);
    expect((adapter.dataLabel as () => string | undefined)()).toBe(SUNBLOCK_DATA_LABEL);
  });
  it('keeps the label without a date when the manifest request throws', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/data/manifest.json') throw new Error('network down');
        return { ok: true, status: 200, json: async () => sampleCollection() };
      }),
    );
    const adapter = createSunblockAdapter(sunblockScoringModel);
    await adapter.fixture!();
    expect((adapter.dataLabel as () => string | undefined)()).toBe(SUNBLOCK_DATA_LABEL);
  });
});

describe('createSunblockAdapter with missing values', () => {
  const find = (fc: GeoJSON.FeatureCollection, id: number) =>
    fc.features.find((f) => f.id === id)!.properties as TractProperties;

  it('passes nulls through fixture() unchanged', async () => {
    stubFetchJson(nullableCollection());
    const fc = await createSunblockAdapter(sunblockScoringModel).fixture!();
    const p = find(fc, 30);
    expect(p.income_per_capita).toBeNull();
    expect(p.bipoc_pct).toBeNull();
    expect(p.canopy_pct).toBeNull();
    expect(p.solar_opportunity).toBeNull();
    expect(p.sfr_share_pct).toBeNull();
  });

  it('keeps priority_score finite for tracts with at least one present factor', async () => {
    stubFetchJson(nullableCollection());
    const fc = await createSunblockAdapter(sunblockScoringModel).fixture!();
    for (const id of [31, 32, 33]) {
      expect(Number.isFinite(find(fc, id).priority_score)).toBe(true);
    }
  });

  it("gives 'Not enough data' when canopy or solar is missing, with a reason", async () => {
    stubFetchJson(nullableCollection());
    const fc = await createSunblockAdapter(sunblockScoringModel).fixture!();
    for (const id of [30, 31, 32, 33]) {
      const p = find(fc, id);
      expect(p.recommendation_type).toBe('Not enough data');
      expect(p.recommendation_reason!.length).toBeGreaterThan(0);
    }
  });

  it('still gives complete tracts one of the five recommendations', async () => {
    stubFetchJson(nullableCollection());
    const fc = await createSunblockAdapter(sunblockScoringModel).fixture!();
    for (const id of [3, 8, 11, 20, 21]) {
      expect(RECOMMENDATIONS).toContain(find(fc, id).recommendation_type);
    }
  });
});

describe('tract item', () => {
  it('uses String(feature.id) as the item id and "Tract area {tract_id}" as the label', () => {
    const feature = sampleCollection().features[0] as GeoJSON.Feature;
    const item = toTractItem(feature);
    expect(item.id).toBe(String(feature.id));
    expect(item.id).toBe('3');
    expect(tractLabel(item)).toBe('Tract area 17');
  });
});

describe('sunblockScoringModel', () => {
  const byId = (id: string) => sunblockScoringModel.factors.find((f) => f.id === id)!;

  it('has exactly four factors with the stated directions, minmax, and positive default weights', () => {
    expect(sunblockScoringModel.factors).toHaveLength(4);
    expect(byId('income').direction).toBe('lower-is-better');
    expect(byId('bipoc').direction).toBe('higher-is-better');
    expect(byId('canopyGap').direction).toBe('higher-is-better');
    expect(byId('solarOpportunity').direction).toBe('higher-is-better');
    for (const f of sunblockScoringModel.factors) {
      expect(f.normalize).toBe('minmax');
      expect(f.defaultWeight).toBeGreaterThan(0);
    }
  });

  it("labels the % people of color factor with the city 'minority' field note", () => {
    expect(byId('bipoc').label).toBe("% people of color (city 'minority' field)");
  });

  it('yields null for the canopy gap factor when canopy_pct is missing, and a number otherwise', () => {
    const base = toTractItem(sampleCollection().features[0] as GeoJSON.Feature);
    const missing = { ...base, canopy_pct: undefined } as unknown as TractItem;
    expect(byId('canopyGap').value(missing)).toBeNull();
    expect(byId('canopyGap').value(base)).toBe(20);
  });

  it('returns null for a null income, % people of color, solar, or canopy-gap value', () => {
    const base = toTractItem(sampleCollection().features[0] as GeoJSON.Feature);
    const nulled = {
      ...base,
      income_per_capita: null,
      bipoc_pct: null,
      solar_opportunity: null,
      canopy_pct: null,
    } as TractItem;
    expect(byId('income').value(nulled)).toBeNull();
    expect(byId('bipoc').value(nulled)).toBeNull();
    expect(byId('solarOpportunity').value(nulled)).toBeNull();
    expect(byId('canopyGap').value(nulled)).toBeNull();
  });
});
