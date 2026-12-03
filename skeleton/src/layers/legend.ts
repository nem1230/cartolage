import type { Legend, LegendClass, LayerDef } from './types';

export const DEFAULT_LEGEND_CLASSES = 5;
export const NO_DATA_LABEL = 'No data';
/** Fallback only; the registry passes the design token `noData` color. */
export const NO_DATA_COLOR = '#9ca3af';

export type MaybeNumber = number | null | undefined;

export function isFiniteValue(v: MaybeNumber): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export interface Breaks {
  min: number;
  max: number;
  /** Class boundaries, length classCount + 1. First is min, last is max. */
  edges: number[];
  classCount: number;
}

/**
 * Equal-interval breaks over the finite values. Returns null when there are no
 * finite values. A single class is returned when min equals max.
 * Shared by legend generation and map styling so they cannot disagree.
 */
export function computeBreaks(values: readonly MaybeNumber[], classes: number): Breaks | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!isFiniteValue(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity) return null;

  const requested = Number.isFinite(classes) ? Math.floor(classes) : DEFAULT_LEGEND_CLASSES;
  const classCount = min === max ? 1 : Math.max(1, requested);
  const step = (max - min) / classCount;
  const edges: number[] = [];
  for (let i = 0; i <= classCount; i++) edges.push(i === 0 ? min : i === classCount ? max : min + step * i);
  return { min, max, edges, classCount };
}

export type LegendClassIndex = number | 'no-data';

/**
 * Classifies one score against fixed breaks: class 0 at or below the first break,
 * the last class at or above the last break, the matching class otherwise, and
 * 'no-data' for a non-finite score (NaN, +/-Infinity). Paint logic and legend
 * rendering both call this, so they cannot disagree.
 */
export function scoreToLegendClass(score: number, breaks: Breaks): LegendClassIndex {
  if (!Number.isFinite(score)) return 'no-data';
  if (score <= breaks.min) return 0;
  if (score >= breaks.max) return breaks.classCount - 1;
  for (let i = 0; i < breaks.classCount; i++) {
    if (score < (breaks.edges[i + 1] as number)) return i;
  }
  return breaks.classCount - 1;
}

/**
 * Legend for a `categorical` layer: one class per integer index (0 to palette length - 1) that is
 * present in `values`, in index order, colored `palette[index]`. Any other value adds "No data".
 */
export function buildCategoricalLegend(
  def: LayerDef,
  values: readonly MaybeNumber[],
  palette: readonly string[],
  noDataColor: string = NO_DATA_COLOR,
): Legend {
  const format = def.legend.format ?? ((v: number) => String(v));
  const isIndex = (v: MaybeNumber): v is number => isFiniteValue(v) && Number.isInteger(v) && v >= 0 && v < palette.length;
  const present = [...new Set(values.filter(isIndex))].sort((a, b) => a - b);
  const classes: LegendClass[] = present.map((index) => ({
    label: format(index),
    color: palette[index] as string,
    min: index,
    max: index,
  }));
  if (values.some((v) => !isIndex(v))) {
    classes.push({ label: NO_DATA_LABEL, color: noDataColor, noData: true });
  }
  return { title: def.legend.title, classes };
}

export function buildLegend(
  def: LayerDef,
  values: readonly MaybeNumber[],
  palette: readonly string[],
  noDataColor: string = NO_DATA_COLOR,
): Legend {
  if (palette.length === 0) throw new RangeError('buildLegend requires a non-empty palette');
  const format = def.legend.format ?? ((v: number) => String(v));
  const requested = def.legend.classes ?? DEFAULT_LEGEND_CLASSES;
  const breaks = computeBreaks(values, Math.min(requested, palette.length));

  const classes: LegendClass[] = [];
  if (breaks) {
    for (let i = 0; i < breaks.classCount; i++) {
      const min = breaks.edges[i] as number;
      const max = breaks.edges[i + 1] as number;
      classes.push({
        label: `${format(min)} to ${format(max)}`,
        color: palette[Math.min(i, palette.length - 1)] as string,
        min,
        max,
      });
    }
  }
  if (values.some((v) => !isFiniteValue(v))) {
    classes.push({ label: NO_DATA_LABEL, color: noDataColor, noData: true });
  }
  return { title: def.legend.title, classes };
}
