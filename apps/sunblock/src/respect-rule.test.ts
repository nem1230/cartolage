import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LegendCard,
  defaultOrnaments,
  legendOrnamentFor,
  resolveOrnaments,
  useShellStore,
} from '@cartolage/skeleton';
import type { Contribution, Legend, ScoredItem, ShellTheme } from '@cartolage/skeleton';
import type { TractItem } from './adapters/tract-item';
import { tractLabel } from './adapters/tract-item';
import { config, tractTooltip } from './config';
import { RECOMMENDATION_ICON_KEYS, phaseIcons, recommendationIcons } from './ornaments';
import { AboutDrawer } from './panels/AboutDrawer';
import { buildAboutRows, buildFactorRows } from './panels/about-facts';
import { CitySummaryView } from './panels/CitySummaryPanel';
import { buildSummaryTiles, summarizeCity } from './panels/city-summary';
import { RecommendationBadgeView } from './panels/RecommendationBadge';
import { recommendationLabel } from './panels/recommendation-label';
import { RecommendationPanel } from './panels/RecommendationPanel';
import { NO_DATA_TEXT, ZERO_POINTS_TEXT } from './panels/score-receipt';
import { ShortlistPanel } from './panels/ShortlistPanel';
import { COMPARISON_DEFS, buildComparisonBars, relationText } from './panels/tract-comparison';
import type { ComparisonRelation } from './panels/tract-comparison';
import { canopyGapOf } from './recommendation/canopy-gap';
import { recommendFor, reasonFor, reasonForMissing } from './recommendation/recommend';
import type { RecommendationResult } from './recommendation/recommend';
import { sunblockScoringModel } from './scoring-model';

/**
 * ui-polish task 13.9 (Req 16.9, 25.8), the Respect rule: spooky decorates the tool, never
 * residents or neighborhoods.
 *
 *  - No skull or bone icon inside or next to an income or % people of color value.
 *  - No themed words, deficit labels, or causal claims in tract, recommendation, or demographic text.
 *  - Icons decorate; the text label always carries the meaning.
 */

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ---------------------------------------------------------------------------------------------
// Word lists and scanner
// ---------------------------------------------------------------------------------------------

/** Themed words that must not describe a tract, a recommendation, or a demographic value. */
const THEMED_WORDS: readonly RegExp[] = [
  /\bdead\b/i,
  /\bhaunted\b/i,
  /\bdying\b/i,
  /\bcursed?\b/i,
  /\bgraveyards?\b/i,
  /\bskulls?\b/i,
  /\bbones?\b/i,
  /\bcrossbones\b/i,
  /\bboneyards?\b/i,
  /\bghosts?\b/i,
  /\bspooky\b/i,
  /\bcreepy\b/i,
  /\bzombies?\b/i,
  /\bdoom(ed)?\b/i,
];

/** Deficit labels. Wording stays asset-based. */
const DEFICIT_WORDS: readonly RegExp[] = [
  /\bpoor(ly)?\b/i,
  /\bblighted\b/i,
  /\bdeprived\b/i,
  /\bdeficient\b/i,
  /\bproblem (neighborhoods?|areas?|tracts?)\b/i,
  /\bslums?\b/i,
  /\bghettos?\b/i,
  /\bdistressed\b/i,
  /\bunderprivileged\b/i,
];

/** Causal claims. Scores describe where the data shows opportunity, not why differences exist. */
const CAUSAL_PHRASES: readonly RegExp[] = [
  /\bbecause\b/i,
  /\bcaus(e|es|ed|ing)\b/i,
  /\bdue to\b/i,
  /\bleads? to\b/i,
  /\bled to\b/i,
  /\bresults? in\b/i,
  /\bresulting in\b/i,
  /\bas a result of\b/i,
];

const ALL_BANNED: readonly RegExp[] = [...THEMED_WORDS, ...DEFICIT_WORDS, ...CAUSAL_PHRASES];

