import fc from 'fast-check';
import { describe, it } from 'vitest';
import { arbScoringCase } from '../testing/scoring';
import { scoreItems } from './engine';

describe('scoreItems weight scaling properties', () => {
  // Feature: skeleton-core, Property 13: Ranking invariant under weight scaling
  // **Validates: Requirements 5.9**
  it('keeps the ranked id order when all weights are scaled by a power of two', () => {
    fc.assert(
      fc.property(arbScoringCase, fc.integer({ min: -8, max: 8 }), ({ model, items, weights }, exponent) => {
        const factor = 2 ** exponent;
        const scaled: Record<string, number> = {};
        for (const [id, w] of Object.entries(weights)) scaled[id] = w * factor;

        // Power-of-two scaling is exact only without underflow (subnormals) or overflow.
        fc.pre(Object.entries(weights).every(([id, w]) => scaled[id]! / factor === w));

        const getId = (it: { id: string }): string => it.id;
        const base = scoreItems(items, model, weights, getId).map((s) => s.id);
        const after = scoreItems(items, model, scaled, getId).map((s) => s.id);

        return base.length === after.length && base.every((id, i) => id === after[i]);
      }),
      { numRuns: 100 },
    );
  });
});
