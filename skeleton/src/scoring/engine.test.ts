import { describe, it, expect } from 'vitest';
import { scoreItems } from './index';
import type { ScoringModel } from './index';

interface Row {
  id: string;
  v: Record<string, number | null>;
}

const factor = (
  id: string,
  direction: 'higher-is-better' | 'lower-is-better' = 'higher-is-better',
  defaultWeight = 1,
) => ({
  id,
  label: id,
  value: (r: Row) => r.v[id] ?? null,
  direction,
  normalize: 'minmax' as const,
  defaultWeight,
});

const getId = (r: Row) => r.id;

describe('scoreItems worked examples', () => {
  // **Validates: Requirements 5.2, 5.4**
  it('computes exact contributions, scores and ranks for 3 items', () => {
    const model: ScoringModel<Row> = { id: 'm', factors: [factor('a'), factor('b')] };
    const items: Row[] = [
      { id: 'alpha', v: { a: 0, b: 100 } },
      { id: 'beta', v: { a: 5, b: 0 } },
      { id: 'gamma', v: { a: 10, b: 50 } },
    ];
    const out = scoreItems(items, model, { a: 3, b: 1 }, getId);

    expect(out.map((s) => [s.id, s.rank, s.score])).toEqual([
      ['gamma', 1, 87.5],
      ['beta', 2, 37.5],
      ['alpha', 3, 25],
    ]);

    const byId = Object.fromEntries(out.map((s) => [s.id, s.contributions]));
    expect(byId.gamma).toEqual([
      { factorId: 'a', raw: 10, normalized: 1, weight: 3, effectiveWeight: 0.75, points: 75, missing: false },
      { factorId: 'b', raw: 50, normalized: 0.5, weight: 1, effectiveWeight: 0.25, points: 12.5, missing: false },
    ]);
    expect(byId.beta).toEqual([
      { factorId: 'a', raw: 5, normalized: 0.5, weight: 3, effectiveWeight: 0.75, points: 37.5, missing: false },
      { factorId: 'b', raw: 0, normalized: 0, weight: 1, effectiveWeight: 0.25, points: 0, missing: false },
    ]);
    expect(byId.alpha).toEqual([
      { factorId: 'a', raw: 0, normalized: 0, weight: 3, effectiveWeight: 0.75, points: 0, missing: false },
      { factorId: 'b', raw: 100, normalized: 1, weight: 1, effectiveWeight: 0.25, points: 25, missing: false },
    ]);
  });

  it('inverts normalized values for lower-is-better factors', () => {
    const model: ScoringModel<Row> = { id: 'm', factors: [factor('cost', 'lower-is-better')] };
    const items: Row[] = [
      { id: 'x', v: { cost: 10 } },
      { id: 'y', v: { cost: 20 } },
      { id: 'z', v: { cost: 30 } },
    ];
    const out = scoreItems(items, model, { cost: 1 }, getId);

    expect(out.map((s) => [s.id, s.rank, s.score])).toEqual([
      ['x', 1, 100],
      ['y', 2, 50],
      ['z', 3, 0],
    ]);
    expect(out.map((s) => s.contributions[0]!.normalized)).toEqual([1, 0.5, 0]);
    expect(out.map((s) => s.contributions[0]!.raw)).toEqual([10, 20, 30]);
  });

  // **Validates: Requirements 5.7**
  it('re-normalizes effective weights over present factors when a value is missing', () => {
    const model: ScoringModel<Row> = { id: 'm', factors: [factor('a'), factor('b'), factor('c')] };
    const items: Row[] = [
      { id: 'p', v: { a: 10, b: 10, c: null } },
      { id: 'q', v: { a: 0, b: 0, c: 4 } },
    ];
    const out = scoreItems(items, model, { a: 1, b: 1, c: 2 }, getId);

    const p = out.find((s) => s.id === 'p')!;
    const q = out.find((s) => s.id === 'q')!;

    // p lacks c: weights 1,1 re-normalize to 0.5, 0.5.
    expect(p.contributions).toEqual([
      { factorId: 'a', raw: 10, normalized: 1, weight: 1, effectiveWeight: 0.5, points: 50, missing: false },
      { factorId: 'b', raw: 10, normalized: 1, weight: 1, effectiveWeight: 0.5, points: 50, missing: false },
      { factorId: 'c', raw: null, normalized: null, weight: 2, effectiveWeight: 0, points: 0, missing: true },
    ]);
    expect(p.score).toBe(100);

    // q has all factors: 1/4, 1/4, 2/4. c is constant across present values, so normalized is 0.5.
    expect(q.contributions.map((c) => c.effectiveWeight)).toEqual([0.25, 0.25, 0.5]);
    expect(q.contributions[2]).toMatchObject({ raw: 4, normalized: 0.5, points: 25, missing: false });
    expect(q.score).toBe(25);

    expect([p.rank, q.rank]).toEqual([1, 2]);
  });
});
