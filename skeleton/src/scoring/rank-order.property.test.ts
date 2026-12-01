import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { scoreItems } from './engine.ts';
import { arbScoringCase, type ScoreInput } from '../testing/scoring.ts';

const getId = (i: ScoreInput): string => i.id;
const cmpId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Deterministic permutation driven by generated sort keys. */
function arbShuffled<T>(items: T[]): fc.Arbitrary<T[]> {
  return fc
    .array(fc.double({ min: 0, max: 1, noNaN: true }), {
      minLength: items.length,
      maxLength: items.length,
    })
    .map((keys) =>
      items
        .map((item, i) => ({ item, key: keys[i] ?? 0, i }))
        .sort((a, b) => a.key - b.key || a.i - b.i)
        .map((x) => x.item),
    );
}

/** Adds a clone of every item under a new id, so every score has at least one tie. */
function withDuplicates(items: ScoreInput[]): ScoreInput[] {
  return [...items, ...items.map((i) => ({ id: `dup-${i.id}`, values: { ...i.values } }))];
}

describe('rank order', () => {
  // Feature: skeleton-core, Property 14: Rank order is deterministic and tie-broken by id
  // **Validates: Requirements 5.2, 5.10**
  it('sorts by score desc then id asc, with unique ranks 1..n', () => {
    fc.assert(
      fc.property(arbScoringCase, fc.boolean(), ({ model, items, weights }, duplicate) => {
        const input = duplicate ? withDuplicates(items) : items;
        const out = scoreItems(input, model, weights, getId);
        expect(out.map((s) => s.rank)).toEqual(out.map((_, k) => k + 1));
        for (let k = 1; k < out.length; k++) {
          const prev = out[k - 1];
          const cur = out[k];
          if (!prev || !cur) throw new Error('unreachable');
          expect(prev.score).toBeGreaterThanOrEqual(cur.score);
          if (prev.score === cur.score) {
            expect(cmpId(prev.id, cur.id)).toBeLessThan(0);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 14: Rank order is deterministic and tie-broken by id
  // **Validates: Requirements 5.2, 5.10**
  it('yields identical output when the input items are shuffled', () => {
    fc.assert(
      fc.property(
        arbScoringCase.chain((c) => {
          const input = withDuplicates(c.items);
          return arbShuffled(input).map((shuffled) => ({ ...c, input, shuffled }));
        }),
        ({ model, weights, input, shuffled }) => {
          const a = scoreItems(input, model, weights, getId);
          const b = scoreItems(shuffled, model, weights, getId);
          expect(b).toEqual(a);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 14: Rank order is deterministic and tie-broken by id
  // **Validates: Requirements 5.10**
  it('orders items with deliberately duplicated values by ascending id', () => {
    fc.assert(
      fc.property(arbScoringCase, ({ model, items, weights }) => {
        const out = scoreItems(withDuplicates(items), model, weights, getId);
        const byScore = new Map<number, string[]>();
        for (const s of out) byScore.set(s.score, [...(byScore.get(s.score) ?? []), s.id]);
        let sawTie = false;
        for (const ids of byScore.values()) {
          if (ids.length > 1) sawTie = true;
          expect(ids).toEqual([...ids].sort(cmpId));
        }
        expect(sawTie).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
