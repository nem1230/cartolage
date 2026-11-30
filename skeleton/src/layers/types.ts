import type { PaletteName } from '../ui/tokens';

export type LayerType = 'choropleth' | 'points';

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
