import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbScoringCase } from '../testing/scoring';
import { scoreItems } from './index';

describe('scoreItems missing values', () => {
  // Feature: skeleton-core, Property 11: Missing values use exclude-factor
  // **Validates: Requirements 5.7**
  it('null values are excluded and remaining effective weights renormalize', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items, weights }) => {
        const scored = scoreItems(items, model, weights, (item) => item.id);
        expect(scored).toHaveLength(items.length);

        for (const s of scored) {
          expect(Number.isFinite(s.score)).toBe(true);
          expect(s.score).toBeGreaterThanOrEqual(0);
          expect(s.score).toBeLessThanOrEqual(100);

          let presentEffectiveSum = 0;
          let anyPresentPositiveWeight = false;
          for (const c of s.contributions) {
            if (s.item.values[c.factorId] === null) {
              expect(c.missing).toBe(true);
              expect(c.points).toBe(0);
              expect(c.normalized).toBeNull();
              expect(c.raw).toBeNull();
              expect(c.effectiveWeight).toBe(0);
            } else {
              expect(c.missing).toBe(false);
              presentEffectiveSum += c.effectiveWeight;
              if (c.weight > 0) anyPresentPositiveWeight = true;
            }
          }

          if (anyPresentPositiveWeight) {
            expect(Math.abs(presentEffectiveSum - 1)).toBeLessThan(1e-9);
          } else {
            expect(presentEffectiveSum).toBe(0);
            expect(s.score).toBe(0);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
