import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateFeatureCollection } from '@cartolage/skeleton';
import { sunblockScoringModel } from '../scoring-model';
import { createSunblockAdapter } from './sunblock-adapter';
import { toTractItem, tractLabel } from './tract-item';
import type { TractItem, TractProperties } from './tract-item';

const RECOMMENDATIONS = ['Plant trees', 'Rooftop solar', 'Both', 'Built shade', 'Protect canopy'];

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
});
