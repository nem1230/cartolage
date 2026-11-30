import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildLegend, isFiniteValue, NO_DATA_LABEL } from './legend';
import type { LayerDef } from './types';

// Feature: skeleton-core, Property 17: Legend covers every value and labels every class

const NO_DATA_COLOR = '#808080';

const finiteArb = fc.double({ min: -1e12, max: 1e12, noNaN: true, noDefaultInfinity: true });
const missingArb = fc.constantFrom<number | null | undefined>(
  null,
  undefined,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
);
const valueArb = fc.oneof(finiteArb, missingArb);

const paletteArb = fc
  .uniqueArray(fc.integer({ min: 0, max: 0xffffff }), { minLength: 1, maxLength: 9 })
  .map((ns) => ns.map((n) => `#${n.toString(16).padStart(6, '0')}`));

const defArb = fc.record({
  classes: fc.option(fc.integer({ min: 1, max: 9 }), { nil: undefined }),
  withFormat: fc.boolean(),
});

function makeDef(classes: number | undefined, withFormat: boolean): LayerDef {
  return {
    id: 'l',
    source: 's',
    type: 'choropleth',
    property: 'p',
    legend: {
      title: 'Title',
      ...(classes !== undefined ? { classes } : {}),
      ...(withFormat ? { format: (v: number) => v.toFixed(2) } : {}),
    },
  };
}

describe('Property 17: legend covers every value and labels every class', () => {
  it('covers finite values, labels classes, uses palette colors, and flags no-data iff missing', () => {
    fc.assert(
      fc.property(
        defArb,
        paletteArb,
        fc.array(valueArb, { maxLength: 60 }),
        ({ classes, withFormat }, palette, values) => {
          const legend = buildLegend(makeDef(classes, withFormat), values, palette, NO_DATA_COLOR);
          const numeric = legend.classes.filter((c) => !c.noData);
          const noData = legend.classes.filter((c) => c.noData);

          // every finite value falls in some class range
          for (const v of values) {
            if (isFiniteValue(v)) {
              expect(numeric.some((c) => (c.min as number) <= v && v <= (c.max as number))).toBe(true);
            }
          }
          // every class has a non-empty label
          for (const c of legend.classes) expect(c.label.trim().length).toBeGreaterThan(0);
          // numeric class colors come from the palette
          for (const c of numeric) expect(palette).toContain(c.color);
          // no-data class iff some value is missing
          const anyMissing = values.some((v) => !isFiniteValue(v));
          expect(noData.length).toBe(anyMissing ? 1 : 0);
          for (const c of noData) {
            expect(c.label).toBe(NO_DATA_LABEL);
            expect(c.color).toBe(NO_DATA_COLOR);
          }
          // numeric classes exist iff some finite value exists
          expect(numeric.length > 0).toBe(values.some(isFiniteValue));
        },
      ),
      { numRuns: 200 },
    );
  });

  it('produces a single class when all finite values are equal', () => {
    fc.assert(
      fc.property(
        defArb,
        paletteArb,
        finiteArb,
        fc.integer({ min: 1, max: 20 }),
        fc.array(missingArb, { maxLength: 5 }),
        ({ classes, withFormat }, palette, v, n, missing) => {
          const values = [...Array.from({ length: n }, () => v), ...missing];
          const legend = buildLegend(makeDef(classes, withFormat), values, palette, NO_DATA_COLOR);
          const numeric = legend.classes.filter((c) => !c.noData);
          expect(numeric).toHaveLength(1);
          expect(numeric[0]?.min).toBe(v);
          expect(numeric[0]?.max).toBe(v);
        },
      ),
      { numRuns: 100 },
    );
  });
});
