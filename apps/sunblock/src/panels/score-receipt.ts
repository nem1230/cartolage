/**
 * Score_Receipt math (ui-polish Req 16.3, 16.4, 16.5). Pure and DOM-free.
 *
 * A receipt lists every scoring factor in factor order. Factors with points above 0 also get a
 * stacked-bar segment whose width fraction is points / score, so the segment points add up to the
 * tract score and the fractions add up to 1 (when the contributions add up to the score, as the
 * scoring engine guarantees).
 */

/** The part of a scoring contribution the receipt reads. */
export interface ReceiptContribution {
  factorId: string;
  points: number;
  missing: boolean;
}

export interface ReceiptSegment {
  factorId: string;
  label: string;
  /** Points, always finite and greater than 0. */
  points: number;
  /** points / score, in (0, 1] when the contributions add up to the score. */
  widthFraction: number;
}

/** `segment`: drawn in the bar. `no-data`: factor value missing. `zero`: no points to draw. */
export type ReceiptRowStatus = 'segment' | 'no-data' | 'zero';

export interface ReceiptRow {
  factorId: string;
  label: string;
  status: ReceiptRowStatus;
  /** Finite points for `segment` rows, 0 otherwise. */
  points: number;
}

export interface Receipt {
  /** The tract score, 0 when it is not a finite number above 0. */
  score: number;
  /** True when the score is 0: the bar is replaced by the text "0 points". */
  isZero: boolean;
  /** One entry per factor with points > 0, in factor order. Empty when `isZero`. */
  segments: ReceiptSegment[];
  /** One entry per contribution, in factor order. */
  rows: ReceiptRow[];
}

export const NO_DATA_TEXT = 'No data';
export const ZERO_POINTS_TEXT = '0 points';

const isPositiveFinite = (n: number): boolean => Number.isFinite(n) && n > 0;

/** "12.3": one decimal place. Non-finite input reads as 0.0. */
export function formatPoints(points: number): string {
  return (Number.isFinite(points) ? points : 0).toFixed(1);
}

/** "12.3 points", or "0 points" when the points are not above 0. */
export function pointsText(points: number): string {
  return isPositiveFinite(points) ? `${formatPoints(points)} points` : ZERO_POINTS_TEXT;
}

/** Text shown next to a receipt row: the points, "No data", or "0 points". */
export function rowText(row: ReceiptRow): string {
  if (row.status === 'no-data') return NO_DATA_TEXT;
  if (row.status === 'zero') return ZERO_POINTS_TEXT;
  return pointsText(row.points);
}

/**
 * Builds the receipt for one tract. `labelOf` maps a factor id to its display label; it falls back
 * to the id when it returns an empty string.
 */
export function buildReceipt(
  score: number,
  contributions: readonly ReceiptContribution[],
  labelOf: (factorId: string) => string,
): Receipt {
  const total = isPositiveFinite(score) ? score : 0;

  const rows: ReceiptRow[] = contributions.map((c) => {
    const label = labelOf(c.factorId) || c.factorId;
    if (c.missing) return { factorId: c.factorId, label, status: 'no-data', points: 0 };
    if (total > 0 && isPositiveFinite(c.points)) {
      return { factorId: c.factorId, label, status: 'segment', points: c.points };
    }
    return { factorId: c.factorId, label, status: 'zero', points: 0 };
  });

  const segments: ReceiptSegment[] = rows
    .filter((r) => r.status === 'segment')
    .map((r) => ({ factorId: r.factorId, label: r.label, points: r.points, widthFraction: r.points / total }));

  return { score: total, isZero: total === 0, segments, rows };
}
