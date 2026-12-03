export type {
  LayerType,
  LayerDef,
  LegendClass,
  Legend,
  PointsIconOption,
  PointsLabelOption,
  PointsClusterOption,
} from './types';
export { clusterOptionIssues, CLUSTER_MAX_ZOOM_RANGE, CLUSTER_RADIUS_PX_RANGE } from './points';
export { DuplicateLayerError } from './types';
export type { LayerRegistry, LayerRegistryOptions, RuntimeValues } from './registry';
export { createLayerRegistry } from './registry';
export type { SelectionOutline } from './selection';
export { createSelectionOutline } from './selection';
export { initialActiveLayerId, resolveActiveLayerId, applyActiveLayer } from './active-layer';
export type { Breaks, MaybeNumber, LegendClassIndex } from './legend';
export {
  buildLegend,
  buildCategoricalLegend,
  computeBreaks,
  scoreToLegendClass,
  isFiniteValue,
  DEFAULT_LEGEND_CLASSES,
  NO_DATA_LABEL,
  NO_DATA_COLOR,
} from './legend';
