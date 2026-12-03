import { scoreItems } from '@cartolage/skeleton';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { TractItem } from '../adapters/tract-item';
import { sunblockScoringModel } from '../scoring-model';
import {
  buildReceipt,
  formatPoints,
  NO_DATA_TEXT,
  pointsText,
  rowText,
  ZERO_POINTS_TEXT,
} from './score-receipt';
import type { Receipt, ReceiptContribution } from './score-receipt';

/**
 * Feature: ui-polish, Property 13: Score_Receipt segments sum to the score
 *
 * **Validates: Requirements 16.4, 16.5**
 *
 * Contributions come from two sources: generated lists whose finite positive points define the
 * score, and the real skeleton scoring engine run with the Sunblock model over generated tracts.
 */

const RUNS = { numRuns: 200 };
const TIMEOUT_MS = 60_000;
const REL_TOL = 1e-9;
const BAD_TEXT = /NaN|undefined|Infinity/;

const closeTo = (a: number, b: number): boolean => Math.abs(a - b) <= REL_TOL * Math.max(1, Math.abs(a), Math.abs(b));

const isPositiveFinite = (n: number): boolean => Number.isFinite(n) && n > 0;

// ---------------------------------------------------------------------------------------------
// Generators for the synthetic source
// ---------------------------------------------------------------------------------------------

const positivePoints = fc.double({ min: 1e-6, max: 1000, noNaN: true });

/** Points that must never produce a segment: zero, negative zero, negatives, NaN, infinities. */
const noSegmentPoints = fc.oneof(
  fc.constantFrom(0, -0, Number.NaN, Number.NEGATIVE_INFINITY),
  fc.double({ min: -1000, max: -1e-6, noNaN: true }),
);

type Kind = 'positive' | 'missing' | 'zero';

const contributionList = fc
  .array(
    fc.oneof(
      { arbitrary: fc.tuple(fc.constant<Kind>('positive'), positivePoints), weight: 5 },
      { arbitrary: fc.tuple(fc.constant<Kind>('missing'), fc.constant(0)), weight: 2 },
      { arbitrary: fc.tuple(fc.constant<Kind>('zero'), noSegmentPoints), weight: 2 },
    ),
    { maxLength: 12 },
  )
  .map((entries): ReceiptContribution[] =>
    entries.map(([kind, points], i) => ({ factorId: `f${i}`, points, missing: kind === 'missing' })),
  );

/** The score the scoring engine would report: the sum of the finite positive points present. */
const scoreOf = (cs: readonly ReceiptContribution[]): number =>
  cs.reduce((sum, c) => (!c.missing && isPositiveFinite(c.points) ? sum + c.points : sum), 0);

/** Labels per factor id; an empty label exercises the fall-back to the id. */
const labelOfFor =
  (labels: readonly string[]) =>
  (factorId: string): string =>
    labels[Number(factorId.slice(1)) % Math.max(labels.length, 1)] ?? '';

const labelPool = fc.array(fc.constantFrom('', 'Income', 'Canopy gap', 'Solar index', 'Group share'), {
  minLength: 1,
  maxLength: 6,
});

// ---------------------------------------------------------------------------------------------
// Generators for the engine source
// ---------------------------------------------------------------------------------------------

const maybe = (value: fc.Arbitrary<number>): fc.Arbitrary<number | null> =>
  fc.oneof({ arbitrary: value, weight: 5 }, { arbitrary: fc.constant(null), weight: 1 });

/**
 * Hundredths of a percent, 0 to 100. Raw doubles are avoided on purpose: a denormal value or weight
 * (about 1e-323) makes a factor's points denormal, and points / score then rounds to 0. Real data
 * and the weight sliders never go near that range.
 */
const percentValue = fc.integer({ min: 0, max: 10_000 }).map((v) => v / 100);

const tractItems = fc
  .array(
    fc.record({
      canopy_pct: maybe(percentValue),
      income_per_capita: maybe(fc.integer({ min: 0, max: 250_000 })),
      bipoc_pct: maybe(percentValue),
      solar_opportunity: maybe(percentValue),
    }),
    { minLength: 1, maxLength: 15 },
  )
  .map((rows): TractItem[] =>
    rows.map((r, i) => ({ id: String(i), tract_id: String(i), sfr_share_pct: null, ...r })),
  );

