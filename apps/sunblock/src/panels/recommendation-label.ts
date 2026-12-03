import type { RecommendationResult } from '../recommendation/recommend';

export const NOT_ENOUGH_DATA = 'Not enough data';

/** Text label for a recommendation. `null` and `undefined` read as "Not enough data". */
export function recommendationLabel(type: RecommendationResult | null | undefined): string {
  if (type === undefined || type === null || type === NOT_ENOUGH_DATA) return NOT_ENOUGH_DATA;
  return type === 'Protect canopy' ? 'Protect existing canopy' : type;
}
