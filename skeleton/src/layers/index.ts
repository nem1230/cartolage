export type { LayerType, LayerDef, LegendClass, Legend } from './types';
export { DuplicateLayerError } from './types';
export type { LayerRegistry } from './registry';
export { createLayerRegistry } from './registry';
export type { Breaks, MaybeNumber } from './legend';
export {
  buildLegend,
  computeBreaks,
  isFiniteValue,
  DEFAULT_LEGEND_CLASSES,
  NO_DATA_LABEL,
  NO_DATA_COLOR,
} from './legend';
