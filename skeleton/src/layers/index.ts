export type { LayerType, LayerDef, LegendClass, Legend } from './types';
export { DuplicateLayerError } from './types';
export type { LayerRegistry, RuntimeValues } from './registry';
export { createLayerRegistry } from './registry';
export { initialActiveLayerId, resolveActiveLayerId, applyActiveLayer } from './active-layer';
export type { Breaks, MaybeNumber, LegendClassIndex } from './legend';
export {
  buildLegend,
  computeBreaks,
  scoreToLegendClass,
  isFiniteValue,
  DEFAULT_LEGEND_CLASSES,
  NO_DATA_LABEL,
  NO_DATA_COLOR,
} from './legend';
