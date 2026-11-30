import fc from 'fast-check';
import { describe, it } from 'vitest';
import { arbScoringCase } from '../testing/scoring';
import { scoreItems } from './engine';

const EPSILON = 1e-9;

describe('scoreItems monotonicity properties', () => {
  // Feature: skeleton-core, Property 9: Monotonicity of a higher-is-better factor (RP4)
  // **Validates: Requirements 5.5**
  it('never lowers an item score when a higher-is-better raw value increases', () => {
    fc.assert(
      fc.property(
        arbScoringCase,
        fc.nat(),
        fc.nat(),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        ({ model, items, weights }, factorPick, itemPick, fraction) => {
          const factors = model.factors.filter((f) => f.direction === 'higher-is-better');
          fc.pre(factors.length > 0);
          const factor = factors[factorPick % factors.length]!;

          const candidates = items.filter((it) => factor.value(it) !== null);
          fc.pre(candidates.length > 0);
          const target = candidates[itemPick % candidates.length]!;
          const raw = factor.value(target) as number;

          // `none` values stay inside [0, 1]; `minmax` values may grow without bound.
          const increased =
            factor.normalize === 'none' ? raw + fraction * (1 - raw) : raw + fraction * (1 + Math.abs(raw));

          const changed = items.map((it) =>
            it === target ? { ...it, values: { ...it.values, [factor.id]: increased } } : it,
          );

          const getId = (it: { id: string }): string => it.id;
          const before = scoreItems(items, model, weights, getId).find((s) => s.id === target.id)!;
          const after = scoreItems(changed, model, weights, getId).find((s) => s.id === target.id)!;

          return after.score >= before.score - EPSILON;
        },
      ),
      { numRuns: 200 },
    );
  });
});
