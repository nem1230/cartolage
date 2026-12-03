import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Contribution, ScoredItem } from '@cartolage/skeleton';
import type { TractItem } from '../adapters/tract-item';
import { RecommendationPanel } from './RecommendationPanel';
import { recommendationLabel } from './recommendation-label';
import { ShortlistPanel } from './ShortlistPanel';
import { buildReceipt, formatPoints, rowText } from './score-receipt';
import { buildComparisonBar, buildComparisonBars, cityMean, COMPARISON_DEFS } from './tract-comparison';

function tract(id: string, over: Partial<TractItem> = {}): TractItem {
  return {
    id,
    tract_id: id,
    canopy_pct: 10,
    income_per_capita: 20000,
    bipoc_pct: 40,
    sfr_share_pct: 50,
    solar_opportunity: 60,
    priority_score: 50,
    recommendation_type: 'Plant trees',
    recommendation_reason: 'Sample reason text.',
    ...over,
  };
}

function contribution(factorId: string, points: number, missing = false): Contribution {
  return {
    factorId,
    raw: missing ? null : 1,
    normalized: missing ? null : points / 25,
    weight: 1,
    effectiveWeight: 0.25,
    points,
    missing,
  };
}

function scored(item: TractItem, score: number, contributions: Contribution[]): ScoredItem<TractItem> {
  return { item, id: item.id, score, rank: 1, contributions };
}

const FACTORS = ['income', 'bipoc', 'canopyGap', 'solarOpportunity'];
const labelOf = (id: string): string => id.toUpperCase();

describe('buildReceipt', () => {
  it('draws one segment per factor with points, in factor order, widths = points / score', () => {
    const r = buildReceipt(
      40,
      [contribution('income', 10), contribution('bipoc', 0), contribution('canopyGap', 20), contribution('solarOpportunity', 10)],
      labelOf,
    );
    expect(r.isZero).toBe(false);
    expect(r.segments.map((s) => s.factorId)).toEqual(['income', 'canopyGap', 'solarOpportunity']);
    expect(r.segments.map((s) => s.widthFraction)).toEqual([0.25, 0.5, 0.25]);
    expect(r.rows.map((x) => x.status)).toEqual(['segment', 'zero', 'segment', 'segment']);
    expect(rowText(r.rows[1]!)).toBe('0 points');
  });

  it('lists a missing factor as "No data" with no segment', () => {
    const r = buildReceipt(25, [contribution('income', 25), contribution('bipoc', 0, true)], labelOf);
    expect(r.segments).toHaveLength(1);
    expect(rowText(r.rows[1]!)).toBe('No data');
  });

  it('replaces the bar with "0 points" for a zero, negative, or NaN score', () => {
    for (const score of [0, -3, Number.NaN]) {
      const r = buildReceipt(score, [contribution('income', 5)], labelOf);
      expect(r.isZero).toBe(true);
      expect(r.segments).toEqual([]);
      expect(r.score).toBe(0);
    }
  });

  it('ignores negative and NaN points', () => {
    const r = buildReceipt(10, [contribution('income', -2), contribution('bipoc', Number.NaN), contribution('canopyGap', 10)], labelOf);
    expect(r.segments.map((s) => s.factorId)).toEqual(['canopyGap']);
    expect(formatPoints(Number.NaN)).toBe('0.0');
  });
});

