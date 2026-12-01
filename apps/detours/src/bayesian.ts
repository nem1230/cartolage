// Pure, no imports. Shared by the client scoring model and the Places_Function.

/** Confidence constant (prior weight, in reviews) for the Bayesian average. */
export const BAYESIAN_CONFIDENCE = 20;

/** Prior mean used when a category has no places. */
const DEFAULT_PRIOR_MEAN = 3.5;

/**
 * Bayesian average: (c * m + n * r) / (c + n).
 * r = raw mean rating, n = rating count, m = prior mean, c = confidence.
 */
export function bayesianRating(r: number, n: number, m: number, c: number): number {
  return (c * m + n * r) / (c + n);
}

/** Mean raw rating of the places in `category`; 3.5 when there are none. */
export function categoryPriorMean(
  places: readonly { category: string; rating: number }[],
  category: string,
): number {
  let sum = 0;
  let count = 0;
  for (const p of places) {
    if (p.category === category) {
      sum += p.rating;
      count += 1;
    }
  }
  return count === 0 ? DEFAULT_PRIOR_MEAN : sum / count;
}
