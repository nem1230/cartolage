import { describe, expect, it } from 'vitest';
import {
  initialActiveLayerId,
  resolvePanels,
  resolveSections,
  resolveThemeTokens,
  validateConfig,
} from '@cartolage/skeleton';
import { config, PRIORITY_RANGE, tractTooltip } from './config';
import { AboutDrawer } from './panels/AboutDrawer';
import { CitySummaryPanel } from './panels/CitySummaryPanel';
import { RecommendationPanel } from './panels/RecommendationPanel';
import { ShortlistPanel } from './panels/ShortlistPanel';
import { THEME_BY_MODE } from './theme-override';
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

  it('opts the demographic layers out of the legend ornament and keeps it on the others', () => {
    expect(byId('per-capita-income').legendOrnament).toBe(false);
    expect(byId('people-of-color').legendOrnament).toBe(false);
    for (const id of ['priority-score', 'tree-canopy', 'solar-opportunity']) {
      expect(byId(id).legendOrnament).not.toBe(false);
    }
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

  it('sets the shade-teal accent per Theme through themeByMode', () => {
    expect(config.themeByMode).toBe(THEME_BY_MODE);
    expect(resolveThemeTokens('light', config).color.accent).toBe('#0f6c73');
    expect(resolveThemeTokens('night', config).color.accent).toBe('#5fd0cf');
  });

  it('assigns palettes: priority warmSand, canopy greens, income blues, people of color cividis, solar oranges', () => {
    expect(byId('priority-score').palette).toBe('warmSand');
    expect(byId('tree-canopy').palette).toBe('greens');
    expect(byId('per-capita-income').palette).toBe('blues');
    expect(byId('people-of-color').palette).toBe('cividis');
    expect(byId('solar-opportunity').palette).toBe('oranges');
    const greens = config.layers.filter((l) => l.palette === 'greens');
    expect(greens.map((l) => l.id)).toEqual(['tree-canopy']);
  });

  it('tooltip shows the tract label with the score, text only', () => {
    const base = {
      id: '1',
      tract_id: '17',
      canopy_pct: 10,
      income_per_capita: 20000,
      bipoc_pct: 50,
      sfr_share_pct: 30,
      solar_opportunity: 60,
    };
    expect(config.getItemTooltip?.({ ...base, priority_score: 72.456 })).toBe(
      'Tract area 17: priority score 72.5',
    );
    expect(tractTooltip(base)).toBe('Tract area 17');
    const text = tractTooltip({ ...base, priority_score: 0 });
    expect(text).toBe('Tract area 17: priority score 0.0');
    expect(text).not.toMatch(/20000|50|income|color|dead|haunted|dying/i);
  });
});

describe('sunblock side-panel layout', () => {
  const sections = () => resolveSections(config);

  it('leads with the recommendation and keeps the planned order and sentence-case titles', () => {
    expect(sections().map((s) => s.title)).toEqual([
      'Recommendation',
      'Ranking',
      'City summary',
      'Why ranked',
      'Shortlist',
      'About the data',
    ]);
    expect(sections().map((s) => s.cardId)).toEqual([
      'app-recommendation',
      'ranking',
      'app-City summary',
      'why',
      'app-shortlist',
      'app-about',
    ]);
    for (const s of sections()) expect(s.title).toMatch(/^[A-Z][^A-Z]*$/);
  });

  it('hides the built-in Weights section (the sliders live in the recommendation card)', () => {
    expect(sections().some((s) => s.id === 'weights')).toBe(false);
    expect(config.layout?.hide).toEqual(['weights']);
  });
  it('starts Why ranked collapsed (About has its own toggle)', () => {
    expect(sections().filter((s) => s.defaultCollapsed).map((s) => s.id)).toEqual(['why']);
  });

  it('wires the panel components and gives no panel a visibility rule', () => {
    const panels = Object.fromEntries(resolvePanels(config).map((p) => [p.id, p.component]));
    expect(panels).toEqual({
      'City summary': CitySummaryPanel,
      recommendation: RecommendationPanel,
      shortlist: ShortlistPanel,
      about: AboutDrawer,
    });
    expect(sections().every((s) => s.kind === 'builtin' || s.visible === undefined)).toBe(true);
  });
});