/** Returns the source of each banned pattern the text matches; empty when clean. */
function bannedIn(text: string, patterns: readonly RegExp[] = ALL_BANNED): string[] {
  return patterns.filter((p) => p.test(text)).map((p) => p.source);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** What a reader sees or hears: markup without SVG, plus aria-label and title attribute values. */
function visibleText(html: string): string {
  const withoutSvg = html.replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ');
  const labels = [...withoutSvg.matchAll(/\s(?:aria-label|title|alt)="([^"]*)"/g)].map((m) => m[1] ?? '');
  const text = withoutSvg.replace(/<[^>]*>/g, ' ');
  return decodeEntities([text, ...labels].join(' ')).replace(/\s+/g, ' ').trim();
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('wording scanner', () => {
  it('flags themed words, deficit labels, and causal claims', () => {
    expect(bannedIn('a haunted tract')).toHaveLength(1);
    expect(bannedIn('Dying canopy')).toHaveLength(1);
    expect(bannedIn('skull beside income')).toHaveLength(1);
    expect(bannedIn('a poor neighborhood')).toHaveLength(1);
    expect(bannedIn('a blighted block')).toHaveLength(1);
    expect(bannedIn('low canopy because of income')).toHaveLength(1);
    expect(bannedIn('caused by race')).toHaveLength(1);
    expect(bannedIn('this leads to heat')).toHaveLength(1);
  });

  it('passes the neutral wording the app uses', () => {
    for (const ok of [
      'Phase 1',
      'Plant trees',
      'Protect existing canopy',
      'Not enough data',
      'Tract area 12',
      'Higher than the city average',
      'Canopy gap 12.0 pts is at or above the citywide median (8.0)',
    ]) {
      expect(bannedIn(ok), ok).toEqual([]);
    }
  });

  it('reads visible text and accessible names, not SVG internals', () => {
    const html = '<p aria-label="Label A"><span><svg><path d="M0 0"/></svg>Text &amp; more</span></p>';
    expect(visibleText(html)).toBe('Text & more Label A');
  });
});

// ---------------------------------------------------------------------------------------------
// Generators and fixtures (invented data only)
// ---------------------------------------------------------------------------------------------

const pctArb = fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null });
const incomeArb = fc.option(fc.double({ min: 0, max: 300000, noNaN: true }), { nil: null });

const tractsArb = fc
  .array(
    fc.record({
      canopy_pct: pctArb,
      income_per_capita: incomeArb,
      bipoc_pct: pctArb,
      sfr_share_pct: pctArb,
      solar_opportunity: pctArb,
      priority_score: fc.double({ min: 0, max: 100, noNaN: true }),
    }),
    { minLength: 1, maxLength: 8 },
  )
  .map((rows) => withRecommendations(rows.map((r, i) => ({ ...r, id: String(i + 1), tract_id: String(100 + i) }))));

function withRecommendations(tracts: TractItem[]): TractItem[] {
  const recs = recommendFor(
    tracts.map((t) => ({
      id: t.id,
      canopyGap: t.canopy_pct == null ? null : canopyGapOf(t.canopy_pct),
      solarOpportunity: t.solar_opportunity ?? null,
    })),
  );
  return tracts.map((t) => {
    const r = recs.get(t.id);
    return r === undefined ? t : { ...t, recommendation_type: r.type, recommendation_reason: r.reason };
  });
}

function contributions(points: readonly number[]): Contribution[] {
  return sunblockScoringModel.factors.map((f, i) => ({
    factorId: f.id,
    raw: 1,
    normalized: 0.5,
    weight: 1,
    effectiveWeight: 0.25,
    points: points[i] ?? 0,
    missing: false,
  }));
}

function scored(item: TractItem, points: readonly number[] = [10, 10, 10, 10]): ScoredItem<TractItem> {
  const score = points.reduce((a, b) => a + b, 0);
  return { item, id: item.id, score, rank: 1, contributions: contributions(points) };
}

function tract(id: string, over: Partial<TractItem> = {}): TractItem {
  return {
    id,
    tract_id: id,
    canopy_pct: 12,
    income_per_capita: 21000,
    bipoc_pct: 48,
    sfr_share_pct: 55,
    solar_opportunity: 70,
    priority_score: 52,
    recommendation_type: 'Plant trees',
    recommendation_reason: 'Sample reason text.',
    ...over,
  };
}

const RECOMMENDATION_TYPES: readonly (RecommendationResult | undefined)[] = [
  'Plant trees',
  'Rooftop solar',
  'Both',
  'Built shade',
  'Protect canopy',
  'Not enough data',
  undefined,
];

