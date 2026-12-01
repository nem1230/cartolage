import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { bayesianRating, categoryPriorMean } from './bayesian';

const TOL = 1e-9;

// Feature: detours, Property 4: The Bayesian average lies between the prior mean and the raw mean (RP-D4)
describe('Property 4: Bayesian average lies between prior mean and raw rating', () => {
  const rating = fc.double({ min: 1, max: 5, noNaN: true });
  const count = fc.oneof(
    fc.constant(0),
    fc.integer({ min: 0, max: 1000 }),
    fc.integer({ min: 0, max: 1_000_000_000 }),
  );
  const confidence = fc.double({ min: 1e-6, max: 1e6, noNaN: true });

  /** **Validates: Requirements 6.8, 6.2** */
  it('bayesianRating is within [min(m, r), max(m, r)] and equals m when n = 0', () => {
    fc.assert(
      fc.property(rating, count, rating, confidence, (r, n, m, c) => {
        const b = bayesianRating(r, n, m, c);
        expect(Number.isFinite(b)).toBe(true);
        expect(b).toBeGreaterThanOrEqual(Math.min(m, r) - TOL);
        expect(b).toBeLessThanOrEqual(Math.max(m, r) + TOL);
        expect(bayesianRating(r, 0, m, c)).toBeCloseTo(m, 9);
      }),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 6.8, 6.2** */
  it('categoryPriorMean is 3.5 for an empty category, else within the category min and max', () => {
    const place = fc.record({
      category: fc.constantFrom('food', 'attractions'),
      rating,
    });
    fc.assert(
      fc.property(
        fc.array(place, { maxLength: 30 }),
        fc.constantFrom('food', 'attractions'),
        (places, category) => {
          const mean = categoryPriorMean(places, category);
          const ratings = places.filter((p) => p.category === category).map((p) => p.rating);
          if (ratings.length === 0) {
            expect(mean).toBe(3.5);
          } else {
            expect(mean).toBeGreaterThanOrEqual(Math.min(...ratings) - TOL);
            expect(mean).toBeLessThanOrEqual(Math.max(...ratings) + TOL);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
