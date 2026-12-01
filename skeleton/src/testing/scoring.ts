import fc from 'fast-check';
import type { ScoringFactor, ScoringModel } from '../scoring/index.ts';

export interface ScoreInput {
  id: string;
  values: Record<string, number | null>;
}

interface FactorSpec {
  direction: ScoringFactor<ScoreInput>['direction'];
  normalize: ScoringFactor<ScoreInput>['normalize'];
  weight: number;
  /** When true, every present value in the column is identical. */
  equalColumn: boolean;
}

const MINMAX_BOUND = 1e6;

const arbFactorSpec: fc.Arbitrary<FactorSpec> = fc.record({
  direction: fc.constantFrom<FactorSpec['direction']>('higher-is-better', 'lower-is-better'),
  normalize: fc.constantFrom<FactorSpec['normalize']>('minmax', 'none'),
  weight: fc.double({ min: 0, max: 10, noNaN: true, noDefaultInfinity: true }),
  equalColumn: fc.boolean(),
});

function arbValue(normalize: FactorSpec['normalize']): fc.Arbitrary<number> {
  return normalize === 'none'
    ? fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true })
    : fc.double({ min: -MINMAX_BOUND, max: MINMAX_BOUND, noNaN: true, noDefaultInfinity: true });
}

/** One column: per-item `null` (~15%) or a finite number, optionally all-equal. */
function arbColumn(spec: FactorSpec, count: number): fc.Arbitrary<(number | null)[]> {
  const cell = (present: fc.Arbitrary<number>): fc.Arbitrary<number | null> =>
    fc.oneof(
      { weight: 15, arbitrary: fc.constant(null) },
      { weight: 85, arbitrary: present },
    );
  if (spec.equalColumn) {
    return arbValue(spec.normalize).chain((shared) =>
      fc.array(cell(fc.constant(shared)), { minLength: count, maxLength: count }),
    );
  }
  return fc.array(cell(arbValue(spec.normalize)), { minLength: count, maxLength: count });
}

export const arbScoringCase: fc.Arbitrary<{
  model: ScoringModel<ScoreInput>;
  items: ScoreInput[];
  weights: Record<string, number>;
}> = fc
  .tuple(fc.array(arbFactorSpec, { minLength: 1, maxLength: 3 }), fc.integer({ min: 1, max: 30 }))
  .chain(([specs, count]) =>
    fc.tuple(...specs.map((s) => arbColumn(s, count))).map((columns) => {
      const factorIds = specs.map((_, i) => `f${i}`);

      const rawWeights = specs.map((s) => s.weight);
      const weights: Record<string, number> = {};
      const sum = rawWeights.reduce((a, b) => a + b, 0);
      factorIds.forEach((id, i) => {
        const w = rawWeights[i] ?? 0;
        // Guarantee a positive sum: if all weights are 0, give the first factor weight 1.
        weights[id] = sum > 0 ? w : i === 0 ? 1 : 0;
      });

      const factors: ScoringFactor<ScoreInput>[] = specs.map((s, i) => {
        const id = factorIds[i] as string;
        return {
          id,
          label: `Factor ${i}`,
          value: (item) => item.values[id] ?? null,
          direction: s.direction,
          normalize: s.normalize,
          defaultWeight: weights[id] as number,
        };
      });

      const items: ScoreInput[] = Array.from({ length: count }, (_, row) => {
        const values: Record<string, number | null> = {};
        factorIds.forEach((id, col) => {
          values[id] = columns[col]?.[row] ?? null;
        });
        return { id: `item-${row}`, values };
      });

      return { model: { id: 'test-model', factors }, items, weights };
    }),
  );
