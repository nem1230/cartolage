/**
 * City_Summary math (ui-polish Req 15.1, 15.4, 15.5, 15.6). Pure and DOM-free.
 *
 * `targetPct` is an optional input that defaults to absent. This module never supplies a target;
 * see `data/SOURCES.md` (the Phoenix canopy target row).
 */

/** The only tract field the summary reads. */
export interface CanopyTract {
  canopy_pct?: number | null;
}

export interface CitySummary {
  /** Scored tracts, including tracts without canopy data. */
  count: number;
  /** Median `canopy_pct` over tracts with data; null when none have data. Unrounded. */
  medianCanopyPct: number | null;
  /**
   * 100 x (tracts with canopy_pct strictly below the target) / (tracts with data), in [0, 100].
   * Unrounded. Null when no target was supplied or no tract has canopy data.
   */
  belowTargetPct: number | null;
  /** Tracts left out of the median and the below-target share (null or non-finite canopy_pct). */
  excludedCount: number;
}

export interface CitySummaryOptions {
  /** Canopy percentage to compare against. Absent by default; non-finite values count as absent. */
  targetPct?: number;
}

/** True for a usable canopy value: a finite number. Null, undefined, NaN, and +-Infinity are not. */
function isCanopyValue(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Median of a non-empty list of finite numbers. Does not mutate its input. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  // Overflow-safe midpoint that stays inside [lo, hi] for any finite doubles:
  // with opposite signs lo + hi cannot overflow; with the same sign hi - lo cannot.
  const lo = sorted[mid - 1]!;
  const hi = sorted[mid]!;
  const mean = lo < 0 !== hi < 0 ? (lo + hi) / 2 : lo + (hi - lo) / 2;
  return Math.min(hi, Math.max(lo, mean));
}

export function summarizeCity(
  tracts: readonly CanopyTract[],
  options: CitySummaryOptions = {},
): CitySummary {
  const values = tracts.map((t) => t.canopy_pct).filter(isCanopyValue);
  const excludedCount = tracts.length - values.length;

  if (values.length === 0) {
    return { count: tracts.length, medianCanopyPct: null, belowTargetPct: null, excludedCount };
  }

  const { targetPct } = options;
  let belowTargetPct: number | null = null;
  if (isCanopyValue(targetPct)) {
    const below = values.filter((v) => v < targetPct).length;
    belowTargetPct = (100 * below) / values.length;
  }

  return { count: tracts.length, medianCanopyPct: median(values), belowTargetPct, excludedCount };
}

/** "37.5%": one decimal place and a percent sign. */
export function formatMedianCanopy(medianCanopyPct: number): string {
  return `${medianCanopyPct.toFixed(1)}%`;
}

/** "40%": nearest whole percent and a percent sign. */
export function formatBelowTarget(belowTargetPct: number): string {
  return `${Math.round(belowTargetPct)}%`;
}

export interface SummaryTile {
  id: 'count' | 'median-canopy' | 'below-target' | 'excluded';
  label: string;
  /** Display text for the tile value. Never contains NaN or Infinity. */
  value: string;
  /** Short descriptive line under the value; absent when there is nothing to add. */
  note?: string;
}

export const NO_CANOPY_DATA = 'No canopy data';
export const TARGET_SOURCE_LABEL = 'City of Phoenix Tree and Shade Master Plan goal';

/**
 * Tiles to render, in order. The below-target tile exists only when a target was supplied; with no
 * target there is no target wording and no placeholder.
 */
export function buildSummaryTiles(summary: CitySummary, options: CitySummaryOptions = {}): SummaryTile[] {
  const tiles: SummaryTile[] = [
    { id: 'count', label: 'Scored tracts', value: String(summary.count) },
  ];

  if (summary.medianCanopyPct === null) {
    tiles.push({ id: 'median-canopy', label: 'Median tree canopy', value: NO_CANOPY_DATA });
  } else {
    tiles.push({
      id: 'median-canopy',
      label: 'Median tree canopy',
      value: formatMedianCanopy(summary.medianCanopyPct),
      note: 'Across tracts with canopy data',
    });
  }

  const target = options.targetPct;
  if (isCanopyValue(target)) {
    tiles.push({
      id: 'below-target',
      label: `Tracts below ${target}% canopy`,
      value: summary.belowTargetPct === null ? NO_CANOPY_DATA : formatBelowTarget(summary.belowTargetPct),
      note: TARGET_SOURCE_LABEL,
    });
  }

  if (summary.excludedCount > 0) {
    tiles.push({
      id: 'excluded',
      label: 'Tracts without canopy data',
      value: String(summary.excludedCount),
      note: 'Left out of the figures above',
    });
  }

  return tiles;
}
