import type { ScoringModel } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';

export { bayesianRating, categoryPriorMean } from './bayesian';

const MS_PER_DAY = 86_400_000;
const RECENCY_HALF_LIFE_DAYS = 180;

/**
 * Recency value of a Place: the sum over its review dates of 0.5 ^ (ageDays / 180).
 * `null` when review dates were not fetched, `0` when fetched and none exist.
 * ageDays is the whole number of days from the review date to `now`, never negative.
 * Dates that cannot be parsed are skipped.
 */
export function recencyValue(reviewDates: readonly string[] | null, now: Date): number | null {
  if (reviewDates === null) return null;
  let sum = 0;
  for (const d of reviewDates) {
    const t = Date.parse(d);
    if (Number.isNaN(t)) continue;
    const ageDays = Math.max(0, Math.floor((now.getTime() - t) / MS_PER_DAY));
    sum += Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
  }
  return sum;
}

export const detoursScoringModel: ScoringModel<PlaceItem> = {
  id: 'detours',
  factors: [
    {
      id: 'quality',
      label: 'Quality',
      value: (p) => p.bayesianRating,
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 0.4,
    },
    {
      id: 'recency',
      label: 'Recent activity',
      value: (p) => p.recencyValue,
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 0.25,
    },
    {
      id: 'distance',
      label: 'Distance',
      value: (p) => p.distanceMi,
      direction: 'lower-is-better',
      normalize: 'minmax',
      defaultWeight: 0.1,
    },
    {
      id: 'food-interest',
      label: 'Food interest',
      value: (p) => (p.category === 'food' ? 1 : 0),
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 0.125,
    },
    {
      id: 'attractions-interest',
      label: 'Attractions interest',
      value: (p) => (p.category === 'attractions' ? 1 : 0),
      direction: 'higher-is-better',
      normalize: 'minmax',
      defaultWeight: 0.125,
    },
  ],
};
