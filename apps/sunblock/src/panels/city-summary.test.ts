import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import config from '../config';
import type { TractItem } from '../adapters/tract-item';
import { CitySummaryView } from './CitySummaryPanel';
import { buildSummaryTiles, formatBelowTarget, formatMedianCanopy, summarizeCity } from './city-summary';

function tract(id: string, canopy: number | null): TractItem {
  return {
    id,
    tract_id: id,
    canopy_pct: canopy,
    income_per_capita: null,
    bipoc_pct: null,
    sfr_share_pct: null,
    solar_opportunity: null,
  };
}

const render = (tracts: TractItem[], targetPct?: number): string =>
  renderToStaticMarkup(createElement(CitySummaryView, targetPct === undefined ? { tracts } : { tracts, targetPct }));

describe('summarizeCity', () => {
  it('computes count, median, and excluded count', () => {
    const s = summarizeCity([{ canopy_pct: 10 }, { canopy_pct: 30 }, { canopy_pct: 20 }, { canopy_pct: null }]);
    expect(s).toEqual({ count: 4, medianCanopyPct: 20, belowTargetPct: null, excludedCount: 1 });
  });

  it('averages the two middle values for an even count', () => {
    expect(summarizeCity([{ canopy_pct: 10 }, { canopy_pct: 15 }]).medianCanopyPct).toBe(12.5);
  });

  it('treats NaN, Infinity, and undefined like null', () => {
    const s = summarizeCity([
      { canopy_pct: Number.NaN },
      { canopy_pct: Number.POSITIVE_INFINITY },
      {},
      { canopy_pct: 8 },
    ]);
    expect(s).toEqual({ count: 4, medianCanopyPct: 8, belowTargetPct: null, excludedCount: 3 });
  });

  it('reports no median for empty and all-null input', () => {
    expect(summarizeCity([])).toEqual({ count: 0, medianCanopyPct: null, belowTargetPct: null, excludedCount: 0 });
    expect(summarizeCity([{ canopy_pct: null }], { targetPct: 40 })).toEqual({
      count: 1,
      medianCanopyPct: null,
      belowTargetPct: null,
      excludedCount: 1,
    });
  });

  it('computes the below-target share with a strict comparison when a target is supplied', () => {
    const tracts = [{ canopy_pct: 10 }, { canopy_pct: 40 }, { canopy_pct: 50 }, { canopy_pct: 5 }, { canopy_pct: null }];
    expect(summarizeCity(tracts, { targetPct: 40 }).belowTargetPct).toBe(50);
  });

  it('ignores a non-finite target', () => {
    expect(summarizeCity([{ canopy_pct: 10 }], { targetPct: Number.NaN }).belowTargetPct).toBeNull();
  });

  it('does not mutate its input', () => {
    const tracts = [{ canopy_pct: 3 }, { canopy_pct: 1 }, { canopy_pct: 2 }];
    summarizeCity(tracts);
    expect(tracts.map((t) => t.canopy_pct)).toEqual([3, 1, 2]);
  });
});

describe('formatting', () => {
  it('rounds the median to one decimal with a percent sign', () => {
    expect(formatMedianCanopy(12.34)).toBe('12.3%');
    expect(formatMedianCanopy(20)).toBe('20.0%');
  });

  it('rounds the below-target share to a whole percent', () => {
    expect(formatBelowTarget(33.333)).toBe('33%');
    expect(formatBelowTarget(66.67)).toBe('67%');
  });
});

describe('buildSummaryTiles', () => {
  it('has no target tile when no target is supplied', () => {
    const tiles = buildSummaryTiles(summarizeCity([{ canopy_pct: 10 }]));
    expect(tiles.map((t) => t.id)).toEqual(['count', 'median-canopy']);
  });

  it('adds a labelled below-target tile when a target is supplied', () => {
    const options = { targetPct: 40 };
    const tiles = buildSummaryTiles(summarizeCity([{ canopy_pct: 10 }, { canopy_pct: 60 }], options), options);
    const tile = tiles.find((t) => t.id === 'below-target');
    expect(tile?.value).toBe('50%');
    expect(tile?.note).toBe('City of Phoenix Tree and Shade Master Plan goal');
  });
});

describe('CitySummaryView', () => {
  it('shows count, median, and excluded count', () => {
    const html = render([tract('1', 10), tract('2', 31), tract('3', null)]);
    expect(html).toContain('Scored tracts');
    expect(html).toMatch(/sb-city-summary-value">3</);
    expect(html).toContain('20.5%');
    expect(html).toContain('Tracts without canopy data');
    expect(html).toMatch(/sb-city-summary-value">1</);
  });

  it('shows no target wording or placeholder without a target', () => {
    const html = render([tract('1', 10), tract('2', 31)]);
    expect(html).not.toMatch(/below|goal|master plan|target/i);
  });

  it('shows the below-target share only when a target is passed', () => {
    const html = render([tract('1', 10), tract('2', 31)], 20);
    expect(html).toContain('Tracts below 20% canopy');
    expect(html).toContain('50%');
    expect(html).toContain('City of Phoenix Tree and Shade Master Plan goal');
  });

  it('shows "No canopy data" and never NaN, Infinity, or 0% when all canopy is null', () => {
    const html = render([tract('1', null), tract('2', null)], 35);
    expect(html).toContain('No canopy data');
    expect(html).not.toMatch(/NaN|Infinity|(^|\D)0%/);
    expect(html).toMatch(/sb-city-summary-value">2</);
  });

  it('shows an empty note for no tracts', () => {
    const html = render([]);
    expect(html).toContain('No tracts are scored yet.');
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it('uses no inline styles and no themed words', () => {
    const html = render([tract('1', 10), tract('2', null)], 20);
    expect(html).not.toContain('style=');
    expect(html).not.toMatch(/dead|haunted|dying|cursed|graveyard|deficit|cause/i);
  });
});

describe('config', () => {
  it('registers the City summary panel', () => {
    expect(config.panels?.['City summary']).toBeTypeOf('function');
  });
});
