import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbScoringCase } from '../testing/scoring';
import { scoreItems, ZeroWeightsError } from './index';

describe('scoreItems zero weights', () => {
  // Feature: skeleton-core, Property 12: Zero weights are an error
  // **Validates: Requirements 5.8**
  it('throws ZeroWeightsError when every weight is 0', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items }) => {
        const zeros: Record<string, number> = {};
        for (const f of model.factors) zeros[f.id] = 0;
        expect(() => scoreItems(items, model, zeros, (item) => item.id)).toThrow(ZeroWeightsError);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: skeleton-core, Property 12: Zero weights are an error
  // **Validates: Requirements 5.8**
  it('throws ZeroWeightsError when weight keys are missing or empty', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items }) => {
        expect(() => scoreItems(items, model, {}, (item) => item.id)).toThrow(ZeroWeightsError);
      }),
      { numRuns: 100 },
    );
  });
});
