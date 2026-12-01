import { describe, expect, it } from 'vitest';
import { initialActiveLayerId, validateConfig } from '@cartolage/skeleton';
import { config, PRIORITY_RANGE } from './config';
import { toTractItem } from './adapters/tract-item';
import type { TractProperties } from './adapters/tract-item';

const byId = (id: string) => {
  const layer = config.layers.find((l) => l.id === id);
  if (!layer) throw new Error(`missing layer ${id}`);
  return layer;
};

const choropleths = () => config.layers.filter((l) => l.type === 'choropleth');

describe('sunblock config', () => {
  it('passes validateConfig and every layer source matches an adapter id', () => {
    expect(() => validateConfig(config)).not.toThrow();
    const ids = new Set(config.adapters.map((a) => a.id));
    for (const l of config.layers) expect(ids.has(l.source)).toBe(true);
  });

  it('has five layers with distinct palettes and four distinct choropleth properties', () => {
    expect(config.layers).toHaveLength(5);
    expect(new Set(config.layers.map((l) => l.palette)).size).toBe(5);
    const cs = choropleths();
    expect(cs).toHaveLength(4);
    const props = cs.map((l) => (l as { property: string }).property);
    expect(new Set(props).size).toBe(4);
  });

  it('uses the required legend titles', () => {
    expect(byId('people-of-color').legend.title).toBe("% people of color (city 'minority' field)");
    const solar = byId('solar-opportunity').legend.title;
    expect(solar).toContain('relative 0-100 index');
  });

  it('priority layer is runtime-value with a fixed 0-100 range', () => {
    const p = byId('priority-score') as { type: string; range?: { min: number; max: number } };
    expect(p.type).toBe('runtime-value');
    expect(p.range).toEqual({ min: 0, max: 100 });
    expect(PRIORITY_RANGE).toEqual({ min: 0, max: 100 });
    // The legend is static config, so it cannot change when data changes.
    expect(JSON.stringify(byId('priority-score').legend)).toBe(
      JSON.stringify({ title: 'Priority score' }),
    );
  });

  it('choropleth layers do not depend on weights', () => {
    for (const l of choropleths()) {
      const keys = Object.keys(l);
      expect(keys.some((k) => /weight|score/i.test(k))).toBe(false);
      expect((l as { property: string }).property).not.toBe('priority_score');
    }
  });

  it('getItemId returns String(feature.id) and getItemLabel returns "Tract area {tract_id}"', () => {
    const feature = {
      type: 'Feature',
      id: 42,
      geometry: { type: 'Point', coordinates: [-112.074, 33.4484] },
      properties: {
        tract_id: '17',
        canopy_pct: 10,
        income_per_capita: 20000,
        bipoc_pct: 50,
        sfr_share_pct: 30,
        solar_opportunity: 60,
      },
    } as GeoJSON.Feature;
    const item = config.toItem(feature);
    expect(item).toEqual(toTractItem(feature));
    expect(config.getItemId(item)).toBe('42');
    expect(config.getItemLabel?.(item)).toBe('Tract area 17');
  });

  it('contains no promoteId', () => {
    expect(JSON.stringify(config)).not.toContain('promoteId');
    expect(Object.keys(config)).not.toContain('promoteId');
    for (const l of config.layers) expect(Object.keys(l)).not.toContain('promoteId');
  });

  it('needs no null-specific LayerDef field on the priority or choropleth layers', () => {
    for (const l of config.layers) {
      for (const k of Object.keys(l)) {
        expect(/null|missing|nodata|no-data/i.test(k)).toBe(false);
      }
    }
    expect(Object.keys(byId('priority-score').legend)).toEqual(['title']);
  });

  it('shows only the priority layer by default', () => {
    const visible = config.layers.filter((l) => l.visibleByDefault === true);
    expect(visible.map((l) => l.id)).toEqual(['priority-score']);
    for (const l of config.layers) {
      if (l.id !== 'priority-score') expect(l.visibleByDefault).toBe(false);
    }
    expect(initialActiveLayerId(config.layers)).toBe('priority-score');
  });

  it("accepts 'Not enough data' as a recommendation_type at the type level", () => {
    const props = {
      tract_id: '1',
      canopy_pct: null,
      income_per_capita: null,
      bipoc_pct: null,
      sfr_share_pct: null,
      solar_opportunity: null,
      recommendation_type: 'Not enough data',
    } satisfies TractProperties;
    expect(props.recommendation_type).toBe('Not enough data');
  });
});
