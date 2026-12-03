import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { TractItem } from '../adapters/tract-item';
import { buildSummaryTiles, formatBelowTarget, formatMedianCanopy, summarizeCity } from './city-summary';

/**
 * Feature: ui-polish, Property 12: City_Summary below-target math
 *
 * **Validates: Requirements 15.4, 15.6**
 *
 * The comparison value is a generated parameter. The repo's canopy constant is not imported and no
 * fixed comparison value appears here (see canopy-target-gate.test.ts).
 */

const RUNS = { numRuns: 200 };

/** Adding 0 turns -0 into 0, so sorted order of equal values cannot change the median's sign. */
const noNegZero = (v: number): number => v + 0;

const percent = fc.oneof(
  fc.integer({ min: 0, max: 100 }),
  fc.double({ min: 0, max: 100, noNaN: true }).map(noNegZero),
);

/** A canopy_pct as the data can hold it: a number, null, NaN, or an infinity. */
const canopyValue = fc.oneof(
  { arbitrary: percent, weight: 6 },
  { arbitrary: fc.constant(null), weight: 2 },
  { arbitrary: fc.constant(Number.NaN), weight: 1 },
  { arbitrary: fc.constantFrom(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY), weight: 1 },
);

const tractFrom = (canopy: number | null, i: number): TractItem => ({
  id: String(i),
  tract_id: String(i),
  canopy_pct: canopy,
  income_per_capita: null,
  bipoc_pct: null,
  sfr_share_pct: null,
  solar_opportunity: null,
});

const tracts = fc
  .array(canopyValue, { maxLength: 40 })
  .map((values) => values.map((v, i) => tractFrom(v, i)));

/** Includes integers so that ties with generated tract values are common (strict < matters). */
const cutoff = fc.oneof(
  fc.integer({ min: -10, max: 110 }),
  fc.double({ min: -50, max: 150, noNaN: true }).map(noNegZero),
);

const finiteValues = (ts: readonly TractItem[]): number[] =>
  ts.map((t) => t.canopy_pct).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

function referenceMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Fisher-Yates driven by generated indices, so the permutation is reproducible from the seed. */
function permute<T>(items: readonly T[], picks: readonly number[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = picks[i % Math.max(picks.length, 1)]! % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const BAD_TEXT = /NaN|undefined|Infinity|null/;

describe('Feature: ui-polish, Property 12: City_Summary below-target math', () => {
  it('count equals the number of tracts, and excluded equals tracts without a finite canopy_pct', () => {
    fc.assert(
      fc.property(tracts, fc.option(cutoff, { nil: undefined }), (ts, targetPct) => {
        const s = summarizeCity(ts, targetPct === undefined ? {} : { targetPct });
        expect(s.count).toBe(ts.length);
        expect(s.excludedCount).toBe(ts.length - finiteValues(ts).length);
        expect(s.excludedCount).toBeGreaterThanOrEqual(0);
        expect(s.excludedCount).toBeLessThanOrEqual(s.count);
      }),
      RUNS,
    );
  });

  it('median equals a reference median over finite values and lies within [min, max]', () => {
    fc.assert(
      fc.property(tracts, (ts) => {
        const values = finiteValues(ts);
        const { medianCanopyPct } = summarizeCity(ts);
        const expected = referenceMedian(values);
        if (expected === null) {
          expect(medianCanopyPct).toBeNull();
          return;
        }
        expect(medianCanopyPct).not.toBeNull();
        expect(medianCanopyPct!).toBeCloseTo(expected, 9);
        expect(medianCanopyPct!).toBeGreaterThanOrEqual(Math.min(...values));
        expect(medianCanopyPct!).toBeLessThanOrEqual(Math.max(...values));
      }),
      RUNS,
    );
  });

  it('median stays within [min, max] for any finite doubles, including huge magnitudes', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ noNaN: true, noDefaultInfinity: true }), { minLength: 1, maxLength: 20 }),
        (values) => {
          const { medianCanopyPct } = summarizeCity(values.map((v) => ({ canopy_pct: v })));
          expect(medianCanopyPct).not.toBeNull();
          expect(Number.isFinite(medianCanopyPct!)).toBe(true);
          expect(medianCanopyPct!).toBeGreaterThanOrEqual(Math.min(...values));
          expect(medianCanopyPct!).toBeLessThanOrEqual(Math.max(...values));
        },
      ),
      RUNS,
    );
  });

  it('a single tract with a finite value has that value as its median', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }).map(noNegZero), (v) => {
        expect(summarizeCity([tractFrom(v, 0)]).medianCanopyPct).toBe(v);
      }),
      RUNS,
    );
  });

  it('with no finite canopy_pct the median and below-target share are null', () => {
    const empty = fc
      .array(fc.constantFrom<number | null>(null, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY), {
        maxLength: 20,
      })
      .map((values) => values.map((v, i) => tractFrom(v, i)));
    fc.assert(
      fc.property(empty, cutoff, (ts, targetPct) => {
        const s = summarizeCity(ts, { targetPct });
        expect(s.count).toBe(ts.length);
        expect(s.excludedCount).toBe(ts.length);
        expect(s.medianCanopyPct).toBeNull();
        expect(s.belowTargetPct).toBeNull();
      }),
      RUNS,
    );
  });

  it('below-target share is null without a usable target, otherwise the strict-less-than share in [0, 100]', () => {
    fc.assert(
      fc.property(tracts, cutoff, (ts, targetPct) => {
        const values = finiteValues(ts);

        for (const absent of [undefined, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
          const s = summarizeCity(ts, absent === undefined ? {} : { targetPct: absent });
          expect(s.belowTargetPct).toBeNull();
        }

        const { belowTargetPct } = summarizeCity(ts, { targetPct });
        if (values.length === 0) {
          expect(belowTargetPct).toBeNull();
          return;
        }
        expect(belowTargetPct).not.toBeNull();
        expect(belowTargetPct!).toBeGreaterThanOrEqual(0);
        expect(belowTargetPct!).toBeLessThanOrEqual(100);
        const below = values.filter((v) => v < targetPct).length;
        expect(belowTargetPct!).toBeCloseTo((100 * below) / values.length, 9);
      }),
      RUNS,
    );
  });

  it('a tract exactly at the comparison value is not counted as below it', () => {
    fc.assert(
      fc.property(cutoff, fc.integer({ min: 1, max: 10 }), (targetPct, n) => {
        const ts = Array.from({ length: n }, (_, i) => tractFrom(targetPct, i));
        expect(summarizeCity(ts, { targetPct }).belowTargetPct).toBe(0);
      }),
      RUNS,
    );
  });

  it('permuting the tracts does not change the summary', () => {
    fc.assert(
      fc.property(
        tracts,
        fc.array(fc.nat(), { minLength: 1, maxLength: 40 }),
        cutoff,
        (ts, picks, targetPct) => {
          const shuffled = permute(ts, picks);
          expect(summarizeCity(shuffled, { targetPct })).toEqual(summarizeCity(ts, { targetPct }));
          expect(summarizeCity(shuffled)).toEqual(summarizeCity(ts));
        },
      ),
      RUNS,
    );
  });

  it('formatting and tiles never produce NaN, Infinity, undefined, or null text', () => {
    fc.assert(
      fc.property(tracts, fc.option(cutoff, { nil: undefined }), (ts, targetPct) => {
        const options = targetPct === undefined ? {} : { targetPct };
        const summary = summarizeCity(ts, options);

        if (summary.medianCanopyPct !== null) {
          expect(formatMedianCanopy(summary.medianCanopyPct)).toMatch(/^\d+\.\d%$/);
        }
        if (summary.belowTargetPct !== null) {
          expect(formatBelowTarget(summary.belowTargetPct)).toMatch(/^\d+%$/);
        }

        const tiles = buildSummaryTiles(summary, options);
        for (const tile of tiles) {
          for (const text of [tile.label, tile.value, tile.note ?? '']) expect(text).not.toMatch(BAD_TEXT);
        }
        expect(tiles.some((t) => t.id === 'below-target')).toBe(targetPct !== undefined);

        // No data: the figures read "No canopy data", never a zero percentage.
        if (finiteValues(ts).length === 0) {
          for (const id of ['median-canopy', 'below-target'] as const) {
            const tile = tiles.find((t) => t.id === id);
            if (tile) expect(tile.value).toBe('No canopy data');
          }
        }
      }),
      RUNS,
    );
  });
});