const originalTheme = useShellStore.getState().theme;
afterEach(() => useShellStore.getState().setTheme(originalTheme));

/** Renders the Tract_Card panel under a Theme. The store drives the badge icon. */
function renderCard(theme: ShellTheme, selected: ScoredItem<TractItem>, all: readonly TractItem[]): string {
  useShellStore.getState().setTheme(theme);
  return renderToStaticMarkup(
    createElement(RecommendationPanel, { selected, items: all.map((t) => scored(t)) }),
  );
}

// ---------------------------------------------------------------------------------------------
// (1) No skull or bone beside a demographic value
// ---------------------------------------------------------------------------------------------

/** The badge is the only place a themed icon sits in the Tract_Card. */
const BADGE = /<p class="sb-rec-badge">[\s\S]*?<\/p>/;

describe('no skull or bone beside income or % people of color values', () => {
  const all = [tract('1'), tract('2', { income_per_capita: 54000, bipoc_pct: 20 })];

  it.each(THEMES)('draws no ornament outside the badge in the Tract_Card in %s', (theme) => {
    for (const type of RECOMMENDATION_TYPES) {
      const sel = tract('1', { recommendation_type: type });
      const html = renderCard(theme, scored(sel), [sel, all[1]!]);
      const rest = html.replace(BADGE, '');
      expect(rest).not.toMatch(/<svg|cl-ornament|data-ornament-role/);
    }
  });

  it.each(THEMES)('keeps comparison bars and receipt rows for income and % people of color plain text in %s', (theme) => {
    const html = renderCard(theme, scored(all[0]!), all);
    const items = html.match(/<li class="sb-compare-item">[\s\S]*?<\/li>/g) ?? [];
    expect(items).toHaveLength(COMPARISON_DEFS.length);
    for (const item of items) {
      expect(item).not.toMatch(/<svg|<img|cl-ornament/);
      for (const m of item.matchAll(/class="sb-compare-value">([^<]*)</g)) {
        expect(m[1]).toMatch(/^(\$[\d,]+|[\d.]+%|[\d.]+ of 100|No data)$/);
      }
    }
    const incomeAndBipoc = items.filter((i) => /Per-capita income|people of color/.test(i));
    expect(incomeAndBipoc).toHaveLength(2);

    for (const row of html.match(/<li class="sb-receipt-row [^"]*">[\s\S]*?<\/li>/g) ?? []) {
      expect(row).not.toMatch(/<svg|<img|cl-ornament/);
    }
  });

  it.each(THEMES)('renders the City_Summary tiles without any ornament in %s', (theme) => {
    useShellStore.getState().setTheme(theme);
    for (const tracts of [[], all]) {
      for (const targetPct of [undefined, 30]) {
        const html = renderToStaticMarkup(
          createElement(CitySummaryView, targetPct === undefined ? { tracts } : { tracts, targetPct }),
        );
        expect(html).not.toMatch(/<svg|<img|cl-ornament/);
      }
    }
  });

  it('renders the demographic legends without ornaments beside titles or values', () => {
    const demographic = config.layers.filter((l) => l.id === 'per-capita-income' || l.id === 'people-of-color');
    expect(demographic).toHaveLength(2);
    for (const layer of demographic) {
      const legend: Legend = {
        title: layer.legend.title,
        classes: [
          { label: 'Low to mid', color: '#2c4a7a' },
          { label: 'Mid to high', color: '#7a8a9a' },
          { label: 'No data', color: '#cccccc', noData: true },
        ],
      };
      const chips = config.layers.map((l) => ({ id: l.id, label: l.legend.title, pressed: l.id === layer.id }));
      for (const theme of THEMES) {
        const ornament = legendOrnamentFor(layer, resolveOrnaments(theme, config.ornaments).legendSegment);
        const html = renderToStaticMarkup(
          createElement(LegendCard, { chips, legend, onSelect: () => undefined, ornament }),
        );
        expect(html).not.toMatch(/cl-ornament|data-ornament-role/);
      }
      const html = renderToStaticMarkup(createElement(LegendCard, { chips, legend, onSelect: () => undefined }));
      expect(html).not.toMatch(/cl-ornament|data-ornament-role/);
      expect(html).toMatch(/<h2 [^>]*>[^<]+<\/h2>/);
    }
  });

  it.each(THEMES)('passes no legend ornament for the demographic layers, only for the others, in %s', (theme) => {
    const resolved = resolveOrnaments(theme, config.ornaments).legendSegment;
    expect(resolved).toBeDefined();
    const demographic = ['per-capita-income', 'people-of-color'];
    for (const layer of config.layers) {
      const ornament = legendOrnamentFor(layer, resolved);
      if (demographic.includes(layer.id)) expect(ornament, layer.id).toBeUndefined();
      else expect(ornament, layer.id).toBe(resolved);
    }
  });

  it.each(THEMES)('uses only the generic no-data hatch role for demographic layers in %s', (theme) => {
    const resolved = resolveOrnaments(theme, config.ornaments);
    expect(resolved.noDataHatch).toBe(defaultOrnaments[theme].noDataHatch);
    expect(config.ornaments?.[theme]?.noDataHatch).toBeUndefined();
    expect(bannedIn(resolved.noDataHatch.svg, THEMED_WORDS)).toEqual([]);
  });

  it('keeps demographic layers on non-alarm palettes', () => {
    const palette = (id: string): string | undefined => config.layers.find((l) => l.id === id)?.palette;
    expect(palette('per-capita-income')).toBe('blues');
    expect(palette('people-of-color')).toBe('cividis');
  });

  it('has no skull or bone word in the icon source files', () => {
    for (const rel of ['./ornaments.ts', './panels/PhaseIcon.tsx', './panels/RecommendationBadge.tsx']) {
      expect(bannedIn(read(rel), [/skull/i, /bone/i]), rel).toEqual([]);
    }
  });

  describe('stylesheet', () => {
    const css = stripComments(read('./index.css'));
    // Keyframes are removed first so their steps do not read as top-level rules.
    const withoutKeyframes = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    const rules = [...withoutKeyframes.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selectors: (m[1] ?? '').split(',').map((s) => s.trim()).filter((s) => s !== ''),
      body: m[2] ?? '',
    }));
    const SHAPING = /clip-path|mask(-image)?\s*:|content\s*:|url\(|background-image/;

    it('parses rules', () => {
      expect(rules.length).toBeGreaterThan(20);
      expect(rules.some((r) => r.selectors.some((s) => s.includes('.sb-receipt-seg')))).toBe(true);
    });

    it('applies the bone clip-path only to the receipt factor segments', () => {
      const clipped = rules.filter((r) => /clip-path/.test(r.body));
      expect(clipped.length).toBeGreaterThan(0);
      for (const r of clipped) {
        for (const s of r.selectors) expect(s, s).toMatch(/\.sb-receipt-seg\b/);
      }
    });

    it('draws no shapes or images on value, comparison, summary, or legend elements', () => {
      const valueSelector = /sb-compare|sb-city-summary|sb-receipt-row|sb-receipt-score|sb-tract-card-title|cl-legend/;
      const touching = rules.filter((r) => r.selectors.some((s) => valueSelector.test(s)));
      expect(touching.length).toBeGreaterThan(0);
      for (const r of touching) {
        expect(r.body, r.selectors.join(', ')).not.toMatch(SHAPING);
        expect(bannedIn(r.selectors.join(' ') + r.body, [/skull/i, /bone/i])).toEqual([]);
      }
    });

    it('has no skull anywhere in the stylesheet', () => {
      expect(css).not.toMatch(/skull/i);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// (2) and (4) Wording: no themed copy, deficit labels, or causal claims
// ---------------------------------------------------------------------------------------------

const RELATIONS: readonly ComparisonRelation[] = ['higher', 'lower', 'about the same', 'no-data'];

/** Every string the text builders produce for these tracts. */
function textsFor(tracts: readonly TractItem[]): string[] {
  const out: string[] = [];
  for (const t of tracts) {
    out.push(tractLabel(t), tractTooltip(t), t.recommendation_reason ?? '', recommendationLabel(t.recommendation_type));
    for (const bar of buildComparisonBars(t, tracts)) {
      out.push(bar.label, bar.tractText, bar.cityText, relationText(bar.relation));
    }
  }
  const summary = summarizeCity(tracts);
  for (const options of [{}, { targetPct: 30 }]) {
    for (const tile of buildSummaryTiles(summarizeCity(tracts, options), options)) {
      out.push(tile.label, tile.value, tile.note ?? '');
    }
  }
  out.push(String(summary.count));
  return out.filter((s) => s !== '');
}

describe('app wording is respectful, asset-based, and free of themed words', () => {
  const manifest = {
    sources: { layer1: { url: 'https://example.test/layer1', retrievedAt: '2026-01-01' } },
    assumptions: {
      canopyShadeFactor: 0.5,
      targetCanopyPercentage: { value: 30, source: 'Invented source' },
      kWhPerKw: { value: 1500 },
    },
    missingCounts: { canopy_pct: 3, income_per_capita: 1 },
    joinObjectIdAgreement: { layer2: 10 },
    missingValueRule: 'Missing values stay missing.',
  };

  it('keeps static labels clean', () => {
    const strings: string[] = [
      ...COMPARISON_DEFS.map((d) => d.label),
      ...RELATIONS.map((r) => relationText(r)),
      ...sunblockScoringModel.factors.map((f) => f.label),
      ...config.layers.map((l) => l.legend.title),
      ...RECOMMENDATION_ICON_KEYS,
      ...RECOMMENDATION_TYPES.map((t) => recommendationLabel(t)),
      ...config.collection.bucketLabels,
      NO_DATA_TEXT,
      ZERO_POINTS_TEXT,
      config.title,
      config.demoBannerText,
      reasonForMissing(['canopy_pct', 'solar_opportunity']),
      reasonFor({ canopyGap: 12, solarOpportunity: 40 }, { canopyGap: 8, solarOpportunity: 50 }),
      ...[null, manifest].flatMap((m) => buildAboutRows(m).flatMap((r) => [r.label, r.value])),
      ...buildFactorRows(sunblockScoringModel.factors).flatMap((r) => [r.label, r.value]),
    ];
    expect(strings.length).toBeGreaterThan(30);
    for (const s of strings) expect(bannedIn(s), s).toEqual([]);
  });

  it('keeps the string literals and JSX text in app panels and builders clean', () => {
    const files = [
      './config.ts',
      './scoring-model.ts',
      './adapters/tract-item.ts',
      './recommendation/recommend.ts',
      './panels/AboutDrawer.tsx',
      './panels/about-facts.ts',
      './panels/CitySummaryPanel.tsx',
      './panels/city-summary.ts',
      './panels/RecommendationBadge.tsx',
      './panels/RecommendationPanel.tsx',
      './panels/ShortlistPanel.tsx',
      './panels/score-receipt.ts',
      './panels/TractCard.tsx',
      './panels/tract-comparison.ts',
    ];
    for (const rel of files) {
      expect(bannedIn(stripComments(read(rel))), rel).toEqual([]);
    }
  });

  it('keeps the About the data drawer text clean', () => {
    // The drawer renders its body only when opened, so its source text is scanned directly.
    const source = stripComments(read('./panels/AboutDrawer.tsx'));
    expect(source).toContain('Limitations');
    expect(bannedIn(source)).toEqual([]);
    expect(typeof AboutDrawer).toBe('function');
  });

  it('keeps every string the text builders produce clean, for any set of tracts', () => {
    fc.assert(
      fc.property(tractsArb, (tracts) => {
        for (const text of textsFor(tracts)) {
          if (bannedIn(text).length > 0) return false;
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('keeps recommendation reasons asset-based and descriptive, for any set of tracts', () => {
    fc.assert(
      fc.property(tractsArb, (tracts) => {
        for (const t of tracts) {
          const reason = t.recommendation_reason ?? '';
          if (reason === '') return false;
          if (bannedIn(reason, [...DEFICIT_WORDS, ...CAUSAL_PHRASES, ...THEMED_WORDS]).length > 0) return false;
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it.each(THEMES)('renders a clean Tract_Card for any tract in %s', (theme) => {
    fc.assert(
      fc.property(
        tractsArb,
        fc.array(fc.integer({ min: 0, max: 25 }), { minLength: 4, maxLength: 4 }),
        (tracts, points) => {
          const html = renderCard(theme, scored(tracts[0]!, points), tracts);
          return bannedIn(visibleText(html)).length === 0 && !/NaN|undefined|Infinity/.test(html);
        },
      ),
      { numRuns: 30 },
    );
  });

  it.each(THEMES)('renders a clean City_Summary for any tracts in %s', (theme) => {
    useShellStore.getState().setTheme(theme);
    fc.assert(
      fc.property(tractsArb, (tracts) => {
        const html = renderToStaticMarkup(createElement(CitySummaryView, { tracts }));
        return bannedIn(visibleText(html)).length === 0;
      }),
      { numRuns: 30 },
    );
  });

  it('renders clean shortlist phase labels in both Themes', () => {
    for (const theme of THEMES) {
      useShellStore.getState().setTheme(theme);
      const html = renderToStaticMarkup(createElement(ShortlistPanel, { selected: null, items: [] }));
      const text = visibleText(html);
      expect(bannedIn(text), text).toEqual([]);
      for (const n of [1, 2, 3]) expect(text).toContain(`Phase ${n}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// (3) Themed icon SVG markup
// ---------------------------------------------------------------------------------------------

describe('themed icon SVG markup', () => {
  const icons: { name: string; svg: string }[] = THEMES.flatMap((theme) => [
    ...RECOMMENDATION_ICON_KEYS.map((k) => ({ name: `${theme} ${k}`, svg: recommendationIcons[theme][k] })),
    ...([1, 2, 3] as const).map((n) => ({ name: `${theme} phase ${n}`, svg: phaseIcons[theme][n] })),
  ]);

  it('covers every recommendation and phase icon in both Themes', () => {
    expect(icons).toHaveLength(2 * (RECOMMENDATION_ICON_KEYS.length + 3));
  });

  it.each(icons)('$name carries no text, labels, ids, classes, or banned words', ({ svg }) => {
    expect(svg).not.toMatch(/<text|<title|<desc|<tspan|aria-|\sid=|\sclass=|\sdata-|\sname=/i);
    expect(visibleText(svg.replace(/<svg\b[\s\S]*<\/svg>/i, ''))).toBe('');
    expect(svg.replace(/<[^>]*>/g, '').trim()).toBe('');
    expect(bannedIn(svg, [...THEMED_WORDS, ...DEFICIT_WORDS, ...CAUSAL_PHRASES])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// (5) Icons never replace text labels
// ---------------------------------------------------------------------------------------------

describe('every themed icon is accompanied by its unchanged text label', () => {
  const ICON_SPAN = /<span class="cl-ornament[^"]*"[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg><\/span>/g;

  it.each(THEMES)('shows the label beside the badge icon for any tract in %s', (theme) => {
    fc.assert(
      fc.property(fc.constantFrom(...RECOMMENDATION_TYPES), (type) => {
        const html = renderToStaticMarkup(createElement(RecommendationBadgeView, { type, theme }));
        const label = recommendationLabel(type);
        const spans = html.match(ICON_SPAN) ?? [];
        return (
          spans.length === 1 &&
          html.includes(`<strong class="sb-rec-badge-label">${label}</strong>`) &&
          visibleText(html) === label
        );
      }),
    );
  });

  it.each(THEMES)('keeps the label in the Tract_Card badge in %s', (theme) => {
    for (const type of RECOMMENDATION_TYPES) {
      const sel = tract('1', { recommendation_type: type });
      const html = renderCard(theme, scored(sel), [sel]);
      const badge = html.match(BADGE)?.[0] ?? '';
      expect(badge).toContain(`<strong class="sb-rec-badge-label">${recommendationLabel(type)}</strong>`);
      expect(html.match(ICON_SPAN) ?? []).toHaveLength(1);
    }
  });

  it.each(THEMES)('keeps "Phase N" text beside each phase icon in %s', (theme) => {
    useShellStore.getState().setTheme(theme);
    const html = renderToStaticMarkup(createElement(ShortlistPanel, { selected: null, items: [] }));
    const headings = html.match(/<h3 class="cl-subheading sb-phase-heading">[\s\S]*?<\/h3>/g) ?? [];
    expect(headings).toHaveLength(3);
    headings.forEach((h, i) => {
      expect(h.match(ICON_SPAN) ?? []).toHaveLength(1);
      expect(h.endsWith(`</span>Phase ${i + 1}</h3>`)).toBe(true);
      expect(visibleText(h)).toBe(`Phase ${i + 1}`);
    });
  });
});
