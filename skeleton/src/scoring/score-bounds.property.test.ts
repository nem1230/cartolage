import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbScoringCase } from '../testing/scoring';
import { scoreItems } from './index';

describe('scoreItems bounds', () => {
  // Feature: skeleton-core, Property 7: Scores are within [0, 100] (RP2)
  // **Validates: Requirements 5.3**
  it('every score is a finite number in [0, 100]', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items, weights }) => {
        const scored = scoreItems(items, model, weights, (item) => item.id);
        expect(scored).toHaveLength(items.length);
        for (const s of scored) {
          expect(Number.isFinite(s.score)).toBe(true);
          expect(s.score).toBeGreaterThanOrEqual(0);
          expect(s.score).toBeLessThanOrEqual(100);
        }
      }),
      { numRuns: 200 },
    );
  });
});
