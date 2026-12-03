import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { recencyValue } from './scoring-model';

const TOL = 1e-9;
const MS_PER_DAY = 86_400_000;
const NOW = new Date('2026-06-15T12:00:00.000Z');
const NOW_MS = NOW.getTime();

// Feature: detours, Property: shifting review dates later never decreases the Recency_Value
describe('Property: recency monotonicity', () => {
  // Invented review timestamps, 0 to 3000 days (plus a partial day) before `now`.
  const reviewMs = fc.integer({ min: 0, max: 3000 * MS_PER_DAY }).map((age) => NOW_MS - age);
  const reviewList = fc.array(reviewMs, { minLength: 0, maxLength: 5 });
  const shiftDays = fc.integer({ min: 0, max: 4000 });

  /** **Validates: Requirements 6.9** */
  it('shifting dates later (clamped to now) never decreases recencyValue', () => {
    fc.assert(
      fc.property(reviewList, shiftDays, (dates, shift) => {
        const original = dates.map((t) => new Date(t).toISOString());
        const shifted = dates.map((t) =>
          new Date(Math.min(t + shift * MS_PER_DAY, NOW_MS)).toISOString(),
        );
        const before = recencyValue(original, NOW);
        const after = recencyValue(shifted, NOW);
        expect(before).not.toBeNull();
        expect(after).not.toBeNull();
        expect(after as number).toBeGreaterThanOrEqual((before as number) - TOL);
      }),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 6.9** */
  it('an empty list has recencyValue 0', () => {
    expect(recencyValue([], NOW)).toBe(0);
  });
});
