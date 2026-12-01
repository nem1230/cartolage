import { describe, it } from 'vitest';
import fc from 'fast-check';
import { scoreItems } from './engine.ts';
import type { ScoringModel } from './types.ts';

interface Row {
  id: string;
  c: number | null;
  x: number | null;
}

// Feature: skeleton-core, Property 10: Constant factor normalizes to 0.5
// **Validates: Requirements 5.6**
describe('Property 10: Constant factor normalizes to 0.5', () => {
  it('every present contribution of an all-equal minmax factor has normalized 0.5', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1e6, max: 1e6, noNaN: true }),
        fc.constantFrom(...(['higher-is-better', 'lower-is-better'] as const)),
        fc.array(
          fc.record({ present: fc.boolean(), x: fc.option(fc.double({ min: -100, max: 100, noNaN: true }), { nil: null }) }),
          { minLength: 1, maxLength: 20 },
        ),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        (constant, direction, specs, wc, wx) => {
          const rows: Row[] = specs.map((s, i) => ({ id: `r${i}`, c: s.present ? constant : null, x: s.x }));
          const model: ScoringModel<Row> = {
            id: 'm',
            factors: [
              { id: 'c', label: 'C', value: (r) => r.c, direction, normalize: 'minmax', defaultWeight: wc },
              { id: 'x', label: 'X', value: (r) => r.x, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: wx },
            ],
          };
          const scored = scoreItems(rows, model, { c: wc, x: wx }, (r) => r.id);
          for (const s of scored) {
            const contrib = s.contributions.find((k) => k.factorId === 'c')!;
            if (s.item.c === null) {
              if (!contrib.missing) throw new Error('expected missing contribution');
              continue;
            }
            if (contrib.missing || contrib.normalized !== 0.5 || contrib.raw !== constant) {
              throw new Error(`expected normalized 0.5, got ${String(contrib.normalized)}`);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
