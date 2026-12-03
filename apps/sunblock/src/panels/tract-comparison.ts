/**
 * Comparison bars for the Tract_Card (ui-polish Req 16.6). Pure and DOM-free.
 *
 * Each bar compares one tract value with the city average: the arithmetic mean over every loaded
 * tract that has a value. Wording is descriptive and makes no causal claim.
 */
import type { TractItem } from '../adapters/tract-item';
import { NO_DATA_TEXT } from './score-receipt';

export interface ComparisonDef {
  id: string;
  label: string;
  value: (tract: TractItem) => number | null | undefined;
  format: (value: number) => string;
  /** Fixed axis maximum (for example 100 for percentages). Absent: the larger of the two values. */
  axisMax?: number;
}

const formatPct = (v: number): string => `${v.toFixed(1)}%`;
const formatUsd = (v: number): string => `$${Math.round(v).toLocaleString('en-US')}`;
const formatIndex = (v: number): string => `${v.toFixed(1)} of 100`;

/** One definition per scoring factor, in factor order. Canopy shows the canopy percentage itself. */
export const COMPARISON_DEFS: readonly ComparisonDef[] = [
  { id: 'income', label: 'Per-capita income', value: (t) => t.income_per_capita, format: formatUsd },
  {
    id: 'bipoc',
    label: "% people of color (city 'minority' field)",
    value: (t) => t.bipoc_pct,
    format: formatPct,
    axisMax: 100,
  },
  { id: 'canopy', label: 'Tree canopy', value: (t) => t.canopy_pct, format: formatPct, axisMax: 100 },
  {
    id: 'solar',
    label: 'Solar opportunity (relative index)',
    value: (t) => t.solar_opportunity,
    format: formatIndex,
    axisMax: 100,
  },
];

const isValue = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Arithmetic mean of the finite values; null when there are none. */
export function cityMean(values: readonly (number | null | undefined)[]): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (isValue(v)) {
      sum += v;
      count += 1;
    }
  }
  return count === 0 ? null : sum / count;
}

export type ComparisonRelation = 'higher' | 'lower' | 'about the same' | 'no-data';

export interface ComparisonBar {
  id: string;
  label: string;
  tractValue: number | null;
  cityMean: number | null;
  /** Text for the tract value, or "No data". */
  tractText: string;
  /** Text for the city average, or "No data". */
  cityText: string;
  /** Bar length as a fraction of the axis, in [0, 1]. 0 when the value is missing. */
  tractFraction: number;
  cityFraction: number;
  /** Descriptive comparison of the tract with the city average. */
  relation: ComparisonRelation;
}

function fraction(value: number | null, axis: number): number {
  if (value === null || !(axis > 0)) return 0;
  return Math.min(1, Math.max(0, value / axis));
}

export function buildComparisonBar(
  def: ComparisonDef,
  tractValue: number | null | undefined,
  mean: number | null,
): ComparisonBar {
  const tv = isValue(tractValue) ? tractValue : null;
  const axis = def.axisMax ?? Math.max(tv ?? 0, mean ?? 0);

  let relation: ComparisonRelation = 'no-data';
  if (tv !== null && mean !== null) {
    const tolerance = Math.max(Math.abs(mean), 1) * 1e-9;
    relation = Math.abs(tv - mean) <= tolerance ? 'about the same' : tv > mean ? 'higher' : 'lower';
  }

  return {
    id: def.id,
    label: def.label,
    tractValue: tv,
    cityMean: mean,
    tractText: tv === null ? NO_DATA_TEXT : def.format(tv),
    cityText: mean === null ? NO_DATA_TEXT : def.format(mean),
    tractFraction: fraction(tv, axis),
    cityFraction: fraction(mean, axis),
    relation,
  };
}

/** One bar per definition for the selected tract against all loaded tracts. */
export function buildComparisonBars(
  tract: TractItem,
  allTracts: readonly TractItem[],
  defs: readonly ComparisonDef[] = COMPARISON_DEFS,
): ComparisonBar[] {
  return defs.map((def) =>
    buildComparisonBar(def, def.value(tract), cityMean(allTracts.map((t) => def.value(t)))),
  );
}

/** "Higher than the city average" and similar. Empty for `no-data`. */
export function relationText(relation: ComparisonRelation): string {
  switch (relation) {
    case 'higher':
      return 'Higher than the city average';
    case 'lower':
      return 'Lower than the city average';
    case 'about the same':
      return 'About the same as the city average';
    default:
      return '';
  }
}