describe('tract comparison', () => {
  it('takes the mean over tracts that have a value and ignores null and NaN', () => {
    expect(cityMean([10, null, 20, Number.NaN, undefined])).toBe(15);
    expect(cityMean([null, undefined])).toBeNull();
    expect(cityMean([])).toBeNull();
  });

  it('shows "No data" for a missing tract value and keeps the city average', () => {
    const def = COMPARISON_DEFS.find((d) => d.id === 'canopy')!;
    const bar = buildComparisonBar(def, null, 12.34);
    expect(bar.tractText).toBe('No data');
    expect(bar.cityText).toBe('12.3%');
    expect(bar.tractFraction).toBe(0);
    expect(bar.relation).toBe('no-data');
  });

  it('formats units and keeps fractions in [0, 1]', () => {
    const tracts = [tract('1', { income_per_capita: 10000 }), tract('2', { income_per_capita: 30000 })];
    const bars = buildComparisonBars(tracts[0]!, tracts);
    const income = bars.find((b) => b.id === 'income')!;
    expect(income.tractText).toBe('$10,000');
    expect(income.cityText).toBe('$20,000');
    expect(income.relation).toBe('lower');
    for (const b of bars) {
      for (const f of [b.tractFraction, b.cityFraction]) {
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('recommendationLabel', () => {
  it('maps each type to its label and null to "Not enough data"', () => {
    expect(recommendationLabel('Protect canopy')).toBe('Protect existing canopy');
    expect(recommendationLabel('Both')).toBe('Both');
    expect(recommendationLabel(undefined)).toBe('Not enough data');
    expect(recommendationLabel('Not enough data')).toBe('Not enough data');
  });
});

describe('RecommendationPanel (Tract_Card)', () => {
  const a = tract('1');
  const b = tract('2', { canopy_pct: 30, income_per_capita: 40000 });
  const sel = scored(a, 40, [
    contribution('income', 10),
    contribution('bipoc', 0),
    contribution('canopyGap', 20),
    contribution('solarOpportunity', 10),
  ]);
  const html = renderToStaticMarkup(
    createElement(RecommendationPanel, { selected: sel, items: [sel, scored(b, 20, [])] }),
  );

  it('opens with the badge, reason, score, and a stacked bar of three segments', () => {
    expect(html.indexOf('Plant trees')).toBeGreaterThan(-1);
    expect(html).toContain('Sample reason text.');
    expect(html).toContain('40.0');
    expect(html.match(/class="sb-receipt-seg /g)).toHaveLength(3);
    expect(html).toContain('width:25.000%');
    expect(html).toContain('width:50.000%');
    expect(html.indexOf('sb-receipt')).toBeLessThan(html.indexOf('sb-compare'));
  });

  it('labels every factor row with text and shows "0 points" for the zero factor', () => {
    expect(html).toContain('Per-capita income');
    expect(html).toContain('10.0 points');
    expect(html).toContain('20.0 points');
    expect(html).toContain('0 points');
  });

  it('renders an inline decorative icon next to the badge text', () => {
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it('shows tract and city average values with units', () => {
    expect(html).toContain('This tract');
    expect(html).toContain('City average');
    expect(html).toContain('10.0%');
    expect(html).toContain('20.0%');
  });

  it('renders for a tract with no recommendation, no data, and a zero score', () => {
    const empty = tract('3', {
      recommendation_type: undefined,
      recommendation_reason: undefined,
      canopy_pct: null,
      income_per_capita: null,
      bipoc_pct: null,
      solar_opportunity: null,
    });
    const s = scored(empty, 0, FACTORS.map((f) => contribution(f, 0, true)));
    const out = renderToStaticMarkup(createElement(RecommendationPanel, { selected: s, items: [s] }));
    expect(out).toContain('Not enough data');
    expect(out).toContain('sb-receipt-zero');
    expect(out).toContain('No data');
    expect(out).not.toMatch(/NaN|undefined|null|Infinity/);
  });

  it('keeps the empty state when nothing is selected', () => {
    const out = renderToStaticMarkup(createElement(RecommendationPanel, { selected: null, items: [] }));
    expect(out).toContain(
      'Select a tract on the map or in the ranking to see its recommendation and score breakdown.',
    );
  });

  it('adds no heading that repeats the "Recommendation" card title, and keeps the region name', () => {
    const empty = renderToStaticMarkup(createElement(RecommendationPanel, { selected: null, items: [] }));
    const s = scored(tract('1'), 50, FACTORS.map((f) => contribution(f, 10)));
    const filled = renderToStaticMarkup(createElement(RecommendationPanel, { selected: s, items: [s] }));
    for (const html of [empty, filled]) {
      expect(html).not.toMatch(/<h[1-6][^>]*>Recommendation<\/h[1-6]>/);
      expect(html).toContain('aria-label="Recommendation"');
    }
  });
});

describe('ShortlistPanel heading', () => {
  it('adds no heading that repeats the "Shortlist" card title, and keeps the region name', () => {
    const html = renderToStaticMarkup(createElement(ShortlistPanel, { selected: null, items: [] }));
    expect(html).not.toMatch(/<h[1-6][^>]*>Shortlist<\/h[1-6]>/);
    expect(html).toContain('aria-label="Shortlist"');
    // The phase sub-headings stay.
    expect(html).toContain('Phase 1');
  });
});
