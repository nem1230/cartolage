import { describe, expect, it } from 'vitest';
import { scoreItems } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { detoursScoringModel, recencyValue } from './scoring-model';

function place(id: string, over: Partial<PlaceItem> = {}): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'food',
    lngLat: [-112.074, 33.4484],
    rating: 4,
    numReviews: 10,
    reviewDates: ['2026-01-01'],
    distanceMi: 5,
    bayesianRating: 4,
    recencyValue: 1,
    demoData: true,
    ...over,
  };
}

const weights = Object.fromEntries(detoursScoringModel.factors.map((f) => [f.id, f.defaultWeight]));

describe('detoursScoringModel', () => {
  it('has the five factors with the expected weights and directions', () => {
    const f = detoursScoringModel.factors;
    expect(f.map((x) => x.id)).toEqual([
      'quality',
      'recency',
      'distance',
      'food-interest',
      'attractions-interest',
    ]);
    expect(f.map((x) => x.defaultWeight)).toEqual([0.4, 0.25, 0.1, 0.125, 0.125]);
    expect(f.map((x) => x.direction)).toEqual([
      'higher-is-better',
      'higher-is-better',
      'lower-is-better',
      'higher-is-better',
      'higher-is-better',
    ]);
    expect(f.every((x) => x.normalize === 'minmax')).toBe(true);
  });

  it('treats null review dates as a missing recency factor, and [] as 0', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(recencyValue(null, now)).toBeNull();
    expect(recencyValue([], now)).toBe(0);

    const items = [
      place('a', { reviewDates: null, recencyValue: recencyValue(null, now), bayesianRating: 4.5 }),
      place('b', { reviewDates: [], recencyValue: recencyValue([], now), bayesianRating: 3.5, distanceMi: 9 }),
      place('c', { recencyValue: 2, bayesianRating: 4, distanceMi: 3 }),
    ];
    const scored = scoreItems(items, detoursScoringModel, weights, (p) => p.id);
    const a = scored.find((s) => s.id === 'a')!;
    const b = scored.find((s) => s.id === 'b')!;
    expect(a.contributions.find((c) => c.factorId === 'recency')?.missing).toBe(true);
    expect(b.contributions.find((c) => c.factorId === 'recency')?.missing).toBe(false);
  });

  it('contributions sum to the score within 0.01', () => {
    const items = [
      place('a', { bayesianRating: 4.6, recencyValue: 2.1, distanceMi: 3 }),
      place('b', { category: 'attractions', bayesianRating: 3.9, recencyValue: 0.4, distanceMi: 25 }),
      place('c', { bayesianRating: 3.2, recencyValue: null, distanceMi: 40 }),
    ];
    const scored = scoreItems(items, detoursScoringModel, weights, (p) => p.id);
    for (const s of scored) {
      const sum = s.contributions.reduce((acc, c) => acc + c.points, 0);
      expect(Math.abs(sum - s.score)).toBeLessThan(0.01);
    }
  });
});
