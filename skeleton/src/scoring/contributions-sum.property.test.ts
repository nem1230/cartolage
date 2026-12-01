import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { scoreItems } from './engine.ts';
import { arbScoringCase } from '../testing/scoring.ts';

describe('scoring contributions', () => {
  // Feature: skeleton-core, Property 8: Contributions sum to the score (RP3)
  // **Validates: Requirements 5.2, 5.4**
  it('contribution points sum to the score, with one contribution per factor', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items, weights }) => {
        const scored = scoreItems(items, model, weights, (i) => i.id);
        expect(scored).toHaveLength(items.length);
        const factorIds = model.factors.map((f) => f.id).sort();
        for (const s of scored) {
          const sum = s.contributions.reduce((acc, c) => acc + c.points, 0);
          expect(Math.abs(sum - s.score)).toBeLessThanOrEqual(0.01);
          expect(s.contributions.map((c) => c.factorId).sort()).toEqual(factorIds);
        }
      }),
      { numRuns: 200 },
    );
  });
});
