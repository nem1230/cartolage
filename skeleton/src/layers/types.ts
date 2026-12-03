import type { OrnamentAsset } from '../ui/ornament/types';
import type { PaletteName } from '../ui/tokens';

export type LayerType = 'choropleth' | 'points' | 'runtime-value';

/** Draws a symbol (an image) per point, chosen by a feature property. */
export interface PointsIconOption {
  /** Feature property whose value selects an image. Compared as a string. */
  property: string;
  /**
   * Property value -> inline SVG asset. Each image is registered once with `map.addImage` before the
   * symbol layer is added. A feature whose value has no entry, or whose image fails to register,
   * keeps the layer's plain circle.
   */
  images: Readonly<Record<string, OrnamentAsset>>;
}

/** Draws a text label next to each point. */
export interface PointsLabelOption {
  /** Feature property drawn as text. A missing or empty value draws no label. */
  property: string;
}

/**
 * Groups nearby points into one marker with a count. All layers on the same source share the
 * source's cluster options; when several set them, the first registered wins. The source must
 * contain only Point features, otherwise it is not clustered.
 */
export interface PointsClusterOption {
  /** Highest zoom (0 to 24 inclusive) at which points are still grouped. */
  maxZoom: number;
  /** Grouping radius in screen pixels (1 to 200 inclusive). */
  radiusPx: number;
}

export interface LayerDef {
  id: string;
  /** Adapter id that supplies this layer's data. */
  source: string;
  type: LayerType;
  /** Feature property that is styled. */
  property?: string;
  /** Sequential token palette name. */
  palette?: PaletteName;
  /** `classes` defaults to 5. */
  legend: { title: string; format?: (v: number) => string; classes?: number };
  visibleByDefault?: boolean;
  /**
   * Whether the legend card draws the Theme's decorative `legendSegment` ornament beside this
   * layer's swatches. Defaults to true. Set false to draw the plain swatch only. Colors, order,
   * count, and labels are the same either way.
   */
  legendOrnament?: boolean;
  /**
   * Points layers only. When true, `property` holds an integer category index (0 to 7) and each
   * point takes `tokens.categorical[index]` instead of a sequential `palette`. A point with any other
   * value uses the `noData` color. The outline is drawn in the `text` color (at least 3:1 against `bg`
   * in both Themes), and the legend lists one class per index present, labeled with `legend.format`.
   * Omit for the default sequential styling.
   */
  categorical?: boolean;
  /**
   * Required when type is 'runtime-value'; ignored otherwise. Fixes the legend/paint
   * scale independent of any loaded data, so it cannot shift as data or weights change.
   */
  range?: { min: number; max: number };
  /** Points layers only. Omit all of `icon`, `label` and `cluster` for the plain circle layer. */
  icon?: PointsIconOption;
  label?: PointsLabelOption;
  cluster?: PointsClusterOption;
}

export interface LegendClass {
  label: string;
  color: string;
  min?: number;
  max?: number;
  noData?: boolean;
}

export interface Legend {
  title: string;
  classes: LegendClass[];
}

export class DuplicateLayerError extends Error {
  readonly code = 'DUPLICATE_LAYER';
  readonly layerId: string;

  constructor(layerId: string) {
    super(`Layer "${layerId}" is already registered`);
    this.name = 'DuplicateLayerError';
    this.layerId = layerId;
  }
}
