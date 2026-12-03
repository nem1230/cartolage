import type { LoadResult } from '../adapters/index';
import type { Legend } from '../layers/types';

/** One Layer_Chip: a toggle that makes one registered layer active. */
export interface LayerChipModel {
  /** The registered layer id. Also the chip's stable key. */
  id: string;
  /** Visible text: the layer's legend title, or the id when the title is empty. */
  label: string;
  /** True for the active layer. Exactly one chip is pressed when `activeId` names a layer. */
  pressed: boolean;
}

/** The part of a layer definition the chips need. */
export interface LayerChipSource {
  id: string;
  legend: { title: string };
}

/** Visible chip text for one layer: its legend title, falling back to the id when blank. */
export function layerChipLabel(layer: LayerChipSource): string {
  return layer.legend.title.trim() === '' ? layer.id : layer.legend.title;
}

/** One chip per layer, in registration order. Ids equal the registered layer ids. */
export function layerChipModels(
  layers: readonly LayerChipSource[],
  activeId: string | null,
): LayerChipModel[] {
  return layers.map((layer) => ({
    id: layer.id,
    label: layerChipLabel(layer),
    pressed: layer.id === activeId,
  }));
}

/**
 * The legend ornament to draw for a layer: the resolved asset, or `undefined` (plain swatches)
 * when the layer opts out with `legendOrnament: false`. A missing def keeps the default.
 */
export function legendOrnamentFor<A>(
  def: { legendOrnament?: boolean } | undefined,
  resolved: A,
): A | undefined {
  return def?.legendOrnament === false ? undefined : resolved;
}

/** One block of the stepped bar. Carries the legend class values unchanged. */
export interface SteppedBarSegment {
  /** Position in the bar. Stable key within one render. */
  index: number;
  label: string;
  color: string;
  min?: number;
  max?: number;
  noData: boolean;
}

/**
 * Stepped-bar segments for a legend: one per class, value classes in the order the legend
 * returned them, then every "No data" class last. Labels and colors are the legend's own.
 */
export function steppedBarSegments(legend: Legend): SteppedBarSegment[] {
  const toSegment = (cls: Legend['classes'][number]): Omit<SteppedBarSegment, 'index'> => ({
    label: cls.label,
    color: cls.color,
    ...(cls.min !== undefined ? { min: cls.min } : {}),
    ...(cls.max !== undefined ? { max: cls.max } : {}),
    noData: cls.noData === true,
  });
  const values = legend.classes.filter((c) => c.noData !== true).map(toSegment);
  const noData = legend.classes.filter((c) => c.noData === true).map(toSegment);
  return [...values, ...noData].map((seg, index) => ({ index, ...seg }));
}

const EMPTY_DATA: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** The loaded data for a layer's source, or an empty collection while nothing has loaded. */
export function legendSourceData(
  results: readonly LoadResult<Record<string, unknown>>[],
  source: string,
): GeoJSON.FeatureCollection {
  return results.find((r) => r.adapterId === source)?.data ?? EMPTY_DATA;
}
