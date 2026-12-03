import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildCategoricalLegend, buildLegend } from '../layers/legend';
import { createLayerRegistry } from '../layers/registry';
import type { LayerDef, Legend, LegendClass } from '../layers/types';
import { LegendCard } from './LegendCard';
import { layerChipModels, steppedBarSegments } from './legend-card-model';
import { lightTokens, nightMapTokens } from './tokens';
import type { DesignTokens, PaletteName } from './tokens';

// Feature: ui-polish, Property 10: Stepped-bar segments equal the legend model
// **Validates: Requirements 9.1, 9.2, 9.9**

const RUNS = { numRuns: 100 };

type Props = Record<string, unknown>;

function findAll(node: ReactNode, pred: (el: ReactElement<Props>) => boolean, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child as ReactNode, pred, out);
  } else if (isValidElement<Props>(node)) {
    if (pred(node)) out.push(node);
    findAll(node.props.children as ReactNode, pred, out);
  }
  return out;
}

const byType = (type: string) => (el: ReactElement<Props>) => el.type === type;

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return '';
}

// ---- Generators -------------------------------------------------------------------------------

const hexColorArb = fc.integer({ min: 0, max: 0xffffff }).map((n) => `#${n.toString(16).padStart(6, '0')}`);
const labelArb = fc.string({ minLength: 1, maxLength: 24 });
const rangeNumberArb = fc.double({ min: -1e9, max: 1e9, noNaN: true, noDefaultInfinity: true });

const valueClassArb: fc.Arbitrary<LegendClass> = fc
  .record({
    label: labelArb,
    color: hexColorArb,
    min: fc.option(rangeNumberArb, { nil: undefined }),
    max: fc.option(rangeNumberArb, { nil: undefined }),
    explicitFlag: fc.boolean(),
  })
  .map(({ label, color, min, max, explicitFlag }) => ({
    label,
    color,
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(explicitFlag ? { noData: false } : {}),
  }));

const noDataClassArb: fc.Arbitrary<LegendClass> = fc
  .record({ label: labelArb, color: hexColorArb })
  .map(({ label, color }) => ({ label, color, noData: true }));

/** 0-8 value classes with 0-2 "No data" classes inserted at arbitrary positions. */
const legendArb: fc.Arbitrary<Legend> = fc
  .record({
    title: fc.string({ maxLength: 24 }),
    values: fc.array(valueClassArb, { maxLength: 8 }),
    noData: fc.array(fc.tuple(noDataClassArb, fc.nat(100)), { maxLength: 2 }),
  })
  .map(({ title, values, noData }) => {
    const classes: LegendClass[] = [...values];
    for (const [cls, pos] of noData) classes.splice(pos % (classes.length + 1), 0, cls);
    return { title, classes };
  });

// ---- Shared checks ----------------------------------------------------------------------------

function expectSegmentsMatchLegend(legend: Legend): void {
  const segments = steppedBarSegments(legend);
  const valueClasses = legend.classes.filter((c) => c.noData !== true);
  const noDataClasses = legend.classes.filter((c) => c.noData === true);
  const expected = [...valueClasses, ...noDataClasses];

  // One segment per class, indices 0..n-1.
  expect(segments).toHaveLength(legend.classes.length);
  expect(segments.map((s) => s.index)).toEqual(segments.map((_, i) => i));

  // Value classes first in legend order, "No data" classes last; values carried unchanged.
  segments.forEach((seg, i) => {
    const cls = expected[i] as LegendClass;
    expect(seg.label).toBe(cls.label);
    expect(seg.color).toBe(cls.color);
    expect(seg.min).toBe(cls.min);
    expect(seg.max).toBe(cls.max);
    expect(seg.noData).toBe(cls.noData === true);
  });
  const firstNoData = segments.findIndex((s) => s.noData);
  if (firstNoData >= 0) expect(segments.slice(firstNoData).every((s) => s.noData)).toBe(true);
  expect(segments.slice(0, valueClasses.length).every((s) => !s.noData)).toBe(true);

  // The rendered card shows one <li> per segment: visible label, swatch fill = class color.
  const chips = layerChipModels([{ id: 'layer', legend: { title: legend.title } }], 'layer');
  const card = LegendCard({ chips, legend, onSelect: () => undefined });
  expect(card).not.toBeNull();
  const items = findAll(card, byType('li'));
  expect(items).toHaveLength(segments.length);
  items.forEach((li, i) => {
    const seg = segments[i]!;
    expect(textOf(li)).toBe(seg.label);
    const fills = findAll(li, byType('rect')).map((r) => r.props.fill);
    expect(fills).toEqual([seg.color]);
  });
  if (segments.length === 0) expect(findAll(card, byType('ol'))).toHaveLength(0);
}