const weightValue = fc.oneof(
  fc.constantFrom(0, 1, 10),
  fc.integer({ min: 0, max: 10 }),
  fc.integer({ min: 0, max: 1000 }).map((v) => v / 100),
);

const modelWeights = fc
  .tuple(weightValue, weightValue, weightValue, weightValue)
  .filter((ws) => ws.some((w) => w > 0))
  .map((ws): Record<string, number> =>
    Object.fromEntries(sunblockScoringModel.factors.map((f, i) => [f.id, ws[i]!])),
  );

// ---------------------------------------------------------------------------------------------
// Shared checks
// ---------------------------------------------------------------------------------------------

function expectNoBadText(receipt: Receipt): void {
  for (const row of receipt.rows) {
    expect(rowText(row)).not.toMatch(BAD_TEXT);
    expect(pointsText(row.points)).not.toMatch(BAD_TEXT);
    expect(formatPoints(row.points)).not.toMatch(BAD_TEXT);
    expect(row.label).not.toMatch(BAD_TEXT);
  }
  for (const s of receipt.segments) {
    expect(formatPoints(s.points)).not.toMatch(BAD_TEXT);
    expect(pointsText(s.points)).not.toMatch(BAD_TEXT);
    expect(s.label).not.toMatch(BAD_TEXT);
  }
}

/** Every invariant that holds when the contributions add up to the score. */
function expectReceiptInvariants(
  score: number,
  contributions: readonly ReceiptContribution[],
  receipt: Receipt,
  labelOf: (factorId: string) => string,
): void {
  // One row per contribution, in order, with the label (or the id when the label is empty).
  expect(receipt.rows.map((r) => r.factorId)).toEqual(contributions.map((c) => c.factorId));
  receipt.rows.forEach((row) => {
    expect(row.label).toBe(labelOf(row.factorId) || row.factorId);
  });

  const expectedSegmentIds = contributions
    .filter((c) => !c.missing && isPositiveFinite(c.points))
    .map((c) => c.factorId);

  if (!isPositiveFinite(score)) {
    expect(receipt.isZero).toBe(true);
    expect(receipt.score).toBe(0);
    expect(receipt.segments).toEqual([]);
    return;
  }

  expect(receipt.isZero).toBe(false);
  expect(receipt.score).toBe(score);

  // Segments only for factors with points > 0, in factor order.
  expect(receipt.segments.map((s) => s.factorId)).toEqual(expectedSegmentIds);
  expect(receipt.rows.filter((r) => r.status === 'segment').map((r) => r.factorId)).toEqual(expectedSegmentIds);

  // Segment points sum to the score.
  const pointsSum = receipt.segments.reduce((sum, s) => sum + s.points, 0);
  expect(closeTo(pointsSum, score)).toBe(true);

  // Width fractions sum to 1, each in (0, 1], each proportional to its points.
  const widthSum = receipt.segments.reduce((sum, s) => sum + s.widthFraction, 0);
  if (receipt.segments.length > 0) expect(closeTo(widthSum, 1)).toBe(true);
  for (const s of receipt.segments) {
    expect(Number.isFinite(s.points) && s.points > 0).toBe(true);
    expect(s.widthFraction).toBeGreaterThan(0);
    expect(s.widthFraction).toBeLessThanOrEqual(1 + REL_TOL);
    expect(closeTo(s.widthFraction, s.points / score)).toBe(true);
    expect(closeTo(s.widthFraction, s.points / pointsSum)).toBe(true);
  }

  // Row statuses and texts.
  contributions.forEach((c, i) => {
    const row = receipt.rows[i]!;
    if (c.missing) {
      expect(row.status).toBe('no-data');
      expect(rowText(row)).toBe(NO_DATA_TEXT);
      expect(row.points).toBe(0);
    } else if (isPositiveFinite(c.points)) {
      expect(row.status).toBe('segment');
      expect(row.points).toBe(c.points);
      expect(rowText(row)).toBe(pointsText(c.points));
      expect(rowText(row)).toBe(`${formatPoints(c.points)} points`);
    } else {
      expect(row.status).toBe('zero');
      expect(rowText(row)).toBe(ZERO_POINTS_TEXT);
      expect(row.points).toBe(0);
    }
  });

  expectNoBadText(receipt);
}

