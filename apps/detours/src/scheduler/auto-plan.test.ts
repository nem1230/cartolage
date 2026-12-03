import { describe, it, expect } from 'vitest';
import type { LngLat } from '@cartolage/skeleton';
import type { Category, PlaceItem } from '../adapters/place-item';
import { MAX_STOPS_PER_DAY, buildAutoPlan, orderByNearestNeighbor } from './auto-plan';

/** Degrees of longitude per mile on the equator (same sphere as the haversine helper). */
const DEG_PER_MI = 180 / (Math.PI * 3958.7613);
const ORIGIN: LngLat = [0, 0];
const eastMi = (mi: number): LngLat => [mi * DEG_PER_MI, 0];

function place(id: string, category: Category, lngLat: LngLat = ORIGIN): PlaceItem {
  return {
    id,
    name: `Invented ${id}`,
    category,
    lngLat,
    rating: 4,
    numReviews: 10,
    reviewDates: [],
    distanceMi: 0,
    bayesianRating: 4,
    recencyValue: 0,
    demoData: true,
  };
}

const many = (n: number, category: Category, prefix = 'p'): PlaceItem[] =>
  Array.from({ length: n }, (_, i) => place(`${prefix}${i + 1}`, category));

const ids = (day: readonly PlaceItem[]): string[] => day.map((p) => p.id);

describe('buildAutoPlan (invented places)', () => {
  it('assigns each place to the day with the earliest current end time', () => {
    // p1 (90 min) -> day 0 ends 630; p2 (60 min) -> day 1 ends 600; p3 goes to day 1 (600 < 630).
    const plan = buildAutoPlan(
      [place('p1', 'attractions'), place('p2', 'food'), place('p3', 'food')],
      2,
    );
    expect(plan.map(ids)).toEqual([['p1'], ['p2', 'p3']]);
  });

  it('assigns every place when the ranked list exactly fills the days', () => {
    // Six co-located attractions fill a day to exactly 18:00.
    const plan = buildAutoPlan(many(12, 'attractions'), 2);
    expect(plan.map((d) => d.length)).toEqual([6, 6]);
    expect(plan.flatMap(ids).sort()).toEqual(many(12, 'attractions').map((p) => p.id).sort());
  });

  it('leaves the lowest-ranked place unassigned when over capacity', () => {
    const plan = buildAutoPlan(many(13, 'attractions'), 2);
    const assigned = plan.flatMap(ids);
    expect(assigned).toHaveLength(12);
    expect(assigned).not.toContain('p13');
  });

  it('caps a day at 6 stops: 6 candidates all fit, the 7th does not', () => {
    expect(MAX_STOPS_PER_DAY).toBe(6);
    // Food stops (60 min) would fit the window beyond six, so only the cap limits the day.
    expect(ids(buildAutoPlan(many(6, 'food'), 1)[0]!)).toHaveLength(6);

    const seven = buildAutoPlan(many(7, 'food'), 1)[0]!;
    expect(seven).toHaveLength(6);
    expect(ids(seven)).not.toContain('p7');
  });

  it('leaves later days empty when there are fewer places than capacity', () => {
    const plan = buildAutoPlan([place('p1', 'food'), place('p2', 'food')], 3);
    expect(plan).toHaveLength(3);
    expect(plan.map(ids)).toEqual([['p1'], ['p2'], []]);
  });

  it('returns no days for a day count of zero', () => {
    expect(buildAutoPlan(many(2, 'food'), 0)).toEqual([]);
  });

  it('orders each day by nearest neighbor from the highest-ranked stop', () => {
    const a = place('a', 'food', eastMi(0));
    const b = place('b', 'food', eastMi(20)); // far
    const c = place('c', 'food', eastMi(5)); // near a
    // Ranked a, b, c; nearest-neighbor from a visits c (5 mi) before b (20 mi).
    expect(ids(buildAutoPlan([a, b, c], 1)[0]!)).toEqual(['a', 'c', 'b']);
    expect(ids(orderByNearestNeighbor([a, b, c]))).toEqual(['a', 'c', 'b']);
    expect(orderByNearestNeighbor([])).toEqual([]);
  });

  it('leaves a place unassigned when it would end after the Day_Window', () => {
    // Five attractions end at 990. A food stop 12.92 mi away ends at 1081 (past 18:00).
    const fiveAttractions = many(5, 'attractions', 'a');
    const tooFar = place('far', 'food', eastMi(12.92));
    const nearby = place('near', 'food');
    const plan = buildAutoPlan([...fiveAttractions, tooFar, nearby], 1);
    const assigned = ids(plan[0]!);
    expect(assigned).not.toContain('far');
    expect(assigned).toContain('near');
    expect(assigned).toHaveLength(6);
  });
});