// ---- Registry-produced legends ----------------------------------------------------------------

const tokenSets: readonly DesignTokens[] = [lightTokens, nightMapTokens];
const tokensArb = fc.constantFrom(...tokenSets);
const paletteNames = Object.keys(lightTokens.palettes) as PaletteName[];

const featureCollection = (values: readonly unknown[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: values.map((v, i) => ({
    type: 'Feature' as const,
    id: i + 1,
    properties: v === undefined ? {} : { p: v },
    geometry: { type: 'Point' as const, coordinates: [-112 + i * 0.001, 33.4] },
  })),
});

/** What the registry reads from a feature: numbers only, everything else is missing. */
const numericOrNull = (values: readonly unknown[]): (number | null)[] =>
  values.map((v) => (typeof v === 'number' ? v : null));

describe('Feature: ui-polish, Property 10: Stepped-bar segments equal the legend model', () => {
  it('segments, order, and rendered card equal any generated legend', () => {
    fc.assert(fc.property(legendArb, expectSegmentsMatchLegend), RUNS);
  });

  it('for choropleth layers, segments equal the registry legend, which equals buildLegend', () => {
    const valueArb = fc.oneof(
      fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }),
      fc.constantFrom<unknown>(null, undefined, Number.NaN, Number.POSITIVE_INFINITY, 'text'),
    );
    fc.assert(
      fc.property(
        tokensArb,
        fc.constantFrom(...paletteNames),
        fc.option(fc.integer({ min: 1, max: 9 }), { nil: undefined }),
        fc.array(valueArb, { maxLength: 40 }),
        (tokens, palette, classes, values) => {
          const def: LayerDef = {
            id: 'l',
            source: 's',
            type: 'choropleth',
            property: 'p',
            palette,
            legend: { title: 'Sample', ...(classes !== undefined ? { classes } : {}) },
          };
          const registry = createLayerRegistry(tokens);
          registry.register(def);
          const legend = registry.legend('l', featureCollection(values));

          // Break logic unchanged: the registry legend is exactly buildLegend's output.
          expect(legend).toEqual(
            buildLegend(def, numericOrNull(values), tokens.palettes[palette], tokens.color.noData),
          );
          expectSegmentsMatchLegend(legend);
          const segments = steppedBarSegments(legend);
          expect(segments.map(({ label, color, min, max }) => ({ label, color, min, max }))).toEqual(
            legend.classes.map(({ label, color, min, max }) => ({ label, color, min, max })),
          );
        },
      ),
      RUNS,
    );
  });

  it('for categorical layers, segments equal the registry legend, which equals buildCategoricalLegend', () => {
    const valueArb = fc.oneof(
      fc.integer({ min: 0, max: 9 }),
      fc.double({ min: -5, max: 12, noNaN: true, noDefaultInfinity: true }),
      fc.constantFrom<unknown>(null, undefined, Number.NaN, 'text'),
    );
    fc.assert(
      fc.property(tokensArb, fc.array(valueArb, { maxLength: 40 }), (tokens, values) => {
        const def: LayerDef = {
          id: 'c',
          source: 's',
          type: 'points',
          property: 'p',
          categorical: true,
          legend: { title: 'Kinds', format: (v) => `Kind ${v}` },
        };
        const registry = createLayerRegistry(tokens);
        registry.register(def);
        const legend = registry.legend('c', featureCollection(values));

        expect(legend).toEqual(
          buildCategoricalLegend(def, numericOrNull(values), tokens.categorical, tokens.color.noData),
        );
        expectSegmentsMatchLegend(legend);
      }),
      RUNS,
    );
  });
});
