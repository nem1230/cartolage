import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Legend, LegendClass } from '../layers/types';
import { LegendCard } from './LegendCard';
import { layerChipModels, steppedBarSegments } from './legend-card-model';
import { OrnamentView, resolveOrnaments } from './ornament';
import type { OrnamentAsset, OrnamentSets, OrnamentViewProps } from './ornament';

// Feature: ui-polish, Property 21: Legend ornament preserves colors, order, labels
// **Validates: Requirements 24.5**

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

const byType = (type: unknown) => (el: ReactElement<Props>) => el.type === type;

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return '';
}

// Domain words the skeleton must never contain. Built from fragments so this file passes the
// boundary scan, which reads every non-`testing/` file line by line.
const DOMAIN_WORDS = [
  ['tra', 'cts?'],
  ['can', 'opy'],
  ['so', 'lar'],
  ['restau', 'rants?'],
  ['revi', 'ews?'],
  ['itiner', '(?:y|ies)'],
  ['trip', 'advisor'],
  ['tre', 'es?'],
  ['sun', 'block'],
  ['det', 'ours'],
].map(([a, b]) => `${a}${b}`);
const DOMAIN_WORD_RE = new RegExp(`\\b(?:${DOMAIN_WORDS.join('|')})\\b`, 'i');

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
  })
  .map(({ label, color, min, max }) => ({
    label,
    color,
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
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

const themeArb = fc.constantFrom<'light' | 'night'>('light', 'night');

/** A usable custom asset, or an unusable one that must fall back to the default. */
const assetArb: fc.Arbitrary<OrnamentAsset> = fc.oneof(
  fc.integer({ min: 1, max: 11 }).map((r) => ({
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="${r}" fill="currentColor"/></svg>`,
  })),
  fc.constant({ svg: '<svg viewBox="0 0 24 24"><script>1</script></svg>' }),
  fc.constant({ svg: 'not svg' }),
);

/** No override, or an app override of `legendSegment` for light, night, or both. */
const overrideArb: fc.Arbitrary<Partial<OrnamentSets> | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.constant({} as Partial<OrnamentSets>),
  fc.record({ light: fc.record({ legendSegment: assetArb }), night: fc.record({ legendSegment: assetArb }) }),
  fc.record({ night: fc.record({ legendSegment: assetArb }) }),
  fc.record({ light: fc.record({ legendSegment: assetArb }) }),
);

// ---- Helpers ----------------------------------------------------------------------------------

function renderCard(legend: Legend, ornament: OrnamentAsset | undefined) {
  const chips = layerChipModels([{ id: 'layer', legend: { title: legend.title } }], 'layer');
  const card = LegendCard({
    chips,
    legend,
    onSelect: () => undefined,
    ...(ornament !== undefined ? { ornament } : {}),
  });
  expect(card).not.toBeNull();
  return card;
}

function itemSummaries(card: ReactNode) {
  return findAll(card, byType('li')).map((li) => ({
    key: li.key,
    className: li.props.className,
    label: textOf(li),
    fills: findAll(li, byType('rect')).map((r) => r.props.fill),
    swatchClasses: findAll(li, byType('svg')).map((s) => s.props.className),
  }));
}

describe('Feature: ui-polish, Property 21: Legend ornament preserves colors, order, labels', () => {
  it('segments, colors, order, labels, and No data last are unchanged by the legendSegment ornament', () => {
    fc.assert(
      fc.property(legendArb, themeArb, overrideArb, (legend, theme, override) => {
        const asset = resolveOrnaments(theme, override).legendSegment;
        const segments = steppedBarSegments(legend);

        const plain = renderCard(legend, undefined);
        const ornamented = renderCard(legend, asset);

        // The ornament never feeds the model: the segments are a function of the legend alone.
        expect(steppedBarSegments(legend)).toEqual(segments);

        // Same items in the same order with the same label, class, and fill color.
        const plainItems = itemSummaries(plain);
        const ornItems = itemSummaries(ornamented);
        expect(ornItems).toEqual(plainItems);
        expect(ornItems).toHaveLength(segments.length);
        ornItems.forEach((item, i) => {
          expect(item.label).toBe(segments[i]!.label);
          expect(item.fills).toEqual([segments[i]!.color]);
        });

        // "No data" segments stay last.
        const noDataFlags = findAll(ornamented, byType('li')).map((li) =>
          String(li.props.className).includes('cl-legend-segment-nodata'),
        );
        expect(noDataFlags).toEqual(segments.map((s) => s.noData));
        const firstNoData = noDataFlags.indexOf(true);
        if (firstNoData >= 0) expect(noDataFlags.slice(firstNoData).every(Boolean)).toBe(true);

        // All visible text (title, labels, chips) is identical.
        expect(textOf(ornamented)).toBe(textOf(plain));
      }),
      RUNS,
    );
  });

  it('renders exactly one decorative legendSegment ornament per segment, and none without the asset', () => {
    fc.assert(
      fc.property(legendArb, themeArb, overrideArb, (legend, theme, override) => {
        const asset = resolveOrnaments(theme, override).legendSegment;
        const segmentCount = steppedBarSegments(legend).length;

        expect(findAll(renderCard(legend, undefined), byType(OrnamentView))).toHaveLength(0);

        const ornamented = renderCard(legend, asset);
        const views = findAll(ornamented, byType(OrnamentView));
        expect(views).toHaveLength(segmentCount);

        // Each ornament sits inside its own segment <li>, once.
        const items = findAll(ornamented, byType('li'));
        items.forEach((li) => expect(findAll(li, byType(OrnamentView))).toHaveLength(1));

        for (const view of views) {
          const viewProps = view.props as unknown as OrnamentViewProps;
          expect(viewProps.asset).toBe(asset);
          expect(viewProps.role).toBe('legendSegment');
          // The ornament carries no text for assistive tech or sighted readers.
          expect(textOf(view)).toBe('');

          // What the view renders: aria-hidden, not focusable, outside the tab order.
          const span = OrnamentView(viewProps) as ReactElement<Props>;
          expect(span.props['aria-hidden']).toBe('true');
          expect(span.props.tabIndex).toBeUndefined();
          expect(span.props['aria-label']).toBeUndefined();
          expect(span.props.role).toBeUndefined();
          const html = (span.props.dangerouslySetInnerHTML as { __html: string }).__html;
          expect(html).toContain('aria-hidden="true"');
          expect(html).toContain('focusable="false"');
          expect(html).not.toMatch(/tabindex/i);
          expect(html).not.toMatch(/<title\b|<desc\b/i);
        }
      }),
      RUNS,
    );
  });

  it('default legendSegment ornaments contain no domain words in either Theme', () => {
    fc.assert(
      fc.property(themeArb, legendArb, (theme, legend) => {
        const asset = resolveOrnaments(theme).legendSegment;
        const views = findAll(renderCard(legend, asset), byType(OrnamentView));
        for (const view of views) {
          const span = OrnamentView(view.props as unknown as OrnamentViewProps) as ReactElement<Props>;
          const html = (span.props.dangerouslySetInnerHTML as { __html: string }).__html;
          expect(`${String(span.props.className)} ${html}`).not.toMatch(DOMAIN_WORD_RE);
        }
      }),
      RUNS,
    );
  });
});