// ---------------------------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------------------------

describe('Feature: ui-polish, Property 13: Score_Receipt segments sum to the score', () => {
  it('holds for generated contributions whose positive points add up to the score', () => {
    fc.assert(
      fc.property(contributionList, labelPool, (contributions, labels) => {
        const labelOf = labelOfFor(labels);
        const score = scoreOf(contributions);
        const receipt = buildReceipt(score, contributions, labelOf);
        expectReceiptInvariants(score, contributions, receipt, labelOf);
        // A score of 0 happens exactly when no factor has points above 0.
        expect(receipt.isZero).toBe(!contributions.some((c) => !c.missing && isPositiveFinite(c.points)));
      }),
      RUNS,
    );
  }, TIMEOUT_MS);

  it('holds for ScoredItems produced by the skeleton engine with the Sunblock model', () => {
    fc.assert(
      fc.property(tractItems, modelWeights, (items, weights) => {
        const ranked = scoreItems(items, sunblockScoringModel, weights, (t) => t.id);
        expect(ranked).toHaveLength(items.length);
        const labelOf = (id: string): string => sunblockScoringModel.factors.find((f) => f.id === id)?.label ?? '';
        const factorOrder = sunblockScoringModel.factors.map((f) => f.id);

        for (const scored of ranked) {
          const receipt = buildReceipt(scored.score, scored.contributions, labelOf);
          expectReceiptInvariants(scored.score, scored.contributions, receipt, labelOf);

          // Rows follow the model's factor order, and segments are a subsequence of it.
          expect(receipt.rows.map((r) => r.factorId)).toEqual(factorOrder);
          const segmentIds = receipt.segments.map((s) => s.factorId);
          expect(factorOrder.filter((id) => segmentIds.includes(id))).toEqual(segmentIds);

          // A missing value never gets a segment.
          for (const c of scored.contributions) {
            if (c.missing) {
              expect(segmentIds).not.toContain(c.factorId);
              expect(receipt.rows.find((r) => r.factorId === c.factorId)?.status).toBe('no-data');
            }
          }
        }
      }),
      RUNS,
    );
  }, TIMEOUT_MS);

  it('shows "0 points" and no segments for a zero, negative, NaN, or non-finite score', () => {
    const badScore = fc.oneof(
      fc.constantFrom(0, -0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
      fc.double({ min: -1000, max: -1e-6, noNaN: true }),
    );
    // Contributions here may carry any points, as the receipt must still draw nothing.
    const anyPoints = fc.oneof(positivePoints, noSegmentPoints);
    const anyContributions = fc
      .array(fc.tuple(anyPoints, fc.boolean()), { maxLength: 12 })
      .map((entries): ReceiptContribution[] =>
        entries.map(([points, missing], i) => ({ factorId: `f${i}`, points, missing })),
      );

    fc.assert(
      fc.property(badScore, anyContributions, labelPool, (score, contributions, labels) => {
        const labelOf = labelOfFor(labels);
        const receipt = buildReceipt(score, contributions, labelOf);

        expect(receipt.isZero).toBe(true);
        expect(receipt.score).toBe(0);
        expect(receipt.segments).toEqual([]);
        expect(receipt.rows.map((r) => r.factorId)).toEqual(contributions.map((c) => c.factorId));
        contributions.forEach((c, i) => {
          const row = receipt.rows[i]!;
          expect(row.status).toBe(c.missing ? 'no-data' : 'zero');
          expect(rowText(row)).toBe(c.missing ? NO_DATA_TEXT : ZERO_POINTS_TEXT);
        });
        expectNoBadText(receipt);
      }),
      RUNS,
    );
  }, TIMEOUT_MS);

  it('never writes NaN, undefined, or Infinity in a text for any points value', () => {
    const anyNumber = fc.oneof(
      fc.double(),
      fc.constantFrom(0, -0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
    );
    fc.assert(
      fc.property(anyNumber, (points) => {
        expect(formatPoints(points)).not.toMatch(BAD_TEXT);
        expect(pointsText(points)).not.toMatch(BAD_TEXT);
        expect(pointsText(points)).toBe(isPositiveFinite(points) ? `${formatPoints(points)} points` : ZERO_POINTS_TEXT);
      }),
      RUNS,
    );
  }, TIMEOUT_MS);
});
