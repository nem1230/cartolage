export interface ScoringFactor<F> {
  id: string;
  label: string;
  /** Returns the raw value, or null when missing. */
  value: (item: F) => number | null;
  direction: 'higher-is-better' | 'lower-is-better';
  normalize: 'minmax' | 'none';
  /** Must be >= 0. */
  defaultWeight: number;
  explain?: (raw: number) => string;
}

/** Missing-data policy is fixed: exclude-factor. */
export interface ScoringModel<F> {
  id: string;
  factors: ScoringFactor<F>[];
}

export interface Contribution {
  factorId: string;
  raw: number | null;
  /** 0..1, null when missing. */
  normalized: number | null;
  /** User weight as supplied. */
  weight: number;
  /** weight / sum of weights of factors present for this item (0 if missing). */
  effectiveWeight: number;
  /** 100 * effectiveWeight * normalized. */
  points: number;
  missing: boolean;
}

export interface ScoredItem<F> {
  item: F;
  id: string;
  score: number;
  rank: number;
  contributions: Contribution[];
}

export class ZeroWeightsError extends Error {
  readonly code = 'ZERO_WEIGHTS';
  constructor(message = 'Scoring weights must be finite, non-negative, and sum to more than 0.') {
    super(message);
    this.name = 'ZeroWeightsError';
  }
}
